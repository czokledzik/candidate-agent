/** SHA-256 as lowercase hex. Shared by the Worker and scripts/new-token.ts so hashes always match. */
export async function sha256hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Tokens are 32 random bytes, base64url (43 chars). Anything else is rejected before a KV lookup. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
