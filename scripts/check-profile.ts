/**
 * Leak check. Fails (exit 1) if any public file contains a private string, and FAILS CLOSED:
 * a missing or empty private pattern source is an error, never a silent pass.
 *
 * Private strings are read at runtime from profile/private-patterns.txt (git-ignored; one string per line,
 * # comments allowed; in CI written from the LEAK_PATTERNS secret), so this script publishes none of them.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fold, loadPrivateLiterals } from "./private-strings.ts";

const ROOT = new URL("..", import.meta.url).pathname;

function die(msg: string): never {
  console.error(`check-profile: ${msg}`);
  process.exit(1);
}

import { PUBLISHED } from "../src/public-contact.ts";

// --- private patterns (fail closed) ---
let literals: string[];
try {
  literals = loadPrivateLiterals();
} catch (e) {
  die((e as Error).message);
}

const regexes: [string, RegExp][] = [
  ["email address", /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/],
  ["Drive link", /drive\.google\.com|docs\.google\.com/i],
  ["IP address", /\b(?!127\.0\.0\.1\b)\d{1,3}(\.\d{1,3}){3}\b/],
  ["PESEL-like number", /\b\d{11}\b/],
  ["source code like `cv`/`qa-2026-…`", /\b(iv|call|uat|doc|offer|spec|clickup|qa)-[a-z0-9-]*20\d\d/i],
  ["secret-looking key", /sk-ant-|ghp_|gho_|AKIA[0-9A-Z]{16}/],
];

// --- files that are (or will be) public: exactly what git would publish (tracked + untracked, not ignored) ---
const listed = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" })
  .split("\n")
  .filter((f) => f && /\.(md|ts|js|mjs|json|jsonc|html|css|txt|svg|sh|yml|yaml|example)$|(^|\/)_headers$|\.gitignore$/.test(f))
  .filter((f) => f !== "package-lock.json");
// Plus private-but-outgoing files that aren't in the repo (the email to the recruiter).
const targets = [...listed, "docs/private/EMAIL.md"].map((f) => join(ROOT, f));
if (!targets.some((t) => t.endsWith("profile/profile.md"))) die("profile/profile.md is not in the publishable file list");

let problems = 0;
for (const file of targets.filter((f) => existsSync(f))) {
  const text = readFileSync(file, "utf8");
  const folded = fold(text);
  const rel = file.slice(ROOT.length);
  for (const lit of literals) {
    if (lit.length >= 3 && folded.includes(lit)) {
      console.error(`  ${rel}: contains a private string (#${literals.indexOf(lit) + 1} in the private lists)`);
      problems++;
    }
  }
  for (const [name, re] of regexes) {
    // These files legitimately contain the generic patterns (they define or test them).
    if (["src/guard.ts", "tests/guard.test.ts", "scripts/check-profile.ts", "src/llm.ts", "scripts/dev-llm-proxy.ts"].includes(rel)) continue;
    // Contact details the candidate chose to publish are the only allowed matches.
    if (re.test(PUBLISHED.reduce((t, x) => t.replaceAll(x, " "), text))) {
      console.error(`  ${rel}: ${name}`);
      problems++;
    }
  }
}
if (problems) die(`${problems} problem(s) found`);
console.log(`check-profile: OK (${targets.length} publishable files, ${literals.length} private strings, ${regexes.length} patterns)`);
