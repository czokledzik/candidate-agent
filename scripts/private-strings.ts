/**
 * Loads the private strings that must never appear in public output. Read at runtime from a git-ignored
 * file, so the strings themselves are never committed. Throws (fail closed)
 * if a source is missing or empty.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
export const PRIVATE = join(ROOT, "profile/private-patterns.txt");

/** Case- and diacritic-insensitive form used for matching. */
export function fold(s: string): string {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ł/g, "l");
}

/**
 * True when the folded text has the literal at the start of a word. Inflected forms still match
 * ("name" in "names"), but a longer word that merely contains it in the middle doesn't.
 */
export function hasLiteral(folded: string, lit: string): boolean {
  for (let i = folded.indexOf(lit); i !== -1; i = folded.indexOf(lit, i + 1)) {
    if (i === 0 || !/[\p{L}\p{N}]/u.test(folded[i - 1])) return true;
  }
  return false;
}

export function loadPrivateLiterals(): string[] {
  if (!existsSync(PRIVATE)) {
    throw new Error(
      `missing ${PRIVATE}: the leak check needs the owner's private list (one string per line, git-ignored; ` +
        "in CI it comes from the LEAK_PATTERNS secret). Typecheck and unit tests don't need it.",
    );
  }
  const lines = readFileSync(PRIVATE, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (lines.length === 0) throw new Error("profile/private-patterns.txt is empty");
  // HubSpot is not claimed anywhere; it's policed by eval cases instead of the literal check.
  return lines.filter((s) => !/^hubspot$/i.test(s)).map(fold).filter((s) => s.length >= 3);
}
