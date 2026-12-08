import type { Budget } from "./budget.ts";

/** Minimal shape of a Workers Rate Limiting binding. */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  TOKENS: KVNamespace;
  BUDGET: DurableObjectNamespace<Budget>;
  /** Audit log (src/audit.ts); optional: without it nothing is logged to D1. */
  AUDIT?: D1Database;
  RL_TOKEN: RateLimiter;
  RL_IP: RateLimiter;
  ASSETS: Fetcher;
  AI?: Ai;
  LLM_PROVIDER: "anthropic" | "openai" | "workers-ai" | "dev-proxy";
  LLM_MODEL: string;
  DAILY_CAP_USD: string;
  TOKEN_DAILY_LIMIT: string;
  CANDIDATE_NAME: string;
  ANTHROPIC_API_KEY?: string;
  /** Optional read-only GitHub token (public repos only) for src/github.ts; raises the API rate limit. */
  GITHUB_TOKEN?: string;
  OPENAI_API_KEY?: string;
  /** OpenAI model used only while Anthropic is down (5xx/overload), never to get around a limit. Unset: no backup. */
  FALLBACK_MODEL?: string;
  /** "1": the Anthropic API enforces the JSON schema of answers and job matches (output_config.format). */
  STRUCTURED?: string;
  /** low (default) | medium | high. */
  LLM_EFFORT?: string;
  /** Local development only: URL of scripts/dev-llm-proxy.ts (must be localhost). */
  DEV_LLM_URL?: string;
  DEV_PROXY_SECRET?: string;
  /** Local runs behind a TLS proxy (Tailscale serve) only: trust X-Forwarded-For and assume https for non-localhost names. Never set on Cloudflare. */
  TRUST_FORWARDED?: string;
  /** Optional spoken answers (src/voice.ts). Voice is off unless both are set (wrangler secrets). */
  ELEVENLABS_API_KEY?: string;
  ELEVENLABS_VOICE_ID?: string;
  ELEVENLABS_MODEL?: string;
  /** Tests only: a stand-in for the ElevenLabs API. */
  ELEVENLABS_BASE_URL?: string;
  TTS_USD_PER_1K_CHARS?: string;
  /** Voice's own daily dollar cap (default: 40% of DAILY_CAP_USD), separate from chat's. */
  VOICE_DAILY_CAP_USD?: string;
}
