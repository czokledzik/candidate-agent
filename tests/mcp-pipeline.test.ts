import { describe, expect, it } from "vitest";
import type { Env } from "../src/env.ts";
import { handleMcp } from "../src/mcp.ts";
import { positive, secondsToUtcMidnight } from "../src/pipeline.ts";

const env = {} as Env;
const call = (body: unknown, header?: string) => handleMcp(env, "t", body, "r", header);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

describe("config parsing fails closed", () => {
  it.each([[undefined], [""], ["abc"], ["1,00"], ["$1"], ["0"], ["-1"], ["NaN"], ["Infinity"]])("rejects %j", (v) => {
    expect(positive(v)).toBeNull();
  });
  it("accepts positive numbers", () => {
    expect(positive("1.00")).toBe(1);
    expect(positive("500")).toBe(500);
  });
  it("retry-after counts to UTC midnight", () => {
    expect(secondsToUtcMidnight(Date.UTC(2026, 0, 1, 23, 59, 0))).toBe(60);
    expect(secondsToUtcMidnight(Date.UTC(2026, 0, 1, 0, 0, 0))).toBe(86400);
  });
});

describe("MCP JSON-RPC", () => {
  it("initialize negotiates a supported version and falls back to the newest", async () => {
    const r = (await (await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "1999-01-01" } })).json()) as J;
    expect(r.result.protocolVersion).toBe("2025-11-25");
  });
  it("acknowledges notifications and responses with 202", async () => {
    expect((await call({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await call({ jsonrpc: "2.0", id: 5, result: {} })).status).toBe(202);
    expect((await call({ jsonrpc: "2.0" })).status).toBe(400); // neither a request, a notification nor a response
  });
  it("rejects null ids, batches and bad protocol headers", async () => {
    expect((await call({ jsonrpc: "2.0", id: null, method: "ping" })).status).toBe(400);
    expect((await call([{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400);
    expect((await call({ jsonrpc: "2.0", id: 1, method: "ping" }, "1999-01-01")).status).toBe(400);
    expect((await call({ jsonrpc: "2.0", id: 1, method: "ping" }, "2025-06-18")).status).toBe(200);
  });
  it("lists read-only tools and rejects unknown tools and bad args", async () => {
    const list = (await (await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json()) as J;
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(["ask_candidate", "match_job_requirements", "list_projects", "get_project", "get_skills", "get_limitations", "get_logistics", "get_github_activity"]);
    for (const t of list.result.tools) expect(t.annotations.readOnlyHint).toBe(true);
    const unknown = (await (await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "admin" } })).json()) as J;
    expect(unknown.error.code).toBe(-32602);
    const bad = (await (await call({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "ask_candidate", arguments: { question: "" } } })).json()) as J;
    expect(bad.result.isError).toBe(true); // bad arguments come back as a tool result the model can read
    expect(bad.result.content[0].text).toMatch(/invalid_arguments/);
    const nope = (await (await call({ jsonrpc: "2.0", id: 6, method: "prompts/list" })).json()) as J;
    expect(nope.error.code).toBe(-32601);
  });
  it("serves structured data without a model call, and the profile as a resource", async () => {
    const skills = (await (await call({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_skills", arguments: {} } })).json()) as J;
    expect(skills.result.isError).toBe(false);
    expect(skills.result.structuredContent.skills[0]).toMatchObject({ skill: "n8n", level: 5 });
    const p2 = (await (await call({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "get_project", arguments: { id: "project-2" } } })).json()) as J;
    expect(p2.result.structuredContent.title).toMatch(/B2B distributor/);
    const bad = (await (await call({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "get_project", arguments: { id: "project-99" } } })).json()) as J;
    expect(bad.result.isError).toBe(true);
    const live = (await (await call({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "list_projects", arguments: { status: "in production" } } })).json()) as J;
    expect(live.result.structuredContent.projects.every((p: { status: string }) => p.status === "in production")).toBe(true);
    const res = (await (await call({ jsonrpc: "2.0", id: 11, method: "resources/read", params: { uri: "candidate://profile" } })).json()) as J;
    expect(res.result.contents[0].text).toMatch(/^# Candidate profile/);
    const badMatch = (await (await call({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "match_job_requirements", arguments: { requirements: [] } } })).json()) as J;
    expect(badMatch.result.isError).toBe(true);
  });
});
