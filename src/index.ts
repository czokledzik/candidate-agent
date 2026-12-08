import { Hono, type Context, type MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { authenticate, type TokenRecord } from "./auth.ts";
import type { Env } from "./env.ts";
import { handleMcp } from "./mcp.ts";
import { answer, secondsToUtcMidnight, type Timings } from "./pipeline.ts";
import { InputError, LIMITS, parseChatInput } from "./validate.ts";
import { canVoice, speak, signAnswer, verifyAnswer, voiceEnabled, VOICE_MAX_CHARS } from "./voice.ts";
import { audit, purgeAudit } from "./audit.ts";
import { githubActivity } from "./github.ts";

export { Budget } from "./budget.ts";

type Vars = { requestId: string; tokenHash: string; token: TokenRecord; authMs: number };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

function apiError(c: C, status: number, error: string, hint: string, headers: Record<string, string> = {}) {
  // MCP clients parse JSON-RPC: on /mcp the same error comes as a JSON-RPC error envelope (HTTP status unchanged).
  if (c.req.path === "/mcp") {
    const code = status === 429 ? -32029 : status === 401 ? -32001 : status === 400 || status === 413 || status === 415 ? -32600 : -32000;
    return c.json({ jsonrpc: "2.0", id: null, error: { code, message: hint, data: { error, requestId: c.get("requestId") } } }, status as 400, headers);
  }
  return c.json({ error, hint, requestId: c.get("requestId") }, status as 400, headers);
}

app.use("*", async (c, next) => {
  c.set("requestId", crypto.randomUUID());
  await next();
  c.header("x-request-id", c.get("requestId"));
  c.header("cache-control", "no-store");
});
app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    crossOriginResourcePolicy: "same-origin",
    referrerPolicy: "no-referrer",
  }),
);

/** The origin callers use. Behind a local TLS proxy (TRUST_FORWARDED) the Worker sees http while callers use https. */
function publicOrigin(c: C): string {
  const u = new URL(c.req.url);
  if (c.env.TRUST_FORWARDED !== "1") return u.origin;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  return `${c.req.header("x-forwarded-proto") ?? (local ? "http" : "https")}://${u.host}`;
}

// 1. Per-IP limit (before auth, so token guessing is throttled too).
const ipLimit: MiddlewareHandler<{ Bindings: Env; Variables: Vars }> = async (c, next) => {
  // On Cloudflare the edge sets cf-connecting-ip. A local TLS proxy (TRUST_FORWARDED) passes the caller in X-Forwarded-For,
  // so callers don't all share the proxy's address.
  const fwd = c.env.TRUST_FORWARDED === "1" ? c.req.header("x-forwarded-for")?.split(",")[0].trim() : undefined;
  const ip = fwd || c.req.header("cf-connecting-ip") || "local";
  if (!(await c.env.RL_IP.limit({ key: ip })).success) {
    return apiError(c, 429, "rate_limited", "Too many requests from this address. Wait a minute.", { "retry-after": "60" });
  }
  await next();
};
// 2. Auth (Bearer only). 3. Per-token limit.
const auth: MiddlewareHandler<{ Bindings: Env; Variables: Vars }> = async (c, next) => {
  const t0 = Date.now();
  const result = await authenticate(c.env, c.req.header("authorization"));
  c.set("authMs", Date.now() - t0);
  if (!result.ok) {
    const sent = Boolean(c.req.header("authorization"));
    return apiError(c, 401, "unauthorized", sent
      ? "This token is not valid (wrong, expired or revoked). Send it as: Authorization: Bearer <token>"
      : "Send your access token as: Authorization: Bearer <token>. This server uses a static token, not OAuth: see GET /api/v1 for client setup.", {
      "www-authenticate": sent ? 'Bearer realm="candidate-agent", error="invalid_token"' : 'Bearer realm="candidate-agent"',
    });
  }
  if (!(await c.env.RL_TOKEN.limit({ key: result.hash })).success) {
    return apiError(c, 429, "rate_limited", "Too many requests for this token. Wait a minute.", { "retry-after": "60" });
  }
  c.set("tokenHash", result.hash);
  c.set("token", result.record);
  await next();
};
// 4. Body: JSON, size-capped while streaming (a missing Content-Length can't bypass the cap).
export class BodyError extends Error {
  constructor(
    readonly status: 400 | 413 | 415,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
async function readJsonBody(req: Request): Promise<unknown> {
  if ((req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new BodyError(415, "unsupported_media_type", "Send Content-Type: application/json.");
  }
  const tooLarge = () => new BodyError(413, "too_large", `Body must be at most ${LIMITS.bodyBytes} bytes.`);
  if (Number(req.headers.get("content-length") ?? 0) > LIMITS.bodyBytes) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > LIMITS.bodyBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new BodyError(400, "invalid_json", "Body is not valid JSON.");
  }
}
async function readJson(c: C): Promise<unknown | Response> {
  try {
    return await readJsonBody(c.req.raw);
  } catch (e) {
    if (e instanceof BodyError) return apiError(c, e.status, e.code, e.message);
    throw e;
  }
}

/** Keeps the model call + settle alive even if the client disconnects, so spend is always recorded. */
function keepAlive<T>(c: C, p: Promise<T>): Promise<T> {
  try {
    c.executionCtx.waitUntil(p);
  } catch {
    /* no execution context (unit tests) */
  }
  return p;
}

/** Retry-After for limit errors: the daily ones reset at 00:00 UTC, the per-minute one in a minute. */
function retryAfter(error: string): Record<string, string> {
  if (error === "rate_limited") return { "retry-after": "60" };
  return ["daily_budget_reached", "daily_quota_reached"].includes(error) ? { "retry-after": String(secondsToUtcMidnight()) } : {};
}

function serverTiming(authMs: number, t: Timings, blocked: boolean): string {
  const parts = [`auth;dur=${authMs}`];
  if (t.budget !== undefined) parts.push(`budget;dur=${t.budget}`);
  if (t.llm !== undefined) parts.push(`llm;dur=${t.llm}`);
  if (t.guard !== undefined) parts.push(`guard;dur=${t.guard}${blocked ? ';desc="blocked"' : ""}`);
  return parts.join(", ");
}

app.get("/api/v1", (c) => {
  const host = publicOrigin(c);
  return c.json({
    name: "Candidate recruitment agent",
    about:
      "Answers questions about the candidate's CV, experience, projects, skills and limitations, only from a reviewed profile. " +
      "If something isn't in the profile it replies: \"I don't have that information – please ask the candidate directly.\" English or Polish.",
    privacy: "Questions and answers are logged for 30 days, only for this recruitment, then deleted automatically.",
    auth: "Authorization: Bearer $MKM_TOKEN (tokens are issued per evaluator; see the email). Never put the token in the URL.",
    endpoints: {
      "POST /api/v1/chat": {
        body: {
          question: "string, 1–1500 characters, English or Polish",
          history: "optional, earlier turns: [{role:'user',content},{role:'assistant',content},…], alternating, starting with user and ending with assistant, ≤6 pairs, each content ≤2000 characters, ≤8000 characters in total with the question",
          other: "unknown fields are rejected (400); body ≤64 KB; Content-Type: application/json",
        },
        response: {
          answer: "string: the whole answer",
          requestId: "string",
          parts: "optional [short answer, details]: the same text as answer, split for chat UIs",
          options: "optional, up to 2 clarifying follow-up questions for broad questions (ask one of them to narrow the answer)",
          unknown: "string[]: the asked things the profile doesn't cover (the answer then contains the don't-know sentence once)",
          unanswered: "string[], only when present: asked things past the 20-per-question limit, not answered; ask about them separately",
          corrections: "string[]: false premises in the question or history that the answer corrects, each backed by a profile quote",
          sources: "[{quote, section}]: verbatim profile quotes behind the answer, each checked by the server; a claim without one is reported as unknown",
          voice: "only when spoken answers are enabled: a signature for POST /api/v1/speak over parts[0] when parts is present, otherwise over answer",
        },
      },
      "GET /api/v1/me": "token label, expiry, and whether spoken answers are enabled (voice)",
      "GET /api/v1/github": "live metadata (language, stars, created/last push) of the public repos named in the profile, from the GitHub API, cached up to an hour",
      "POST /api/v1/speak": "only when voice is enabled: {text, voice} from a /chat response (text = parts[0] if present, else answer) → audio/mpeg in a synthetic AI voice (not the candidate's)",
      "POST /mcp": {
        transport: "MCP Streamable HTTP, stateless JSON-RPC, JSON responses, no sessions. Bad arguments come back as a tool result with isError: true.",
        tools: {
          "ask_candidate(question, history?)": "open questions, one model call",
          "match_job_requirements(requirements[], language?)": "met / partial / no_evidence per requirement with server-verified verbatim quotes, one model call",
          "list_projects(tech?, status?)": "structured projects, no model call",
          "get_project(id)": "one project, no model call",
          "get_skills()": "self-rated skills 1–5, no model call",
          "get_limitations()": "stated gaps, no model call",
          "get_logistics()": "location, notice, contract; undisclosed items marked disclosed=false, no model call",
          "get_github_activity()": "live metadata of the public repos named in the profile, from the GitHub API, no model call",
        },
        resources: { "candidate://profile": "the whole reviewed profile (Markdown)" },
        structuredOutput: "data tools and match_job_requirements return structuredContent with an outputSchema",
      },
    },
    mcpClients: {
      note: "Static bearer token, no OAuth. Clients that only offer an OAuth login (some desktop/web connectors) need a bridge that adds the header.",
      "Claude Code": `claude mcp add --transport http candidate ${host}/mcp --header "Authorization: Bearer $MKM_TOKEN"`,
      "JSON config (Cursor, VS Code, others with headers)": { type: "http", url: `${host}/mcp`, headers: { Authorization: "Bearer <token>" } },
      "OAuth-only clients (via a local bridge)": `npx mcp-remote ${host}/mcp --header "Authorization:Bearer \${MKM_TOKEN}"`,
    },
    limits: {
      perTokenPerMinute: "30 requests (Cloudflare's limiter, approximate) and at most 30 model-backed questions (counted exactly)",
      perIpPerMinute: 60,
      perTokenPerDay: Number(c.env.TOKEN_DAILY_LIMIT) || null,
      perTokenDailyCostShare: "at most 40% of the agent's daily cost budget",
      errors: {
        shape: "JSON {error, hint, requestId}",
        "400": "invalid_request / invalid_json",
        "401": "unauthorized (missing, wrong, expired or revoked token)",
        "403": "forbidden_origin (MCP from a foreign browser origin) / not_an_answer (speak)",
        "405": "method_not_allowed (header Allow lists the method)",
        "413": "too_large (body, question or conversation over the limits)",
        "415": "unsupported_media_type (send application/json)",
        "429": "rate_limited or daily_quota_reached (Retry-After in seconds)",
        "503": "daily_budget_reached: the agent's daily cost budget is used up; resets 00:00 UTC",
      },
    },
    examples: {
      rest: `curl -s ${host}/api/v1/chat -H "Authorization: Bearer $MKM_TOKEN" -H "Content-Type: application/json" -d '{"question":"What are his main limitations?"}'`,
      mcp: `curl -s ${host}/mcp -H "Authorization: Bearer $MKM_TOKEN" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ask_candidate","arguments":{"question":"What are his main limitations?"}}}'`,
    },
  });
});

app.get("/api/v1/me", ipLimit, auth, (c) =>
  c.json({ label: c.get("token").label, expiresAt: c.get("token").expiresAt, voice: voiceEnabled(c.env) }),
);

app.get("/api/v1/github", ipLimit, auth, async (c) => c.json(await githubActivity(c.env, c.get("requestId"))));

app.post("/api/v1/chat", ipLimit, auth, async (c) => {
  const body = await readJson(c);
  if (body instanceof Response) return body;
  let input;
  try {
    input = parseChatInput(body);
  } catch (err) {
    if (err instanceof InputError) return apiError(c, err.status, err.status === 413 ? "too_large" : "invalid_request", err.message);
    throw err;
  }
  const started = Date.now();
  const out = await keepAlive(c, answer(c.env, c.get("token").label, input, c.get("requestId")));
  c.header("server-timing", serverTiming(c.get("authMs"), out.timings, out.ok && out.blocked));
  keepAlive(c, audit(c.env, {
    requestId: c.get("requestId"), label: c.get("token").label, channel: c.req.header("origin") === publicOrigin(c) ? "web" : "rest",
    question: input.question, historyTurns: input.history.length, ms: Date.now() - started, usd: out.timings.usd,
    ...(out.ok
      ? { status: out.blocked ? "blocked" : "ok", answer: out.answer, unknown: out.unknown.length, corrections: out.corrections.length }
      : { status: out.error }),
  }, input.history.map((h) => h.content).join("\n")));
  if (!out.ok) {
    return apiError(c, out.status, out.error, out.hint, retryAfter(out.error));
  }
  // With voice on, the spoken text is signed so /api/v1/speak can voice exactly that and nothing else.
  // A split answer is spoken only up to the short part: the details stay on screen (and cost no voice characters).
  const spoken = out.parts?.[0] ?? out.answer;
  const voice = voiceEnabled(c.env) && canVoice(spoken, c.env.CANDIDATE_NAME) ? await signAnswer(c.env, spoken, c.get("tokenHash")) : undefined;
  return c.json({
    answer: out.answer, requestId: c.get("requestId"),
    ...(out.parts ? { parts: out.parts } : {}),
    ...(out.options ? { options: out.options } : {}),
    unknown: out.unknown, ...(out.unanswered ? { unanswered: out.unanswered } : {}), corrections: out.corrections, sources: out.sources,
    ...(voice ? { voice } : {}),
  });
});

app.post("/api/v1/speak", ipLimit, auth, async (c) => {
  if (!voiceEnabled(c.env)) return apiError(c, 404, "voice_disabled", "Spoken answers are not enabled on this deployment.");
  const body = await readJson(c);
  if (body instanceof Response) return body;
  const { text, voice } = (body ?? {}) as { text?: unknown; voice?: unknown };
  if (typeof text !== "string" || !text.trim() || text.length > VOICE_MAX_CHARS || typeof voice !== "string") {
    return apiError(c, 400, "invalid_request", `Send {"text": <an answer from /api/v1/chat>, "voice": <its "voice" field>}, text ≤ ${VOICE_MAX_CHARS} chars.`);
  }
  if (!(await verifyAnswer(c.env, text, voice, c.get("tokenHash")))) {
    return apiError(c, 403, "not_an_answer", "Only answers this agent gave can be spoken (the signature doesn't match the text).");
  }
  const out = await keepAlive(c, speak(c.env, c.get("token").label, text, c.get("requestId")));
  if (!out.ok) {
    return apiError(c, out.status, out.error, out.hint, retryAfter(out.error));
  }
  return new Response(out.audio, { headers: { "content-type": out.contentType, "cache-control": "no-store", "x-request-id": c.get("requestId") } });
});

// MCP: reject foreign browser origins before anything else (DNS-rebinding guidance in the MCP spec).
const mcpOrigin: MiddlewareHandler<{ Bindings: Env; Variables: Vars }> = async (c, next) => {
  const origin = c.req.header("origin");
  if (origin && origin !== publicOrigin(c)) {
    return apiError(c, 403, "forbidden_origin", "Browser requests from other origins are not allowed on /mcp.");
  }
  await next();
};
app.post("/mcp", mcpOrigin, ipLimit, auth, async (c) => {
  let body: unknown;
  try {
    body = await readJsonBody(c.req.raw);
  } catch (e) {
    if (!(e instanceof BodyError)) throw e;
    // JSON-RPC error shape for MCP clients; -32700 = parse error.
    return c.json({ jsonrpc: "2.0", id: null, error: { code: e.code === "invalid_json" ? -32700 : -32600, message: e.message } }, e.status);
  }
  const res = await handleMcp(c.env, c.get("token").label, body, c.get("requestId"), c.req.header("mcp-protocol-version"), (p) =>
    keepAlive(c, p),
  );
  res.headers.set("x-request-id", c.get("requestId"));
  return res;
});
app.on(["GET", "DELETE", "PUT", "PATCH"], "/mcp", (c) =>
  apiError(c, 405, "method_not_allowed", "This MCP server is stateless: use POST with JSON-RPC.", { allow: "POST" }),
);

// Known REST paths with the wrong method: 405 + Allow, not 404.
for (const [path, allow] of [["/api/v1", "GET"], ["/api/v1/me", "GET"], ["/api/v1/github", "GET"], ["/api/v1/chat", "POST"], ["/api/v1/speak", "POST"]] as const) {
  app.all(path, (c) => apiError(c, 405, "method_not_allowed", `Use ${allow} on ${path}.`, { allow }));
}

app.notFound((c) => apiError(c, 404, "not_found", "See GET /api/v1 for the available endpoints."));
app.onError((err, c) => {
  console.error(JSON.stringify({ requestId: c.get("requestId"), event: "unhandled", message: String(err) }));
  if (c.req.path === "/mcp") return c.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error." } }, 500);
  return apiError(c, 500, "internal_error", "Something went wrong. Quote the requestId if you report it.");
});

export { app };
export default {
  fetch: app.fetch,
  // Daily Cron Trigger (wrangler.jsonc): the audit log is purged after 30 days even when nobody asks anything.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(purgeAudit(env));
  },
} satisfies ExportedHandler<Env>;
