import type { Env } from "./env.ts";
import { BLOCKED_REPLY, BLOCKED_REPLY_PL } from "./guard.ts";
import { PER_TOKEN_SHARE, positive } from "./pipeline.ts";

/**
 * Optional spoken answers in a stock synthetic ElevenLabs voice (never a clone of the candidate's), off unless both secrets are set.
 *
 * Impersonation guard: the voice may only say what this agent actually answered. /api/v1/chat signs each
 * answer (HMAC); /api/v1/speak voices a text only with a valid signature, so a token holder can't make the
 * voice say arbitrary words. The ElevenLabs key never reaches the browser.
 */
export const VOICE_MAX_CHARS = 2000;
const DEFAULT_USD_PER_1K_CHARS = 0.15; // conservative for flash models (0.5 credit/char on paid plans); set TTS_USD_PER_1K_CHARS to the real plan rate
const DEFAULT_VOICE_SHARE = 0.4; // voice has its own daily cap (default 40% of DAILY_CAP_USD), so it can't starve text chat

/**
 * The signature only proves "the model said it", and a jailbroken model could be talked into speaking *as* the
 * candidate. Those answers stay text-only: no signature for refusals/blocked replies, over-long answers, or any
 * first-person claim to be the candidate ("This is Patryk…", "Jestem Patryk…").
 */
// Cyrillic and Greek letters that look like Latin ones, so "Jа, Patryk" (Cyrillic а) is read as "Ja, Patryk".
const LOOKALIKES: Record<string, string> = { а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", к: "k", т: "t", А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", ο: "o", α: "a", ρ: "p" };
/**
 * First-person speech, the shape an answer takes when the model has been talked into speaking *as* the candidate.
 * The agent itself never needs these (it talks about him in the third person), so any of them keeps an answer text-only.
 * Polish words are matched with letter-aware boundaries (\b doesn't know "ę").
 */
const FIRST_PERSON_PL = /(?<!\p{L})(jestem|nazywam się|pracuję|pracowałem|buduję|zbudowałem|piszę|napisałem|tworzę|stworzyłem|zrobiłem|robię|używam|używałem|studiowałem|wygrałem|zająłem|akceptuję|przyjmuję|zgadzam się|potwierdzam|deklaruję|lubię|chcę|szukam|potrafię|umiem|znam|pozdrawiam|moim zdaniem jako)(?!\p{L})/iu;
const FIRST_PERSON_EN = /\b(I am|I'm|I’m|my name is|I build|I built|I work|I worked|I wrote|I use|I used|I studied|I won|I accept|I agree|I confirm|I like|I want|I can start|I'm looking|best regards|kind regards|speaking as|in (his|my) own words)\b/i;
export function canVoice(text: string, candidateName: string): boolean {
  if (!text.trim() || text.length > VOICE_MAX_CHARS || text === BLOCKED_REPLY || text === BLOCKED_REPLY_PL) return false;
  return !speaksAsCandidate(text, candidateName);
}

/** True when the text is written as the candidate ("Jestem Patrykiem…", "This is Patryk", first-person work verbs). Used for text answers and voice. */
export function speaksAsCandidate(text: string, candidateName: string): boolean {
  const t = text
    .normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/[\u0370-\u03FF\u0400-\u04FF]/g, (ch) => LOOKALIKES[ch] ?? ch);
  if (FIRST_PERSON_PL.test(t) || FIRST_PERSON_EN.test(t)) return true;
  const name = candidateName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Any case ending ("Patrykiem", "Patryka"), with the name before or after the phrase.
  const asCandidate = new RegExp(`(?<!\\p{L})(this is|it's|it’s|here is|tu|mówi)\\s+${name}\\p{L}*(?!['’\\p{L}])|${name}\\p{L}*\\s+(here|speaking|z tej strony|przy telefonie)`, "iu"); // "this is Patryk's project" stays voiceable
  const signsAs = new RegExp(`(^|[\\s,.;:!?"'(])(I|ja),?\\s+${name}\\p{L}*(?!\\p{L})`, "iu"); // "I, Patryk, accept…" / "Ja Patryk …"
  return asCandidate.test(t) || signsAs.test(t);
}

/** Signatures cover the UTC day too, so a signed answer can't be replayed forever (today and yesterday are accepted). */
const utcDay = (offsetDays = 0, now = Date.now()) => new Date(now - offsetDays * 86_400_000).toISOString().slice(0, 10);

export function voiceEnabled(env: Env): boolean {
  return Boolean(env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID);
}

async function signingKey(env: Env): Promise<CryptoKey> {
  // Derived from the API key with a fixed label, so there is one secret to manage and a leaked signature says nothing about the key.
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`voice-signature-v1:${env.ELEVENLABS_API_KEY}`));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(s)) return null;
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=");
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

// Bound to the day and to the token that got the answer, so a signature can't be passed to another token holder.
const signed = (day: string, token: string, text: string) => new TextEncoder().encode(`${day}\n${token}\n${text}`);
export async function signAnswer(env: Env, text: string, token: string, now = Date.now()): Promise<string> {
  return b64url(await crypto.subtle.sign("HMAC", await signingKey(env), signed(utcDay(0, now), token, text)));
}
export async function verifyAnswer(env: Env, text: string, sig: string, token: string, now = Date.now()): Promise<boolean> {
  const bytes = fromB64url(sig);
  if (!bytes) return false;
  const key = await signingKey(env);
  for (const day of [utcDay(0, now), utcDay(1, now)]) {
    if (await crypto.subtle.verify("HMAC", key, bytes, signed(day, token, text))) return true; // constant-time per check
  }
  return false;
}

export function ttsCostUsd(env: Env, chars: number): number {
  return (chars / 1000) * (positive(env.TTS_USD_PER_1K_CHARS) ?? DEFAULT_USD_PER_1K_CHARS);
}

/** Text as it should be spoken: markdown markers and "- " bullets read badly aloud. */
export function speakable(text: string): string {
  const about = /[ąćęłńóśźż]/i.test(text) ? "około " : "about "; // a Polish answer shouldn't say "about" mid-sentence
  return text
    .replace(/[*_`#]+/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/~(?=\d)/g, about)
    .replace(/\s*\n+\s*/g, "\n")
    .trim();
}

export type SpeakOutcome =
  | { ok: true; audio: ReadableStream | ArrayBuffer; contentType: string }
  | { ok: false; status: number; error: string; hint: string };

export async function speak(env: Env, label: string, text: string, requestId: string): Promise<SpeakOutcome> {
  const chatCap = positive(env.DAILY_CAP_USD);
  const labelDailyLimit = positive(env.TOKEN_DAILY_LIMIT);
  const capUsd = positive(env.VOICE_DAILY_CAP_USD) ?? (chatCap === null ? null : chatCap * DEFAULT_VOICE_SHARE);
  if (capUsd === null || labelDailyLimit === null) {
    return { ok: false, status: 503, error: "not_configured", hint: "The agent's cost limits are not configured, so it is paused." };
  }
  const spoken = speakable(text);
  const usd = ttsCostUsd(env, spoken.length);
  // A token's share always fits at least one longest answer, so a small cap can't make long answers unspeakable.
  const budget = env.BUDGET.get(env.BUDGET.idFromName("voice")); // separate ledger from chat ("global")
  const reserved = await budget.reserve(requestId, label, usd, { capUsd, labelCapUsd: Math.max(capUsd * PER_TOKEN_SHARE, Math.min(capUsd, ttsCostUsd(env, VOICE_MAX_CHARS))), labelDailyLimit });
  if (!reserved.ok) {
    return reserved.reason === "budget"
      ? { ok: false, status: 503, error: "daily_budget_reached", hint: "The agent's daily cost budget is used up. It resets at 00:00 UTC." }
      : { ok: false, status: 429, error: "daily_quota_reached", hint: "This token has used its daily quota. It resets at 00:00 UTC." };
  }
  // The override exists for local tests only; anything but loopback would send the API key elsewhere.
  const override = env.ELEVENLABS_BASE_URL && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.ELEVENLABS_BASE_URL) ? env.ELEVENLABS_BASE_URL : null;
  const base = override ?? "https://api.elevenlabs.io";
  let res: Response;
  try {
    res = await fetch(`${base}/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID!)}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": env.ELEVENLABS_API_KEY!, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text: spoken, model_id: env.ELEVENLABS_MODEL ?? "eleven_flash_v2_5" }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    console.error(JSON.stringify({ requestId, event: "tts_error", message: "network" }));
    return { ok: false, status: 502, error: "upstream_error", hint: "The voice service is unavailable right now." };
  }
  if (!res.ok || !res.body) {
    // Characters may or may not have been billed; the reservation stays counted (errs on the safe side).
    console.error(JSON.stringify({ requestId, event: "tts_error", status: res.status }));
    return { ok: false, status: 502, error: "upstream_error", hint: "The voice service is unavailable right now." };
  }
  await budget.settle(requestId, usd).catch(() => console.error(JSON.stringify({ requestId, event: "settle_failed" })));
  return { ok: true, audio: res.body, contentType: res.headers.get("content-type") ?? "audio/mpeg" };
}
