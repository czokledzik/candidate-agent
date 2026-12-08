/**
 * Creates an access token, prints it ONCE, and stores only its SHA-256 hash in KV.
 *
 *   node scripts/new-token.ts <label> <days> --remote   # production (Cloudflare)
 *   node scripts/new-token.ts <label> <days> --local    # wrangler dev storage
 *
 * Revoke: npx wrangler kv key delete --remote --binding TOKENS <hash>
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { sha256hex } from "../src/hash.ts";

const [label, daysArg, where] = process.argv.slice(2);
if (!label || !/^[a-z0-9-]{2,32}$/.test(label) || !daysArg || !["--remote", "--local"].includes(where ?? "")) {
  console.error("Usage: node scripts/new-token.ts <label: a-z0-9-> <days> --remote|--local");
  process.exit(1);
}
const days = Number(daysArg);
if (!Number.isInteger(days) || days < 1 || days > 60) {
  console.error("days must be an integer between 1 and 60");
  process.exit(1);
}
const token = randomBytes(32).toString("base64url");
const hash = await sha256hex(token);
const expiresAt = new Date(Date.now() + days * 86_400_000);
const record = JSON.stringify({ label, expiresAt: expiresAt.toISOString() });
execFileSync(
  "npx",
  ["wrangler", "kv", "key", "put", where, "--binding", "TOKENS", hash, record,
    ...(where === "--remote" ? ["--expiration", String(Math.floor(expiresAt.getTime() / 1000))] : [])],
  { stdio: ["ignore", "ignore", "inherit"] },
);
console.error(`Stored ${label} (${where.slice(2)}), expires ${expiresAt.toISOString()}, hash ${hash}`);
console.log(token);
