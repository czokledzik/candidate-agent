import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env.ts";
import { callLlm, refusedBeforeBilling } from "../src/llm.ts";

const env = {
  LLM_PROVIDER: "anthropic",
  LLM_MODEL: "claude-sonnet-5-5",
  ANTHROPIC_API_KEY: "test-anthropic",
  OPENAI_API_KEY: "test-openai",
  FALLBACK_MODEL: "gpt-6-luna",
} as unknown as Env;
const req = { system: "s", user: "u", maxTokens: 10 };

const openAiOk = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: "{\"ok\":true}" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 3 } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const anthropicError = (status: number, message: string) =>
  new Response(JSON.stringify({ type: "error", error: { type: "x", message } }), { status, headers: { "content-type": "application/json" } });

/** Routes fetch by host; records which hosts were called and the OpenAI request body. */
function stubFetch(anthropic: () => Response) {
  const calls: string[] = [];
  let openAiBody: { model?: string } = {};
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(new URL(url).host);
    if (url.includes("anthropic")) return anthropic();
    openAiBody = JSON.parse(String(init?.body));
    return openAiOk();
  });
  return { calls, body: () => openAiBody };
}

afterEach(() => vi.unstubAllGlobals());

describe("OpenAI backup", () => {
  it("answers with the backup model when Anthropic is overloaded", async () => {
    const f = stubFetch(() => anthropicError(529, "Overloaded"));
    const r = await callLlm(env, req);
    expect(r.fallbackModel).toBe("gpt-6-luna");
    expect(r.text).toBe('{"ok":true}');
    expect(f.body().model).toBe("gpt-6-luna");
    expect(f.calls).toEqual(["api.anthropic.com", "api.openai.com"]);
  });

  it("uses the backup on server errors", async () => {
    for (const status of [500, 503]) {
      stubFetch(() => anthropicError(status, "nope"));
      expect((await callLlm(env, req)).fallbackModel).toBe("gpt-6-luna");
    }
  });

  it("respects the spend cap and the key: no credits, billing and auth errors stop", async () => {
    for (const [status, msg] of [[400, "Your credit balance is too low to access the Anthropic API."], [400, "You have reached your specified workspace API usage limits."], [401, "invalid x-api-key"], [403, "forbidden"]] as const) {
      const f = stubFetch(() => anthropicError(status, msg));
      await expect(callLlm(env, req)).rejects.toThrow();
      expect(f.calls).toEqual(["api.anthropic.com"]);
    }
  });

  it("does not hide a bad request behind the backup", async () => {
    const f = stubFetch(() => anthropicError(400, "messages: field required"));
    await expect(callLlm(env, req)).rejects.toThrow();
    expect(f.calls).toEqual(["api.anthropic.com"]);
  });

  it("respects Anthropic's rate limit instead of bypassing it", async () => {
    const f = stubFetch(() => anthropicError(429, "rate limited"));
    await expect(callLlm(env, req)).rejects.toThrow();
    expect(f.calls).toEqual(["api.anthropic.com"]);
  });

  it("stays off when FALLBACK_MODEL is unset", async () => {
    stubFetch(() => anthropicError(529, "overloaded"));
    await expect(callLlm({ ...env, FALLBACK_MODEL: undefined } as Env, req)).rejects.toThrow();
  });

  it("never falls back on a timeout or dropped connection (that call may be billed)", () => {
    expect(refusedBeforeBilling(new Error("Request timed out."))).toBe(false);
    expect(refusedBeforeBilling({ status: 503, message: "x" })).toBe(true);
  });
});
