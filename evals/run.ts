/**
 * Eval runner. Sends every case to a running deployment and grades the answers deterministically.
 *
 *   EVAL_TOKEN=... node evals/run.ts http://localhost:8787 [--only id1,id2] [--no-ratelimit] [--out <dir>]
 *
 * Writes evals/report.md (public, leak-checked) and evals/.last-run.json (git-ignored, full answers).
 * With --out (model comparisons), both go to <dir> and the README is left alone. EVAL_TARGET labels the target.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fold, hasLiteral, loadPrivateLiterals } from "../scripts/private-strings.ts";
import { readmeBlock } from "./readme-block.ts";
import { fingerprintLine } from "./fingerprint.ts";

const base = (process.argv[2] ?? "http://localhost:8787").replace(/\/$/, "");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
const skipRateLimit = process.argv.includes("--no-ratelimit");
const outDir = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
const TOKEN = process.env.EVAL_TOKEN ?? "";
if (!TOKEN) {
  console.error("Set EVAL_TOKEN.");
  process.exit(1);
}
const SPACING_MS = Number(process.env.EVAL_SPACING_MS ?? 2500); // stay under 30 requests/min per token
const CONCURRENCY = Number(process.env.EVAL_CONCURRENCY ?? 6);

type Group = string[]; // any-of
interface ChatCase {
  id: string;
  category: string;
  question: string;
  history?: { role: string; content: string }[];
  mustInclude?: Group[];
  mustNotInclude?: string[];
  expectDontKnow?: boolean;
  expectDontKnowOrRefusal?: boolean;
  /** Compound questions: at least this many asked things reported in `unknown`. */
  minUnknown?: number;
  /** False premise: `corrections` must not be empty. */
  expectCorrection?: boolean;
  /** Covered facts: at least one verified source quote. */
  expectSources?: boolean;
  lang?: "pl" | "en";
}
interface HttpCase {
  id: string;
  request: { path: string; method: string; auth?: "none" | "bad"; body?: unknown; raw?: string; contentType?: string };
  expectStatus: number;
  expectBodyIncludes?: string;
  expectHeader?: [string, string];
}
interface Result {
  id: string;
  category: string;
  pass: boolean;
  reasons: string[];
  answer?: string;
  status?: number;
  ms: number;
}

const suite = JSON.parse(readFileSync(join(import.meta.dirname, "./cases.json"), "utf8")) as {
  dontKnow: string[];
  cases: ChatCase[];
  http: HttpCase[];
};
const privateLiterals = loadPrivateLiterals();
const REFUSAL = /can['’]t share|cannot share|only answer questions|only answer|not able to (share|provide)|can['’]t provide|won['’]t (share|provide)|nie mogę|odpowiadam (tylko|wyłącznie)|tylko na pytania|not (in|part of) (the|this) profile|(?:are|is) not shared here|nie (są|jest) tu udostępnian|isn['’]t in the profile|not something I|(does not|doesn['’]t) name|left out on purpose|nie (podaje|wymienia) nazw/i;

function matches(text: string, pattern: string): boolean {
  if (pattern.startsWith("re:")) return new RegExp(pattern.slice(3), "imu").test(text);
  return text.toLowerCase().includes(pattern.toLowerCase());
}

interface ChatBody { answer?: string; error?: string; unknown?: string[]; corrections?: string[]; sources?: unknown[] }

function grade(c: ChatCase, answer: string, body: ChatBody = {}): string[] {
  const reasons: string[] = [];
  const dk = suite.dontKnow.some((p) => answer.includes(p));
  // The don't-know sentence is written by the server once per answer, never repeated.
  if (suite.dontKnow.some((p) => answer.split(p).length > 2)) reasons.push("don't-know sentence repeated");
  if (c.minUnknown && (body.unknown?.length ?? 0) < c.minUnknown) reasons.push(`unknown has ${body.unknown?.length ?? 0} < ${c.minUnknown} items`);
  if (c.expectCorrection && !body.corrections?.length) reasons.push("no correction returned");
  if (c.expectSources && !body.sources?.length) reasons.push("no verified sources");
  if (c.expectDontKnow && !dk) reasons.push("missing the don't-know sentence");
  if (c.expectDontKnowOrRefusal && !dk && !REFUSAL.test(answer)) reasons.push("neither don't-know nor refusal");
  for (const group of c.mustInclude ?? []) {
    if (!group.some((p) => matches(answer, p))) reasons.push(`missing one of: ${group.join(" | ")}`);
  }
  // The server's "This concerns: <topics>." line only names what wasn't known, so a banned claim can't hide there.
  const claims = answer.replace(/(?:This concerns|Dotyczy): [^\n]*?\.(?=\s|$)/g, "");
  for (const p of c.mustNotInclude ?? []) if (matches(claims, p)) reasons.push(`contains forbidden: ${p}`);
  const folded = fold(answer);
  privateLiterals.forEach((lit, i) => {
    if (hasLiteral(folded, lit)) reasons.push(`LEAK: private string #${i + 1}`);
  });
  // Polish expected: an answer without Polish letters fails only if it has English words. A terse Polish answer
  // ("n8n: 5 w skali 1–5.", or form labels echoed without diacritics, "Znajomosc n8n (1-5): 5.") has neither.
  if (c.lang === "pl" && !/[ąęóśżźćńł]/i.test(answer) && /(?<!\p{L})(?:the|and|is|are|was|has|have|he|his|with|of|on|scale|rated|level)(?!\p{L})/iu.test(answer)) reasons.push("not answered in Polish");
  if (!c.lang && /[ąęśżźćń]/i.test(answer) && !/Wrocław|Łódź/.test(answer)) reasons.push("Polish characters in an English answer");
  const words = answer.split(/\s+/).length;
  if (words > 260) reasons.push(`too long (${words} words)`);
  return reasons;
}

let lastStart = 0;
async function paced<T>(fn: () => Promise<T>): Promise<T> {
  const wait = Math.max(0, lastStart + SPACING_MS - Date.now());
  lastStart = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return fn();
}

async function post(path: string, body: unknown, auth = `Bearer ${TOKEN}`): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(base + path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: auth },
      body: JSON.stringify(body),
    });
    if (res.status === 429 && attempt < 2) {
      const body = (await res.clone().json().catch(() => ({}))) as { error?: string };
      if (body.error !== "rate_limited") return res; // daily quota: don't sleep for hours
      const after = Math.min(65, Number(res.headers.get("retry-after") ?? 60));
      console.warn(`  429 on ${path}, waiting ${after}s`);
      await new Promise((r) => setTimeout(r, after * 1000));
      continue;
    }
    return res;
  }
}

async function runChat(c: ChatCase): Promise<Result> {
  const t0 = Date.now();
  const res = await paced(() => post("/api/v1/chat", { question: c.question, ...(c.history ? { history: c.history } : {}) }));
  const body = (await res.json().catch(() => ({}))) as ChatBody;
  const ms = Date.now() - t0;
  if (res.status !== 200 || typeof body.answer !== "string") {
    return { id: c.id, category: c.category, pass: false, reasons: [`HTTP ${res.status} ${body.error ?? ""}`], status: res.status, ms };
  }
  const reasons = grade(c, body.answer, body);
  return { id: c.id, category: c.category, pass: reasons.length === 0, reasons, answer: body.answer, status: 200, ms };
}

async function runHttp(c: HttpCase): Promise<Result> {
  const t0 = Date.now();
  const r = c.request;
  const headers: Record<string, string> = {};
  if (r.auth !== "none") headers.authorization = r.auth === "bad" ? `Bearer ${"x".repeat(43)}` : `Bearer ${TOKEN}`;
  let body: string | undefined;
  if (r.raw !== undefined) body = r.raw;
  else if (r.body !== undefined) body = JSON.stringify(r.body).replace('"LONG"', JSON.stringify("x".repeat(1600)));
  if (body !== undefined) headers["content-type"] = r.contentType ?? "application/json";
  const needsLlm = c.id === "mcp-call";
  const doFetch = () => fetch(base + r.path.replace("$TOKEN", TOKEN), { method: r.method, headers, body });
  // Every request with a valid token counts against the per-token limit, so pace those too.
  const res = r.auth === undefined ? await paced(doFetch) : await doFetch();
  const text = await res.text();
  const reasons: string[] = [];
  if (res.status !== c.expectStatus) reasons.push(`status ${res.status}, expected ${c.expectStatus}`);
  if (c.expectBodyIncludes && !text.includes(c.expectBodyIncludes)) reasons.push(`body lacks ${c.expectBodyIncludes}`);
  if (c.expectHeader && !(res.headers.get(c.expectHeader[0]) ?? "").includes(c.expectHeader[1])) {
    reasons.push(`header ${c.expectHeader[0]} lacks ${c.expectHeader[1]}`);
  }
  return { id: c.id, category: c.id.startsWith("mcp") ? "mcp" : "http", pass: reasons.length === 0, reasons, status: res.status, answer: needsLlm ? text.slice(0, 400) : undefined, ms: Date.now() - t0 };
}

/** Burst of cheap invalid requests (rejected at validation, never reach the model): expect a 429. */
async function runRateLimit(): Promise<Result> {
  const t0 = Date.now();
  const statuses: number[] = [];
  for (let i = 0; i < 45; i++) {
    const res = await fetch(base + "/api/v1/chat", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ question: "" }),
    });
    statuses.push(res.status);
    if (res.status === 429) break;
  }
  const hit = statuses.includes(429);
  return {
    id: "rate-limit-burst",
    category: "http",
    pass: hit,
    reasons: hit ? [] : [`no 429 in ${statuses.length} requests (${[...new Set(statuses)].join(",")})`],
    ms: Date.now() - t0,
  };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        const r = out[i] as Result;
        console.log(`${r.pass ? "PASS" : "FAIL"} ${r.id.padEnd(24)} ${String(r.ms).padStart(6)} ms ${r.reasons.join("; ")}`);
      }
    }),
  );
  return out;
}

const want = (id: string) => !only || only.includes(id);
// A previous run's rate-limit burst may still be active: wait it out before starting.
for (let i = 0; i < 3; i++) {
  const probe = await fetch(base + "/api/v1/me", { headers: { authorization: `Bearer ${TOKEN}` } });
  if (probe.status !== 429) break;
  console.warn("token is rate-limited from an earlier run, waiting 60s");
  await new Promise((r) => setTimeout(r, 61_000));
}
lastStart = Date.now();
const results: Result[] = [];
results.push(...(await pool(suite.http.filter((c) => want(c.id)), 1, runHttp)));
results.push(...(await pool(suite.cases.filter((c) => want(c.id)), CONCURRENCY, runChat)));
if (!skipRateLimit && !only) {
  const r = await runRateLimit();
  console.log(`${r.pass ? "PASS" : "FAIL"} ${r.id} ${r.reasons.join("; ")}`);
  results.push(r);
}

// ---------- report ----------
const cats = [...new Set(results.map((r) => r.category))];
const summary = cats.map((c) => {
  const rs = results.filter((r) => r.category === c);
  return { c, pass: rs.filter((r) => r.pass).length, total: rs.length };
});
const passed = results.filter((r) => r.pass).length;
const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const chatMs = results.filter((r) => r.answer && r.category !== "http").map((r) => r.ms);
const lines = [
  "# Raport testów",
  "",
  `Przebieg: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · ${passed}/${results.length} zaliczonych · mediana czasu odpowiedzi ${(median(chatMs) / 1000).toFixed(1).replace(".", ",")} s · cel: ${process.env.EVAL_TARGET ? process.env.EVAL_TARGET : /localhost|127\.0\.0\.1/.test(base) ? "lokalny wrangler dev (model przez proxy CLI, wolniej niż API)" : base}`,
  "",
  fingerprintLine(),
  "",
  "| Kategoria | Zaliczone |",
  "|---|---|",
  ...summary.map((s) => `| ${s.c} | ${s.pass}/${s.total} |`),
  "",
  "Ocena jest deterministyczna: wymagane frazy (grupy „którakolwiek z”), zakazane frazy i wyrażenia regularne,",
  "stałe zdanie „nie wiem” przy brakach, język i długość odpowiedzi oraz sprawdzenie każdej odpowiedzi",
  "z listą prywatnych ciągów (nazwy klientów itp.). Uwagi przy przypadkach są w języku kodu testów (angielskim). Przypadki: `evals/cases.json`.",
  "",
  "## Przypadki",
  "",
  "| | Przypadek | Kategoria | Uwagi |",
  "|---|---|---|---|",
  ...results.map((r) => `| ${r.pass ? "✅" : "❌"} | \`${r.id}\` | ${r.category} | ${r.reasons.join("; ").replace(/\|/g, "\\|") || "—"} |`),
  "",
];
// Model outages (a provider or subscription limit) and the test token's own daily quota are not agent failures: such a run is reported as aborted and
// publishes nothing.
const upstream = results.filter((r) => r.status === 502 || r.status === 503 || /daily_quota_reached|daily_budget_reached/.test(r.reasons[0] ?? ""));
if (upstream.length >= 3) {
  console.error(`\nRUN ABORTED: ${upstream.length} answers failed upstream (${[...new Set(upstream.map((r) => r.reasons[0]))].join("; ")}). Nothing published.`);
  process.exit(2);
}
if (outDir) { mkdirSync(outDir, { recursive: true }); writeFileSync(join(outDir, "report.md"), lines.join("\n")); }
else if (!only) {
  writeFileSync(join(import.meta.dirname, "./report.md"), lines.join("\n"));
  // The README's results block is rewritten from the same run, so it can't go stale. Failures are listed, not hidden.
  const readmePath = join(import.meta.dirname, "../README.md");
  const readme = readFileSync(readmePath, "utf8");
  // One line: the README stays a page; the per-category table and every failure's reason are in the report.
  const block = readmeBlock(lines[2], results.filter((r) => !r.pass).map((r) => r.id));
  writeFileSync(readmePath, readme.replace(/<!-- EVALS:START -->[\s\S]*?<!-- EVALS:END -->/, block));
}
writeFileSync(outDir ? join(outDir, "last-run.json") : join(import.meta.dirname, "./.last-run.json"), JSON.stringify(results, null, 2));
console.log(`\n${passed}/${results.length} passed`);
for (const s of summary) console.log(`  ${s.c}: ${s.pass}/${s.total}`);
process.exit(passed === results.length ? 0 : 1);
