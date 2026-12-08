import type { Env } from "./env.ts";
import { sha256hex, TOKEN_PATTERN } from "./hash.ts";

export interface TokenRecord {
  label: string;
  expiresAt: string; // ISO date
}

export type AuthResult = { ok: true; hash: string; record: TokenRecord } | { ok: false };

/** Bearer token only (header, never URL). KV is checked on every request, so deleting a token revokes it (≤ ~60 s). */
export async function authenticate(env: Env, authorization: string | undefined): Promise<AuthResult> {
  const match = /^Bearer +([^\s]+)$/i.exec((authorization ?? "").trim()); // the scheme is case-insensitive (RFC 9110)
  if (!match || !TOKEN_PATTERN.test(match[1])) return { ok: false };
  const hash = await sha256hex(match[1]);
  const record = await env.TOKENS.get<TokenRecord>(hash, "json");
  const expires = record ? Date.parse(record.expiresAt) : NaN;
  // Malformed expiry = invalid token (fail closed).
  if (!record || typeof record.label !== "string" || !Number.isFinite(expires) || expires <= Date.now()) return { ok: false };
  return { ok: true, hash, record };
}
