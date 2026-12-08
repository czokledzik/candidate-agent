/**
 * Fingerprints of everything an eval result depends on: the cases, the profile, the prompt and the composer. The report
 * header records them, so a report can be checked against the files it claims to describe:
 *   npm run evals:verify    (exit 1 when any input changed after the run)
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const INPUTS = ["evals/cases.json", "profile/profile.md", "src/prompt.ts", "src/prompt-pl.ts", "src/compose.ts", "src/facts.ts", "src/guard.ts", "src/pipeline.ts", "src/match.ts"] as const;
const ROOT = join(import.meta.dirname, "..");

export function fingerprints(): Record<string, string> {
  return Object.fromEntries(INPUTS.map((f) => [f, createHash("sha256").update(readFileSync(join(ROOT, f))).digest("hex").slice(0, 10)]));
}

export const fingerprintLine = () =>
  "Inputs: " + Object.entries(fingerprints()).map(([f, h]) => `\`${f}\` ${h}`).join(" · ") + " (check: `npm run evals:verify`)";

if (process.argv[1] === import.meta.filename) {
  const report = readFileSync(join(ROOT, "evals/report.md"), "utf8");
  const stale = Object.entries(fingerprints()).filter(([f, h]) => !report.includes(`\`${f}\` ${h}`));
  if (stale.length) {
    console.error(`evals/report.md is stale: changed since the run: ${stale.map(([f]) => f).join(", ")}. Re-run the evals.`);
    process.exit(1);
  }
  console.log("evals/report.md matches the current cases, profile, prompt and composer.");
}
