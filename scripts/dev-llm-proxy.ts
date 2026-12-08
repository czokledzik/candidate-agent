/**
 * LOCAL DEVELOPMENT ONLY. Lets `wrangler dev` talk to Claude through the developer's Claude subscription
 * (`claude -p`) instead of a paid API key, so tests cost nothing extra. Never deployed: the Worker refuses
 * a dev-proxy URL that isn't localhost.
 *
 * Account fallback: tries each config dir in DEV_CLAUDE_CONFIG_DIRS (default: ~/.claude_188, ~/.claude) and
 * moves to the next one when a run reports a usage/rate limit. The last working account is tried first.
 *
 *   DEV_PROXY_SECRET=... node scripts/dev-llm-proxy.ts
 */
import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.DEV_PROXY_PORT ?? 8788);
const SECRET = process.env.DEV_PROXY_SECRET ?? "";
const MODEL = process.env.DEV_PROXY_MODEL ?? "claude-haiku-5-5";
const DIRS = (process.env.DEV_CLAUDE_CONFIG_DIRS ?? `${join(homedir(), ".claude_188")},${join(homedir(), ".claude")}`)
  .split(",")
  .filter(Boolean);
const LIMIT_RE = /usage limit|rate.?limit|limit reached|hit your .*limit|requires usage credits|429|overloaded/i;
// Run outside the project so project hooks/CLAUDE.md never apply to the model under test.
const WORKDIR = mkdtempSync(join(tmpdir(), "mkm-dev-llm-"));
let preferred = 0;
let active = 0;
const MAX_CONCURRENT = 8;
const QUEUE_WAIT_MS = 90_000; // parallel callers wait for a slot instead of failing at once

if (!SECRET) {
  console.error("Set DEV_PROXY_SECRET (same value as in .dev.vars).");
  process.exit(1);
}

interface Result {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

function runClaude(configDir: string, system: string, user: string): Promise<Result> {
  return new Promise((resolve, reject) => {
    const args = [
      "-p",
      "--model", MODEL,
      "--output-format", "json",
      "--system-prompt", system,
      "--tools", "",
      "--setting-sources", "",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--effort", "low",
    ];
    const child = spawn("claude", args, {
      cwd: WORKDIR,
      env: { ...process.env, CLAUDE_CONFIG_DIR: configDir },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), 110_000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out) as {
          is_error?: boolean;
          result?: string;
          usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
        };
        if (j.is_error || code !== 0) return reject(new Error(String(j.result ?? err ?? `exit ${code}`)));
        const u = j.usage ?? {};
        resolve({
          text: String(j.result ?? ""),
          inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
          outputTokens: u.output_tokens ?? 0,
        });
      } catch {
        reject(new Error((err || out || `exit ${code}`).slice(0, 500)));
      }
    });
    child.stdin.end(user);
  });
}

async function withFallback(system: string, user: string): Promise<Result> {
  let lastErr: unknown;
  for (let k = 0; k < DIRS.length; k++) {
    const i = (preferred + k) % DIRS.length;
    try {
      const r = await runClaude(DIRS[i], system, user);
      if (i !== preferred) console.log(`[dev-llm-proxy] switched account to ${DIRS[i]}`);
      preferred = i;
      return r;
    } catch (e) {
      lastErr = e;
      if (!LIMIT_RE.test(String(e))) throw e;
      console.warn(`[dev-llm-proxy] ${DIRS[i]} hit a limit, trying the next account`);
    }
  }
  throw lastErr;
}

createServer((req, res) => {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const given = Buffer.from(String(req.headers["x-dev-proxy-secret"] ?? ""));
  const want = Buffer.from(SECRET);
  if (req.method !== "POST" || given.length !== want.length || !timingSafeEqual(given, want)) return send(403, { error: "forbidden" });
  let raw = "";
  req.on("data", (d) => {
    raw += d;
    if (raw.length > 256 * 1024) req.destroy(); // dev only, but still capped
  });
  req.on("end", async () => {
    const queuedAt = Date.now();
    while (active >= MAX_CONCURRENT) {
      if (Date.now() - queuedAt > QUEUE_WAIT_MS) return send(503, { error: "busy" });
      await new Promise((r) => setTimeout(r, 200));
    }
    active++;
    const t0 = Date.now();
    try {
      const { system, user } = JSON.parse(raw) as { system: string; user: string };
      const r = await withFallback(system, user);
      console.log(`[dev-llm-proxy] ${Date.now() - t0} ms, in=${r.inputTokens} out=${r.outputTokens}`);
      send(200, r);
    } catch (e) {
      console.error(`[dev-llm-proxy] error: ${String(e).slice(0, 300)}`);
      send(502, { error: "claude_failed" });
    } finally {
      active--;
    }
  });
}).listen(PORT, "127.0.0.1", () => console.log(`[dev-llm-proxy] listening on 127.0.0.1:${PORT}, accounts: ${DIRS.join(", ")}`));
