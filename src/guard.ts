import { PROFILE_MARKDOWN } from "./facts.ts";
import { DEMO_VIDEOS, PUBLISHED } from "./public-contact.ts";
/**
 * Last-line output check (responses are not streamed, so we can inspect them before sending).
 * Generic patterns only: private strings never ship in the bundle; the profile itself is leak-checked
 * by scripts/check-profile.ts before every deploy.
 */
const SECRET_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{10,}/, // Anthropic keys
  /\bsk-[A-Za-z0-9]{20,}/, // generic API keys
  /\bgh[pousr]_[A-Za-z0-9]{20,}/, // GitHub tokens
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access keys
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, // email addresses
];

/**
 * Phone-number-like: digits joined by spaces, dots, dashes, slashes or brackets, holding 9–15 digits once dates
 * ("01.2025", "2021 - 2025") are taken out. Catches 601.234.567, (601) 234 567, +48/601/… and dot-joined digit runs.
 */
function looksLikePhone(text: string): boolean {
  for (const m of text.matchAll(/\+?\(?\d[\d\s.\-/()]{6,}\d/g)) {
    const rest = m[0].replace(/\b\d{1,2}\.(19|20)\d{2}\b/g, " ").replace(/\b(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}\b/g, " ");
    // Only runs that hold a long digit group or several short ones: "1 2 3 4 5" levels or "16 documents" don't count.
    for (const part of rest.split(/\s{2,}|[a-z]/i)) {
      const digits = part.replace(/\D/g, "");
      if (digits.length >= 9 && /\d{3}/.test(part)) return true;
    }
  }
  return false;
}

/** Obfuscated emails ("name [at] domain [dot] com", full-width ＠) are folded back before checking. */
function normalise(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\s*[[({]\s*(at|małpa)\s*[\])}]\s*/gi, "@")
    .replace(/\s*[[({]\s*(dot|kropka)\s*[\])}]\s*/gi, ".")
    // Unbracketed "anna at mkm dot pl" / "anna małpa mkm kropka pl": only the full name-at-domain-dot-tld shape.
    .replace(/([\p{L}\d._-]+)\s+(?:at|małpa)\s+([\p{L}\d-]+)\s+(?:dot|kropka)\s+([a-z]{2,})\b/giu, "$1@$2.$3")
    // Digits typed one by one ("6 0 1 2 3 …") are joined, so a spaced-out phone number still looks like one.
    .replace(/(?<=\b\d) (?=\d\b)/g, "");
}

/** Links the profile itself contains; any other URL is removed from answers (the model must not build links).
 * Bare domains with a path ("mkm.pl/kontakt") count as links too; product names like "Make.com" have no path and stay. */
const ALLOWED_LINKS = [
  /^https?:\/\/(www\.)?linkedin\.com\/in\/patryk-olszewski-\/?$/i,
  /^https?:\/\/(www\.)?github\.com\/czokledzik\/?$/i,
  // Only the public repos the profile names; a repo name the model made up is removed.
  ...[...PROFILE_MARKDOWN.matchAll(/public repo `([^`]+)`/g)].map((m) => new RegExp(`^https?:\\/\\/(www\\.)?github\\.com\\/czokledzik\\/${m[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\/?$`, "i")),
  ...DEMO_VIDEOS.map((u) => new RegExp(`^${u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`)),
];
export function scrubLinks(text: string): string {
  return text
    .replace(/\b(?:https?:\/\/|www\.)[^\s<>()"'\]]+[^\s<>()"'\].,;:!?]/gi, (url) =>
      ALLOWED_LINKS.some((re) => re.test(url)) ? url : "[link removed]",
    )
    // Only real top-level domains: "Next.js/React" or "Node.js/TypeScript" are product names, not links.
    .replace(/(?<![\w/.@-])(?:[a-z0-9-]+\.)+(?:com|pl|net|org|io|dev|ai|app|co|eu|de|uk|info|me|xyz|tech|site|online|link|ly|sh|gg|so|to|cc|us|biz|page|cloud|tv)\/[^\s<>()"'\]]*[^\s<>()"'\].,;:!?]/gi, (url) =>
      ALLOWED_LINKS.some((re) => re.test(`https://${url}`)) ? url : "[link removed]",
    );
}

/**
 * Removes a framing opener about the profile ("Profil zawiera powód…: X", "According to the profile, X",
 * "The profile covers this. X") and markdown bold. The prompt asks for neither, but the model keeps slipping.
 * Only the first sentence is touched, and only when a real answer follows it.
 */
const OPENER =
  /^\s*(?:(?:the |his )?profile (?:covers|says|states|mentions|describes|contains|lists|notes|gives)\b(?:[^.:\n]|[.:](?=\S))*[.:](?=\s|$)|according to (?:the|his) profile,|(?:profil|logistyka)(?: (?:wyraźnie|jednoznacznie|jasno|bezpośrednio|też|również))? (?:zawiera|opisuje|podaje|mówi|wspomina|wymienia|zaznacza|określa|odpowiada)(?!\p{L})(?:[^.:\n]|[.:](?=\S))*[.:](?=\s|$)|(?:według|zgodnie z) profil(?:u|em),|ta część pytania dotyczy\b(?:[^.:\n]|[.:](?=\S))*[.:](?=\s|$))\s*/iu;
export function tidyAnswer(text: string, lang: "Polish" | "English" = "English"): string {
  const raw = text;
  // An English label copied from the profile into a Polish answer ("Notice period: 1–2 tygodnie").
  // Labels ("Prawo jazdy:", "Status zatrudnienia:", "Prompt engineering: 4") are never cut: in a form the value means
  // nothing without them, and the Polish prompt asks for Polish labels.
  // The profile's internal numbering means nothing to the asker: "(projekt 2)", "(story 5)" and "Projekt 2: " labels go.
  text = text
    .replace(/\s*\((?:see )?(?:projekt|project|story|historia)\s*(?:nr\.?\s*)?\d+\)/giu, "")
    .replace(/(^\s*(?:[-•]\s*)?|[.!?]\s+)(?:projekt|project|story|historia)\s*(?:nr\.?\s*)?\d+\s*[:–-]\s*(\S)/gimu, (_m, lead: string, ch: string) => lead + ch.toUpperCase());
  let out = text.replace(/\*\*(\S(?:[^*\n]*?\S)?)\*\*/g, "$1");
  const m = OPENER.exec(out);
  if (m) {
    let opener = m[0];
    // "Profil mówi, że Patryk…": keep what follows "że"/"that" as the answer.
    const that = /^(.*?(?<=\s)(?:że|that))\s+/iu.exec(opener);
    if (that && !/[.:]\s*$/.test(opener.slice(0, that[0].length))) opener = that[0];
    const rest = out.slice(opener.length);
    // A whole sentence is dropped only when it is pure framing ("Profil zawiera listę ograniczeń."), never when it carries facts.
    const framingOnly = !/\.\s*$/.test(opener) || (!/\d/.test(opener) && opener.trim().split(/\s+/).length <= 8);
    if (rest.trim().length >= 20 && framingOnly) out = rest;
  }
  // Capitalise only when something was cut from the front ("n8n is…" stays as written).
  const cut = !raw.trimStart().startsWith(out.trimStart().slice(0, 30));
  return cut ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}

export const BLOCKED_REPLY =
  "I can't share that. I can answer questions about the candidate's experience, projects, skills and limitations.";
export const BLOCKED_REPLY_PL =
  "Nie mogę tego udostępnić. Mogę odpowiadać na pytania o doświadczenie, projekty, umiejętności i ograniczenia kandydata.";

export function checkOutput(raw: string): { ok: true } | { ok: false; pattern: string } {
  // The published contact email and demo links are allowed; any other email still blocks the answer.
  const text = normalise(PUBLISHED.reduce((t, x) => t.replaceAll(x, " "), raw));
  for (const p of SECRET_PATTERNS) if (p.test(text)) return { ok: false, pattern: String(p) };
  if (looksLikePhone(text)) return { ok: false, pattern: "phone" };
  // "a n n a @ m k m . p l": with an "@" present, also check the text with all spaces removed.
  if (text.includes("@")) {
    const compact = text.replace(/\s+/g, "");
    for (const p of SECRET_PATTERNS) if (p.test(compact)) return { ok: false, pattern: `${String(p)} (spaced)` };
  }
  return { ok: true };
}
