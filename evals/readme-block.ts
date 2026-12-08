/** The README's test-results block, in Polish, from a report's "Przebieg:" line. Shared by evals/run.ts and scripts/publish-evals.ts. */
export function readmeBlock(runLine: string, failed: string[]): string {
  const run = runLine.replace(/^Przebieg: /, "");
  return [
    "<!-- EVALS:START -->",
    `**Testy:** ${run}. ${failed.length ? `Niezaliczone: ${failed.map((id) => `\`${id}\``).join(", ")}.` : "Wszystkie zaliczone."} Wyniki według kategorii i powody: [\`evals/report.md\`](evals/report.md).`,
    "<!-- EVALS:END -->",
  ].join("\n");
}
