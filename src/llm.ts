import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "./env.ts";

export interface LlmRequest {
  system: string;
  user: string;
  maxTokens: number;
  /** JSON schema the reply must follow. Enforced by the Anthropic API when STRUCTURED=1; other providers ignore it. */
  schema?: Record<string, unknown>;
  /** Overrides LLM_MODEL (e.g. a cheaper model for the claim check). */
  model?: string;
}

export interface LlmResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** Prompt-cache tokens (priced differently from plain input). */
  cacheWriteTokens?: number;
  cacheReadTokens?: number;
  refused?: boolean;
  truncated?: boolean;
  /** Set when the backup provider answered: the model that did (for pricing and logs). */
  fallbackModel?: string;
}

export class LlmError extends Error {}
/** Misconfiguration detected before any network call: nothing was billed, so the reservation can be released. */
export class LlmConfigError extends LlmError {}

/**
 * USD per token for the budget meter (Anthropic list prices, prompts under 100k tokens). Unknown models, Workers AI
 * and the dev proxy are priced like Sonnet: an unpriced model can only make the breaker trip early, never late.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1 / 1e6, output: 0.5 / 1e6 },
  "claude-sonnet-5-5": { input: 2 / 1e6, output: 10 / 1e6 },
  // OpenAI list prices as published by third-party trackers (Dec 2026); cached input billed at 0.1x here (safe side).
  "gpt-6-luna": { input: 0.1 / 1e6, output: 0.5 / 1e6 },
  "gpt-6.2-sol": { input: 2 / 1e6, output: 10 / 1e6 },
};
const DEFAULT_PRICE = PRICES["claude-sonnet-5-5"];
export const priceOf = (model: string | undefined) => (model && PRICES[model]) || DEFAULT_PRICE;
export const MAX_OUTPUT_TOKENS = 1200; // default for short calls; includes adaptive thinking

export function estimateWorstCaseUsd(promptChars: number, maxOutputTokens = MAX_OUTPUT_TOKENS, model?: string): number {
  const price = priceOf(model);
  // chars/2 deliberately over-counts tokens (Polish text tokenises densely); output at the cap.
  return (promptChars / 2) * price.input + maxOutputTokens * price.output;
}

export function actualUsd(r: LlmResult, model?: string): number {
  const price = priceOf(model);
  return (
    r.inputTokens * price.input +
    (r.cacheWriteTokens ?? 0) * price.input * 1.25 +
    (r.cacheReadTokens ?? 0) * price.input * 0.1 +
    r.outputTokens * price.output
  );
}

const TIMEOUT_MS = 60_000; // Sonnet with long JSON can exceed 30 s; waiting on fetch costs no Worker CPU time

export async function callLlm(env: Env, req: LlmRequest): Promise<LlmResult> {
  switch (env.LLM_PROVIDER) {
    case "anthropic":
      try {
        return await callAnthropic(env, req);
      } catch (err) {
        if (!env.FALLBACK_MODEL || !env.OPENAI_API_KEY || !refusedBeforeBilling(err)) throw err;
        const r = await callOpenAi(env, { ...req, model: env.FALLBACK_MODEL });
        return { ...r, fallbackModel: env.FALLBACK_MODEL };
      }
    case "workers-ai":
      return callWorkersAi(env, req);
    case "openai":
      return callOpenAi(env, req);
    case "dev-proxy":
      return callDevProxy(env, req);
    default:
      throw new LlmConfigError("LLM provider is not configured.");
  }
}

/**
 * Anthropic is down: a server error or overload (5xx, 529), so the call wasn't processed or billed. Only then may the
 * backup provider answer. Limits are never routed around: no credits or the workspace spend cap (400 billing), a rate
 * limit (429) and a bad key (401/403) all stop here, because those limits are the point. Timeouts and dropped
 * connections don't count either: that call may already be billed, and a second one would exceed the reservation.
 */
export function refusedBeforeBilling(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  if (typeof status !== "number") return false;
  return status >= 500;
}

async function callAnthropic(env: Env, req: LlmRequest): Promise<LlmResult> {
  if (!env.ANTHROPIC_API_KEY) throw new LlmConfigError("ANTHROPIC_API_KEY is not set.");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: TIMEOUT_MS, maxRetries: 0 }); // a retry could bill twice against one reservation
  // Sampling parameters (temperature) are rejected by Haiku 5.5 / Sonnet 5.5; the schema is what makes output predictable.
  const effort = (["low", "medium", "high"] as const).find((e) => e === env.LLM_EFFORT) ?? "low";
  const format = req.schema && env.STRUCTURED === "1" ? { format: { type: "json_schema" as const, schema: req.schema } } : {};
  const msg = await client.messages.create({
    model: req.model ?? env.LLM_MODEL,
    max_tokens: req.maxTokens,
    output_config: { effort, ...format },
    system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: req.user }],
  });
  const text = msg.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
  // A refusal is still billed, so it is returned (and settled) rather than thrown.
  return {
    text,
    inputTokens: msg.usage.input_tokens,
    cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
    outputTokens: msg.usage.output_tokens,
    refused: msg.stop_reason === "refusal",
    truncated: msg.stop_reason === "max_tokens",
  };
}

/** OpenAI Chat Completions; the schema is enforced with strict json_schema (STRUCTURED=1). Prompt caching is automatic. */
async function callOpenAi(env: Env, req: LlmRequest): Promise<LlmResult> {
  if (!env.OPENAI_API_KEY) throw new LlmConfigError("OPENAI_API_KEY is not set.");
  const effort = (["low", "medium", "high"] as const).find((e) => e === env.LLM_EFFORT) ?? "low";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: req.model ?? env.LLM_MODEL,
      max_completion_tokens: req.maxTokens,
      reasoning_effort: effort,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ],
      ...(req.schema && env.STRUCTURED === "1"
        ? { response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema: req.schema } } }
        : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new LlmError(`openai returned ${res.status}`);
  const out = (await res.json()) as {
    choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  };
  const choice = out.choices?.[0];
  const cached = out.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    text: (choice?.message?.content ?? "").trim(),
    inputTokens: (out.usage?.prompt_tokens ?? 0) - cached,
    cacheReadTokens: cached,
    outputTokens: out.usage?.completion_tokens ?? 0,
    refused: Boolean(choice?.message?.refusal),
    truncated: choice?.finish_reason === "length",
  };
}

async function callWorkersAi(env: Env, req: LlmRequest): Promise<LlmResult> {
  if (!env.AI) throw new LlmConfigError("Workers AI binding is not configured.");
  const out = (await env.AI.run(env.LLM_MODEL as keyof AiModels, {
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ],
    max_tokens: req.maxTokens,
  } as never)) as { response?: string; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  return {
    text: (out.response ?? "").trim(),
    inputTokens: out.usage?.prompt_tokens ?? Math.ceil((req.system.length + req.user.length) / 2),
    outputTokens: out.usage?.completion_tokens ?? Math.ceil((out.response ?? "").length / 2),
  };
}

/** Local development only: forwards to scripts/dev-llm-proxy.ts, which runs `claude -p` on the developer's subscription. */
async function callDevProxy(env: Env, req: LlmRequest): Promise<LlmResult> {
  const url = env.DEV_LLM_URL ? new URL(env.DEV_LLM_URL) : null;
  if (!url || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new LlmConfigError("dev-proxy provider is only allowed against localhost.");
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dev-proxy-secret": env.DEV_PROXY_SECRET ?? "" },
    body: JSON.stringify(req),
    signal: AbortSignal.timeout(90_000), // claude -p is slower than the API; dev only
  });
  if (!res.ok) throw new LlmError(`dev proxy returned ${res.status}`);
  return (await res.json()) as LlmResult;
}
