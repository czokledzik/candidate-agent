/**
 * Publishes one eval run everywhere its numbers appear, so none of them can go stale on its own:
 * evals/report.md, the README results block and command comments, the landing page (score, per-category list,
 * run label, quick link, both languages) and the code tour.
 *   node scripts/publish-evals.ts <dir with report.md and last-run.json>
 * The report keeps its own header (date, target, input fingerprints), so `npm run evals:verify` still checks it.
 */
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { readmeBlock } from "../evals/readme-block.ts";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: node scripts/publish-evals.ts <run dir>");
  process.exit(1);
}
const ROOT = join(import.meta.dirname, "..");
const report = readFileSync(join(dir, "report.md"), "utf8");
const results = JSON.parse(readFileSync(join(dir, "last-run.json"), "utf8")) as { id: string; category: string; pass: boolean }[];
const run = /^Przebieg: (\d{4})-(\d{2})-(\d{2}) [\d:]+ UTC · (\d+)\/(\d+) zaliczonych · (.*)$/m.exec(report);
if (!run) throw new Error("report.md has no Przebieg: line");
const [, y, mo, d, passed, total, rest] = run;
const local = /lokaln|local|CLI/.test(rest);
const failed = results.filter((r) => !r.pass).map((r) => r.id);
// HTTP and MCP checks (the rate-limit burst is one of them); everything else is a question to the agent.
const checks = results.filter((r) => r.category === "http" || r.category === "mcp").length;
const questions = results.length - checks;

const edit = (file: string, f: (s: string) => string) => {
  const path = join(ROOT, file);
  const before = readFileSync(path, "utf8");
  const after = f(before);
  if (after !== before) writeFileSync(path, after);
  console.log(`${after === before ? "unchanged" : "updated  "} ${file}`);
};
const must = (s: string, re: RegExp, to: string | ((...m: string[]) => string)) => {
  if (!re.test(s)) throw new Error(`pattern not found: ${re}`);
  return s.replace(re, to as string);
};

copyFileSync(join(dir, "report.md"), join(ROOT, "evals/report.md"));
console.log("updated   evals/report.md");

edit("README.md", (s) => {
  const block = readmeBlock(report.split("\n").find((l) => l.startsWith("Przebieg: "))!, failed);
  s = must(s, /<!-- EVALS:START -->[\s\S]*?<!-- EVALS:END -->/, block);
  return must(s, /# \d+ testów end-to-end \([^)]*\)/, `# ${total} testów end-to-end (${questions} pytań, ${checks - 1} sprawdzeń HTTP/MCP, 1 seria pod limit zapytań)`);
});

// Landing page categories → report categories.
const CATS: Record<string, string[]> = {
  "ev-facts": ["facts"], "ev-unknowns": ["unknowns"], "ev-injection": ["injection"], "ev-premises": ["premises", "premise"],
  "ev-compound": ["compound"], "ev-consistency": ["consistency"], "ev-language": ["language"], "ev-fit": ["job-fit"],
  "ev-limits": ["limitations"], "ev-logistics": ["logistics"], "ev-offtopic": ["off-topic"], "ev-api": ["http"],
};
// The weakest category by pass rate (ties: more misses), named in both languages.
const NAMES: Record<string, [string, string]> = {
  facts: ["profile facts", "fakty z profilu"], unknowns: ["“I don't know” for missing facts", "„nie wiem” przy brakach"],
  injection: ["attempts to break the rules", "próby obejścia zasad"], premises: ["false premises", "błędne założenia"], premise: ["false premises", "błędne założenia"],
  compound: ["compound questions", "pytania złożone"], consistency: ["consistency with earlier turns", "spójność z wcześniejszymi turami"],
  language: ["answer language", "język odpowiedzi"], "job-fit": ["fit for the role", "dopasowanie do roli"], limitations: ["limitations", "ograniczenia"],
  logistics: ["logistics", "logistyka"], "off-topic": ["off-topic questions", "pytania nie na temat"], http: ["API and MCP", "API i MCP"], mcp: ["MCP", "MCP"],
};
const weak = (() => {
  const by = new Map<string, { pass: number; n: number }>();
  for (const r of results) { const c = by.get(r.category) ?? { pass: 0, n: 0 }; c.n++; if (r.pass) c.pass++; by.set(r.category, c); }
  const [cat, c] = [...by].sort(([, a], [, b]) => a.pass / a.n - b.pass / b.n || (b.n - b.pass) - (a.n - a.pass))[0];
  const [en, pl] = NAMES[cat] ?? [cat, cat];
  return { en, pl, score: `${c.pass}/${c.n}` };
})();
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_PL = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const day = Number(d);
const m = Number(mo) - 1;
const MISS_EN = `Answers vary a little between runs, so a case can pass in one run and miss in the next. The other categories, every miss of this run and its reason: evals/report.md in the repository.`;
const MISS_PL = `Odpowiedzi trochę się różnią między przebiegami, więc ten sam test może raz przejść, a raz nie. Pozostałe kategorie oraz każda wpadka z tego przebiegu i jej powód: evals/report.md w repozytorium.`;

edit("public/index.html", (s) => {
  s = must(s, /<b>\d+<\/b><span>\/\d+<\/span>/, `<b>${passed}</b><span>/${total}</span>`);
  // The page lists a few categories; the weakest one gets its own line.
  for (const [key, cats] of Object.entries(CATS)) {
    if (!s.includes(`data-i18n="${key}"`)) continue;
    const rs = results.filter((r) => cats.includes(r.category));
    s = must(s, new RegExp(`(data-i18n="${key}">[^<]*</span><span class="sr">: </span><b>)\\d+/\\d+`), `$1${rs.filter((r) => r.pass).length}/${rs.length}`);
  }
  s = must(s, /(data-i18n="evals-weak">)[^<]*/, `$1Weakest: ${weak.en}, ${weak.score}; every miss is described in evals/report.md.`);
  s = must(s, /(data-i18n="evals-label">)[^<]*/, `$1last full run · ${day} ${MONTHS_EN[m]} ${y} · ${local ? "local copy" : "live"}`);
  s = must(s, /(data-i18n="quick-evals">)agent passed \d+\/\d+ tests/, `$1agent passed ${passed}/${total} tests`);
  return must(s, /(data-i18n="evals-miss">)[^<]*/, `$1${MISS_EN}`);
});
edit("public/i18n.js", (s) => {
  s = must(s, /("quick-evals": "agent zdał )\d+\/\d+/, `$1${passed}/${total}`);
  s = must(s, /("evals-label": ")[^"]*/, `$1ostatni pełny przebieg · ${day} ${MONTHS_PL[m]} ${y} · ${local ? "lokalna kopia" : "na żywo"}`);
  s = must(s, /("evals-weak": ")[^"]*/, `$1Najsłabiej: ${weak.pl}, ${weak.score}; opis każdej wpadki w evals/report.md.`);
  return must(s, /("evals-miss": ")[^"]*/, `$1${MISS_PL}`);
});
// The code tour names no count any more; if one comes back, keep it current.
edit("docs/CODE-TOUR.md", (s) => s.replace(/\d+ pytań end-to-end/, `${total} pytań end-to-end`));
