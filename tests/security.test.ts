/**
 * The security-critical paths without a live deployment: token checks, the cost meter (Budget Durable Object on a real
 * SQLite), and the middleware order in the Worker (IP limit → auth → token limit → body checks; MCP origin first).
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { authenticate } from "../src/auth.ts";
import { Budget } from "../src/budget.ts";
import { sha256hex } from "../src/hash.ts";
import { app } from "../src/index.ts";

const TOKEN = "A".repeat(43);
const DAY = 86_400_000;

function fakeKv(entries: Record<string, unknown> = {}) {
  const m = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    get: async (k: string, type?: string) => (m.has(k) ? (type === "json" ? JSON.parse(m.get(k)!) : m.get(k)) : null),
    put: async (k: string, v: string) => void m.set(k, v),
  };
}
async function kvWith(record: unknown) {
  return fakeKv({ [await sha256hex(TOKEN)]: record });
}

describe("authenticate", () => {
  const future = new Date(Date.now() + DAY).toISOString();
  it("accepts a stored, unexpired token sent as Bearer (scheme case-insensitive)", async () => {
    const env = { TOKENS: await kvWith({ label: "mkm", expiresAt: future }) } as never;
    expect((await authenticate(env, `Bearer ${TOKEN}`)).ok).toBe(true);
    expect((await authenticate(env, `bearer ${TOKEN}`)).ok).toBe(true);
  });
  it("fails closed: missing, malformed, unknown, expired, bad expiry, bad label", async () => {
    const env = (r: unknown) => kvWith(r).then((TOKENS) => ({ TOKENS }) as never);
    const ok = await env({ label: "mkm", expiresAt: future });
    for (const h of [undefined, "", TOKEN, `Basic ${TOKEN}`, "Bearer short", `Bearer ${TOKEN}x y`]) expect((await authenticate(ok, h)).ok).toBe(false);
    expect((await authenticate(ok, `Bearer ${"B".repeat(43)}`)).ok).toBe(false);
    expect((await authenticate(await env({ label: "mkm", expiresAt: new Date(Date.now() - 1000).toISOString() }), `Bearer ${TOKEN}`)).ok).toBe(false);
    expect((await authenticate(await env({ label: "mkm", expiresAt: "soon" }), `Bearer ${TOKEN}`)).ok).toBe(false);
    expect((await authenticate(await env({ label: 7, expiresAt: future }), `Bearer ${TOKEN}`)).ok).toBe(false);
  });
});

/** Durable Object SQL storage on node:sqlite, with the same exec(...).one() shape. */
function budget() {
  const db = new DatabaseSync(":memory:");
  const sql = {
    exec(q: string, ...params: unknown[]) {
      const st = db.prepare(q);
      const rows = /^\s*select/i.test(q) ? st.all(...(params as never[])) : (st.run(...(params as never[])), []);
      return { one: () => rows[0], toArray: () => rows };
    },
  };
  return new Budget({ storage: { sql } } as never, {} as never);
}
const limits = { capUsd: 1, labelCapUsd: 0.4, labelDailyLimit: 3, labelPerMinute: 2 };

describe("Budget (cost meter)", () => {
  it("reserves the worst case against the global and per-token caps", () => {
    const b = budget();
    expect(b.reserve("a", "x", 0.3, { ...limits, labelPerMinute: 99 })).toEqual({ ok: true });
    expect(b.reserve("b", "x", 0.2, { ...limits, labelPerMinute: 99 })).toEqual({ ok: false, reason: "quota" }); // 0.5 > 0.4 per token
    expect(b.reserve("c", "y", 0.4, limits)).toEqual({ ok: true });
    expect(b.reserve("d", "z", 0.4, limits)).toEqual({ ok: false, reason: "budget" }); // 1.1 > 1 global
  });
  it("settles to the real cost, which frees budget; release only undoes unsettled reservations", () => {
    const b = budget();
    b.reserve("a", "x", 0.4, limits);
    b.settle("a", 0.01);
    expect(b.reserve("b", "x", 0.3, limits)).toEqual({ ok: true });
    b.release("a"); // already settled: stays counted
    expect(b.stats().spentUsd).toBeCloseTo(0.31);
    b.release("b");
    expect(b.stats().spentUsd).toBeCloseTo(0.01);
  });
  it("counts questions per day and per minute; retries and extra passes count only in dollars", () => {
    const b = budget();
    expect(b.reserve("a", "x", 0.01, limits).ok).toBe(true);
    expect(b.reserve("a-r", "x", 0.01, limits, true).ok).toBe(true); // retry of the same question
    expect(b.reserve("b", "x", 0.01, limits).ok).toBe(true);
    expect(b.reserve("c", "x", 0.01, limits)).toEqual({ ok: false, reason: "rate" }); // 2 per minute
    expect(b.reserve("c", "x", 0.01, { ...limits, labelPerMinute: 99 }).ok).toBe(true);
    expect(b.reserve("d", "x", 0.01, { ...limits, labelPerMinute: 99 })).toEqual({ ok: false, reason: "quota" }); // 3 a day
  });
  it("caps model calls per minute at twice the question limit, retries included", () => {
    const b = budget();
    const l = { ...limits, labelDailyLimit: 99 };
    expect(b.reserve("a", "x", 0.01, l).ok).toBe(true);
    for (const r of ["a-r", "a-p2", "a-p3"]) b.reserve(r, "x", 0.01, l, true);
    expect(b.reserve("a-p4", "x", 0.01, l, true)).toEqual({ ok: false, reason: "rate" }); // 4 calls = 2 × 2 per minute
    expect(b.reserve("b", "y", 0.01, l).ok).toBe(true); // other tokens unaffected
  });
});

describe("middleware order", () => {
  const env = async (over: Record<string, unknown> = {}) => ({
    TOKENS: await kvWith({ label: "mkm", expiresAt: new Date(Date.now() + DAY).toISOString() }),
    RL_IP: { limit: async () => ({ success: true }) },
    RL_TOKEN: { limit: async () => ({ success: true }) },
    TOKEN_DAILY_LIMIT: "500",
    ...over,
  });
  const auth = { authorization: `Bearer ${TOKEN}` };
  const no = { limit: async () => ({ success: false }) };

  it("the per-IP limit comes before auth, so token guessing is throttled", async () => {
    const res = await app.request("/api/v1/me", { headers: { authorization: "Bearer guess" } }, await env({ RL_IP: no }));
    expect(res.status).toBe(429);
  });
  it("auth comes before the per-token limit and the body checks", async () => {
    expect((await app.request("/api/v1/me", {}, await env({ RL_TOKEN: no }))).status).toBe(401);
    expect((await app.request("/api/v1/chat", { method: "POST", body: "not json" }, await env())).status).toBe(401);
    expect((await app.request("/api/v1/me", { headers: auth }, await env({ RL_TOKEN: no }))).status).toBe(429);
    expect((await app.request("/api/v1/me", { headers: auth }, await env())).status).toBe(200);
  });
  it("then the body: content type, size and shape", async () => {
    const e = await env();
    expect((await app.request("/api/v1/chat", { method: "POST", headers: { ...auth, "content-type": "text/plain" }, body: "{}" }, e)).status).toBe(415);
    expect((await app.request("/api/v1/chat", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: "x".repeat(70_000) }, e)).status).toBe(413);
    expect((await app.request("/api/v1/chat", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: '{"question":"hi","admin":true}' }, e)).status).toBe(400);
  });
  it("MCP rejects foreign browser origins before anything else", async () => {
    const res = await app.request("/mcp", { method: "POST", headers: { origin: "https://evil.example", ...auth } }, await env({ RL_IP: no }));
    expect(res.status).toBe(403);
  });
  it("security headers on every response, and no admin routes", async () => {
    const res = await app.request("/admin", {}, await env());
    expect(res.status).toBe(404);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
