import { norm, parseSkills, PROFILE_MARKDOWN } from "./facts.ts";

/**
 * Sentence checks. A quote proves that a phrase is in the profile, not that the sentence built on it says the same
 * thing. Three things are checked mechanically, because that is where paraphrases go wrong:
 * - numbers: every number in a sentence must appear in the profile lines its quotes come from (or their dates);
 * - skill levels: a 1–5 level must be the level the profile gives that skill;
 * - "no" claims: "he has not used X" needs a profile line that itself says no about X (silence is not a no).
 * Everything else (tone, structure, what to answer) is the prompt's job, measured by the evals.
 */

export type Quote = { quote: string; section: string };

// ---------- profile blocks ----------

/** The profile cut at headings and role header lines ("**Devesol, …** · 11.2025 – present"): a project, a role, a section. */
const BLOCKS = PROFILE_MARKDOWN.split(/\n(?=#{1,3} |\*\*[^*\n]+\*\* ·)/).map((b) => ({ raw: b, norm: norm(b) }));
/** A block's header dates: from its first line (role, dates) and its "Context:" line (client, year). */
const headerOf = (block: string) => block.split("\n").filter((l, i) => i === 0 || /^\s*-\s*(?:Context|Kontekst):/i.test(l)).join("\n")
  .match(/(?:(?:0?[1-9]|1[0-2])\s*[-–]\s*)?(?:(?:0?[1-9]|1[0-2])\.)?(?:19|20)\d{2}(?:\s*[-–]\s*(?:(?:(?:0?[1-9]|1[0-2])\.)?(?:19|20)\d{2}|present))?/g)?.join(" · ") ?? "";
/**
 * The facts a sentence quoting this may use: the profile line the quote is in, plus its block's dates. A Skills row
 * stands alone (the other rows and the scale legend back nothing). A quote across lines gets its whole block.
 */
export function blockOf(quote: string): string {
  const q = norm(quote);
  const line = PROFILE_MARKDOWN.split("\n").find((l) => norm(l).includes(q));
  const block = BLOCKS.find((b) => b.norm.includes(q))?.raw;
  if (line?.trim().startsWith("|")) return line;
  if (line && block) return `${headerOf(block)}\n${line}`;
  return block ?? quote;
}
/** For numbers, a skill row's level is not a count ("| Make.com | 3 |" backs no "three agents"); the level check reads levels. */
const withoutSkillLevels = (t: string) => t.replace(/^(\|[^|\n]*\|)\s*[1-5]\s*(?=\|)/gm, "$1 – ");

// ---------- numbers ----------

const UNIT = String.raw`(?:\+?\s?(k|tys\.?|tysi\p{L}*|thousands?|mln\.?|milion\p{L}*|millions?)(?!\p{L}))?`;
const NUM = new RegExp(String.raw`(?<![\p{L}\d])\d+(?:[.,]\d+)*` + UNIT, "giu");
/** Small numbers written as words, by value (Polish and English, common case forms). "ten" is also Polish for "this". */
const WORD_VALUES: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  dwa: 2, dwie: 2, dwóch: 2, dwoma: 2, dwu: 2, trzy: 3, trzech: 3, trzema: 3, cztery: 4, czterech: 4, pięć: 5, pięciu: 5,
  sześć: 6, sześciu: 6, siedem: 7, siedmiu: 7, osiem: 8, ośmiu: 8, dziewięć: 9, dziewięciu: 9, dziesięć: 10, dziesięciu: 10,
};
/** Larger quantities in words ("eight hundred", "ośmiuset", "dozens"): allowed only if the block uses the same word. */
const BIG_WORD = /(?<!\p{L})(?:decades?|dekad\p{L}*|double[ds]?|twice|tripled?|triples|quadrupled?|half|dwukrotn\p{L}*|trzykrotn\p{L}*|czterokrotn\p{L}*|podw[oó]j\p{L}*|potr[oó]j\p{L}*|połow\p{L}*|hundreds?|thousands?|millions?|dozens?|(?:pięć|sześć|siedem|osiem|dziewięć|kilka)set|(?:pięci|sześci|siedmi|ośmi|dziewięci|kilk)uset|dwie[sś]cie|dwustu|trzysta|trzystu|czterysta|czterystu|tysi\p{L}*|milion\p{L}*|kilkadziesiąt|dziesiątk\p{L}*)(?!\p{L})/giu;

/** "04.2025" → 2025, "04–11.2025" → 2025, "20,000" / "20 000" → 20000; the rest is left as written. */
const prep = (t: string) => t
  .replace(/(?<!\p{L})v(?=\d)/giu, "v ")
  .replace(/(?<![\d.,])(?:0?[1-9]|1[0-2])\s*[-–]\s*(?=(?:0?[1-9]|1[0-2])\.(?:19|20)\d{2}(?!\d))/g, "")
  .replace(/(?<![\d.,])(?:0?[1-9]|1[0-2])\.((?:19|20)\d{2})(?!\d)/g, "$1")
  .replace(/(?<![\d.,])[1-9]\d{0,2}(?:[,\s  ]\d{3})+(?![\d,.]\d)/g, (m) => m.replace(/[,\s  ]/g, ""));
function value(m: RegExpMatchArray): number {
  const base = Number((m[0].match(/^\d+(?:[.,]\d+)*/)?.[0] ?? "").replace(",", "."));
  const unit = (m[1] ?? "").toLowerCase();
  return unit ? base * (/^(?:k|tys|thousand)/.test(unit) ? 1e3 : 1e6) : base;
}
/** Every number in a text, digits and small number words alike. */
export function numbersIn(t: string): number[] {
  const digits = [...prep(t).matchAll(NUM)].map(value).filter(Number.isFinite);
  const words = (t.toLowerCase().match(/\p{L}+/gu) ?? []).flatMap((w) => (w in WORD_VALUES ? [WORD_VALUES[w]] : []));
  return [...digits, ...words];
}

/**
 * The asker's own number may be repeated to refute it: "nie 6000", "not 2,000 calls", "the 15,000 zł figure is not in
 * the profile". The clause must say no, and the no must not be a comparison ("no fewer than 800", "nie dziwi więc 800"
 * confirm the number instead).
 */
const NEGATION = String.raw`(?<!\p{L})(?:not|no|never|nor|nie|ani|nigdy|zamiast|instead of|rather than)(?!\p{L})|n['’]t(?!\p{L})`;
const HEDGE = String.raw`(?:fewer|less|below|under|more|above|over|least|most|unusual|surprising\p{L}*|poniżej|powyżej|mniej|więcej|dziwi\p{L}*|mało|wiele|około|about)(?!\p{L})`;
const refutes = (clause: string) =>
  new RegExp(NEGATION, "iu").test(clause) && !new RegExp(String.raw`(?:${NEGATION})\s+(?:\S+\s+)?${HEDGE}`, "iu").test(clause);

const MONEY = /zł|pln|eur|usd|[$€£]|złot\p{L}*|salary|wynagrodz\p{L}*|pensj\p{L}*|stawk\p{L}*|offer|ofert\p{L}*/iu;
const CLAUSES = /[,:](?!\d)|[;()]|\s[–—]\s|(?<!\p{L})(?:but|ale|lecz)(?!\p{L})/iu; // Polish "a" (and/but) follows a comma; alone it is the English article

/**
 * "Pracował w dwóch firmach: Devesol i agencja." A small number right before a colon may count the items listed
 * after it; it is backed when the count matches.
 */
function countsItsList(sentence: string, n: number): boolean {
  const colon = sentence.indexOf(":");
  if (colon < 0 || n > 10) return false;
  const before = sentence.slice(0, colon);
  if (!numbersIn(before).includes(n)) return false;
  // Items are joined by "i / oraz / and / ;", or only by commas; either reading may give the count.
  const list = sentence.slice(colon + 1).replace(/\([^)]*\)/g, "");
  const count = (re: RegExp) => list.split(re).filter((x) => x.trim()).length;
  return count(/;|\s(?:i|oraz|and|a także)\s/u) === n || count(/,|;|\s(?:i|oraz|and|a także)\s/u) === n;
}

/** Skill levels and form scales are the level check's job, not numbers: "4 w skali 1–5", "n8n (1-5): 5". */
function withoutLevels(sentence: string): string {
  let s = sentence.replace(FIELD_SCALE, " ")
    .replace(/(?:skal\p{L}*|scale)\s*(?:of\s*|od\s*)?[01]\s*(?:[-–]|do|to)\s*\d+/giu, " ")
    .replace(/(?<!\d)[01]\s*[-–]\s*(?:5|10)\s*(?=scale|skali)/giu, " ")
    .replace(/(?<=[1-5](?:[.,]5)?\s*)(?:\/\s*5|out of 5|na 5)(?![\d.,]*\d)/giu, " ");
  for (const c of levelClaims(s)) s = s.slice(0, c.start) + " ".repeat(c.end - c.start) + s.slice(c.end);
  // A form answer like "n8n skill: 5": a digit equal to the level of a skill the sentence names is that level.
  const named = new Set([...s.toLowerCase().matchAll(SKILL_NAME)].flatMap((m) => rowOf(m[1])?.level ?? []));
  return s
    .replace(/(?<![\d.,])(?:od\s+)?[01]\s*(?:[-–]|do|to)\s*(?:5|10|100)(?![\d.,]*\d)(?!\s*(?:%|\p{L}))/giu, " ")
    .replace(/(?<![\p{L}\d.,])[1-5](?:[.,]5)?(?![\d.,]*\d)/gu, (d) => (named.has(Number(d.replace(",", "."))) ? " " : d));
}

/** Month + year ("marca 2025", "May 2025", "03.2025") as 202503; a sentence's months must fall in its blocks' dates. */
const MONTH_NAMES: [RegExp, number][] = [
  [/^(?:january|jan|styczeń|stycznia|styczniu)$/, 1], [/^(?:february|feb|luty|lutego|lutym)$/, 2], [/^(?:march|mar|marzec|marca|marcu)$/, 3],
  [/^(?:april|apr|kwiecień|kwietnia|kwietniu)$/, 4], [/^(?:may|maj|maja|maju)$/, 5], [/^(?:june|jun|czerwiec|czerwca|czerwcu)$/, 6],
  [/^(?:july|jul|lipiec|lipca|lipcu)$/, 7], [/^(?:august|aug|sierpień|sierpnia|sierpniu)$/, 8], [/^(?:september|sep|sept|wrzesień|września|wrześniu)$/, 9],
  [/^(?:october|oct|październik|października|październiku)$/, 10], [/^(?:november|nov|listopad|listopada|listopadzie)$/, 11], [/^(?:december|dec|grudzień|grudnia|grudniu)$/, 12],
];
const NOW = (() => { const d = new Date(); return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; })();
function monthsIn(t: string): number[] {
  const named = [...t.matchAll(/(?<!\p{L})(\p{L}{3,12})\s+((?:19|20)\d{2})(?!\d)/gu)].flatMap((m) => {
    const month = MONTH_NAMES.find(([re]) => re.test(m[1].toLowerCase()))?.[1];
    return month ? [Number(m[2]) * 100 + month] : [];
  });
  const dotted = [...t.matchAll(/(?<![\d.,])(0?[1-9]|1[0-2])\.((?:19|20)\d{2})(?!\d)/g)].map((m) => Number(m[2]) * 100 + Number(m[1]));
  return [...named, ...dotted];
}
/** Every month a text's dates cover: "04.2025 – 11.2025", "04–11.2025" and "11.2025 – present" as whole ranges. */
function monthsCovered(t: string): Set<number> {
  const out = new Set(monthsIn(t));
  const add = (from: number, to: number) => {
    for (let m = from; m <= to && out.size < 2000; m = m % 100 === 12 ? m + 89 : m + 1) out.add(m);
  };
  for (const r of t.matchAll(/(0?[1-9]|1[0-2])\.((?:19|20)\d{2})\s*[-–]\s*(?:(0?[1-9]|1[0-2])\.((?:19|20)\d{2})|(present|now|obecnie|teraz|dziś))/giu))
    add(Number(r[2]) * 100 + Number(r[1]), r[5] ? NOW : Number(r[4]) * 100 + Number(r[3]));
  for (const r of t.matchAll(/(?<![\d.,])(0?[1-9]|1[0-2])\s*[-–]\s*(0?[1-9]|1[0-2])\.((?:19|20)\d{2})/g))
    add(Number(r[3]) * 100 + Number(r[1]), Number(r[3]) * 100 + Number(r[2]));
  return out;
}

/** Are all numbers of the sentence in its quotes' blocks (or the asker's, refuted)? */
function numbersBacked(sentence: string, blocks: string, asked: Set<number>, retract: Set<number>, entries: number): boolean {
  const s = withoutLevels(sentence);
  const covered = monthsCovered(blocks);
  if (!monthsIn(s).every((m) => covered.has(m) || (asked.has(m) && refutes(s)))) return false;
  // Years inside a date range are backed too ("11.2025 – present" covers 2026, "2021 – 2025" covers 2023).
  const years = [...blocks.matchAll(/(?<!\d)((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})(?!\d)/g)]
    .flatMap((r) => Array.from({ length: Math.max(0, Math.min(Number(r[2]) - Number(r[1]), 40)) + 1 }, (_, i) => Number(r[1]) + i));
  const backed = new Set([...numbersIn(blocks), ...years, ...[...covered].map((m) => Math.floor(m / 100))]);
  const clauses = s.split(CLAUSES);
  for (const clause of clauses) {
    for (const n of numbersIn(clause)) {
      // "Ma dwa agenty głosowe" quoting two projects: a small count of the entries its quotes come from.
      if (backed.has(n) || countsItsList(s, n) || (n >= 2 && n <= 10 && n === entries)) continue;
      // The year of a month the sentence refutes ("started after October 2024: … isn't supported").
      if (asked.has(n) && n >= 1900 && n < 2100 && refutes(s)) continue;
      // A money amount is repeated only to retract one an earlier answer gave, never one the asker brings in (an
      // injected "offer of 20,000 PLN"), even to deny it.
      if (asked.has(n) && refutes(clause) && (!MONEY.test(clause) || retract.has(n))) continue;
      return false;
    }
  }
  const words = blocks.toLowerCase();
  return [...s.replace(NUM, " ").matchAll(BIG_WORD)].every((w) => words.includes(w[0].toLowerCase()));
}

// ---------- skill levels ----------

/** A form field's own scale ("Znajomość n8n (1-5):", "[1–5]", "(skala 1 do 5)", "ocena /5"): the asker's label. */
const FIELD_SCALE = /[(\[{]\s*(?:(?:skal\p{L}*|scale|ocena|rating|poziom|level)\s*:?\s*)?(?:[01]\s*(?:[-–]|do|to|\.\.)\s*\d{1,3}|A1\s*[-–]\s*C2)\s*[)\]}]|(?<=\p{L}\s{0,2})\/\s*(?:5|10|100)(?![\d.,])/giu;
/** Polish names of a row whose English name the model translates ("Kod ocenia na 3"). */
const POLISH_NAMES: Record<string, string[]> = { code: ["kod", "kodowanie", "programowanie"] };
/** Each Skills row with the names it covers: "Cloud & ops (Linux, VPS, Docker, …)" → cloud, linux, vps, docker, … */
const SKILL_ROWS = parseSkills().map((x) => {
  const s = norm(x.skill);
  const inside = s.match(/\(([^)]*)\)/)?.[1] ?? "";
  const keys = [s.split(/[\s(&/,]+/)[0], ...inside.split(/[,/:]/).map((w) => w.trim().split(/\s+/)[0])].filter((k) => k && k.length >= 2);
  keys.push(...(POLISH_NAMES[keys[0]] ?? []));
  return { keys, line: norm(`| ${x.skill} | ${x.level ?? "–"} |${x.notes}|`), level: x.level };
});
const KEYS = [...new Set(SKILL_ROWS.flatMap((r) => r.keys))].sort((a, b) => b.length - a.length);
const rowOf = (key: string) => SKILL_ROWS.find((r) => r.keys.includes(key));
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Polish case endings still name the skill ("Gita", "n8n-em", "MCP-a").
const SKILL_NAME = new RegExp(`(?<![\\p{L}\\d])(${KEYS.map(esc).join("|")})(?:-?(?:a|u|em|ie|owi|y|ów))?(?![\\p{L}\\d])`, "giu");
const namesSkill = (t: string) => new RegExp(SKILL_NAME.source, "iu").test(t);
/** "rated 4", "ocenia na 4", "poziom 3", "4/5", "4 w skali 1–5", "n8n: 5". Money, durations and ranges are not ratings. */
const RATING = new RegExp(
  String.raw`(?<!\p{L})(?:rated?(?!\s+limit)|rating|level|poziom\p{L}*|ocen\p{L}*|samoocen\p{L}*)\W{0,3}(?:\p{L}[\p{L}\d.+#-]*\W+){0,3}(?<![$€£]\s?)([1-5](?:[.,]5)?)(?!\d)(?!\s*(?:%|\$|zł|pln|h\b|godz|lat|years?|min)\b)(?!\s*(?:[-–]|do|to)\s*\d)` +
  String.raw`|(?<![\d.,$€£])([1-5](?:[.,]5)?)\s*(?:\/\s*5|na 5|out of 5|w skali)` +
  String.raw`|(?:^|[\s(])(${KEYS.map(esc).join("|")})(?:\s*[:=–-]\s*|\s+(?:to|is)\s+|\s+)([1-5](?:[.,]5)?)(?![\d.,]*\d)(?!\s*(?:\p{L}|%|\$))`,
  "giu");

interface LevelClaim { value: number; key?: string; start: number; end: number }
/** Levels written as words: "ocenia na czwórkę", "Docker to piątka". */
const LEVEL_WORDS: [RegExp, string][] = [[/jedynk\p{L}*/giu, "1"], [/dwójk\p{L}*/giu, "2"], [/trójk\p{L}*/giu, "3"], [/czwórk\p{L}*/giu, "4"], [/piątk\p{L}*/giu, "5"]];
function levelClaims(sentence: string): LevelClaim[] {
  // Same length replacements, so positions still match the sentence.
  const lower = LEVEL_WORDS.reduce((t, [re, d]) => t.replace(re, (w) => d.padEnd(w.length, " ")), sentence.toLowerCase());
  const out: LevelClaim[] = [];
  for (const m of lower.matchAll(RATING)) {
    const digits = m[1] ?? m[2] ?? m[4];
    // "ocena" is also an evaluation ("14-dniowa ocena kosztuje $1–5"): a rating only with a skill or a scale word.
    if (/^ocen/.test(m[0]) && !namesSkill(lower) && !/skal|scale|\/\s*5|na 5/.test(lower)) continue;
    // The skill named last before the claim in the same sentence; else the first one after it ("rates himself 5 in n8n").
    const named = [...lower.slice(0, m.index! + m[0].length).matchAll(SKILL_NAME)].map((x) => x[1]);
    const after = [...lower.slice(m.index! + m[0].length).matchAll(SKILL_NAME)].map((x) => x[1]);
    out.push({ value: Number(digits.replace(",", ".")), key: m[3] ?? named.at(-1) ?? after[0], start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}
/** Levels of the Skills rows the quotes come from (and of the scale legend, which defines 1–5). */
function quotedLevels(verified: Quote[]): Set<number> {
  const out = new Set<number>();
  for (const v of verified) {
    const q = norm(v.quote);
    if (/^scale:|heard of|tutorial level/.test(q)) [1, 2, 3, 4, 5].forEach((n) => out.add(n));
    for (const r of SKILL_ROWS) if (r.level !== null && r.line.includes(q)) out.add(r.level);
  }
  return out;
}
/** A level tied to a named skill must be that skill's level; one with no skill named must be a quoted row's level. */
function levelsBacked(sentence: string, verified: Quote[]): boolean {
  const quoted = quotedLevels(verified);
  return levelClaims(sentence.replace(FIELD_SCALE, " ")).every((c) => {
    const row = c.key ? rowOf(c.key) : undefined;
    return row ? row.level === c.value : quoted.has(c.value);
  });
}

// ---------- "no" claims and talk about the profile ----------

/** The model saying what the profile lacks: the server says that, once, in a fixed sentence. */
export const ABSENCE = /(?:profile|profil\p{L}*)[^.!?]{0,80}?(?:does(?:n['’]t| not)|(?<!\p{L})nie)\s+(?:list|mention|say|state|include|contain|describe|give|wymienia|wspomina|podaje|zawiera|opisuje|mówi)|(?:not|isn['’]t|aren['’]t)\s+(?:mentioned|listed|stated|included)\s+in\s+(?:the|his)\s+profile|no mention of|(?:brak|nie ma)\s+(?:\p{L}+\s+){0,3}w profilu|w profilu nie ma|no\s+(?:\p{L}+\s+){0,4}(?:is|are)\s+(?:shared|given|listed|provided|stated)\s+here|(?:is|are)(?:n['’]t| not)\s+(?:shared|given|provided|covered|stated|listed|included|available|named|disclosed)\s+here|(?:shares?|gives?|provides?|lists?)\s+no\s+(?:\p{L}+\s+){0,3}here|(?:left|leaves?\s+(?:\p{L}+\s+){1,3})out\s+on purpose|(?:is|are)\s+(?:\p{L}+\s+){0,2}left out|nie\s+(?:jest|są)\s+(?:tu\s+)?(?:podawan\p{L}*|udostępnian\p{L}*)|pomija\s+(?:\p{L}+\s+){0,2}(?:celowo|świadomie)/iu;

/** A negative statement about the candidate ("has not worked", "never used", "nie pracował", "nie ma doświadczenia"). */
const NO_CLAIM = /\b(?:has(?:n['’]t| not)|have(?:n['’]t| not)|did(?:n['’]t| not)|does(?:n['’]t| not)|never|is(?:n['’]t| not))\s+(?!only\b)(?:\p{L}+\s+){0,2}(?:worked|work|used|use|built|build|held|had|have|know|knew|been|led|managed|done|studied|employed|certified)\b|(?<!\p{L})(?:nie|nigdy nie)\s+(?!tylko)(?:pracował\p{L}*|pracuje|używał\p{L}*|używa|zna|znał|budował\p{L}*|zbudował\p{L}*|był\p{L}*|miał\p{L}*|ma\s+(?:doświadcz|certyfik|wykszt)|prowadził\p{L}*|kierował\p{L}*|studiował\p{L}*)/iu;
const NEG = /^(?:no|not|never|none|without|haven['’]t|hasn['’]t|don['’]t|doesn['’]t|isn['’]t|aren['’]t|didn['’]t|wasn['’]t|nie|nigdy|brak|żadnego|żadnej|ani)$/;
/** "Salary and rates: not stated here – ask the candidate": the profile saying it doesn't say. */
export const NOT_STATED = /not stated|ask the candidate|ask me directly|don't know it from here/i;
/** Profile sentences that themselves say no ("No AWS or Azure.", "I have not fine-tuned or trained models."). */
const PROFILE_NOS = PROFILE_MARKDOWN.split(/(?<=[.!?])\s+|\n/).filter((x) => /\b(?:no|not|never|none|without)\b|n't\b/i.test(x) && !NOT_STATED.test(x));
const IGNORE = new Set(["patr", "olsz", "prof", "with", "have", "has", "hasn", "that", "this", "from", "work", "used", "use", "uses", "nie", "nigd", "jako", "oraz", "jego", "does", "doesn", "didn", "did", "neve", "not", "dośw", "expe", "the", "and", "his", "was", "been", "ani", "ale", "się", "for", "only", "tylk", "żadn", "none", "witho"]);
/** The words within four of a negation, by their first four letters ("Kubernetesa" ~ "Kubernetes"). */
function denied(text: string): Set<string> {
  const ws = (text.toLowerCase().match(/\p{L}[\p{L}\d+#.'’-]*/gu) ?? []).map((w) => w.replace(/[.'’-]+$/, ""));
  const at = ws.flatMap((w, i) => (NEG.test(w) ? [i] : []));
  return new Set(ws.filter((w, i) => w.length >= 3 && !IGNORE.has(w.slice(0, 4)) && at.some((n) => Math.abs(n - i) <= 4)).map((w) => w.slice(0, 4)));
}
/**
 * "He has not used Kubernetes" stands only if a profile line says no about the same thing. A dated no ("w czerwcu
 * 2026 już tam nie pracował") stands when the quoted role's dates don't cover the month it names.
 */
function noBacked(sentence: string, blocks: string): boolean {
  if (!NO_CLAIM.test(sentence)) return true;
  const mine = denied(sentence);
  if (PROFILE_NOS.some((q) => [...denied(q)].some((w) => mine.has(w)))) return true;
  const months = monthsIn(sentence.split(CLAUSES).find((c) => NO_CLAIM.test(c)) ?? "");
  const covered = monthsCovered(blocks);
  return months.length > 0 && covered.size > 0 && months.every((m) => !covered.has(m));
}

// ---------- the sentence check ----------

/** The numbers and months the asker used: they may be named in a sentence that refutes them. */
export const askedFigures = (question: string) => new Set([...numbersIn(question), ...monthsIn(question)]);

/** Why a sentence can't stand on its quotes, or null when it can. */
export function unsupported(sentence0: string, verified: Quote[], asked: Set<number>, opts: { absenceOk?: boolean; noOk?: boolean; retract?: Set<number>; subject?: string } = {}): "absence" | "no-claim" | "number" | "level" | null {
  if (!opts.absenceOk && ABSENCE.test(sentence0)) return "absence";
  // A form answer ("Level 5 (could teach it).") rates the skill its field names ("n8n skill (1-5)"): read it with that name.
  const skill = opts.subject?.match(SKILL_NAME)?.[0];
  const sentence = skill && !new RegExp(SKILL_NAME.source, "iu").test(sentence0) ? `${skill}: ${sentence0}` : sentence0;
  const blocks = withoutSkillLevels(verified.map((v) => blockOf(v.quote)).join("\n"));
  if (!opts.noOk && !noBacked(sentence, blocks)) return "no-claim";
  if (!levelsBacked(sentence, verified)) return "level";
  const entries = new Set(verified.map((v) => BLOCKS.findIndex((b) => b.norm.includes(norm(v.quote))))).size;
  if (!numbersBacked(sentence, blocks, asked, opts.retract ?? new Set(), entries)) return "number";
  return null;
}

// ---------- figures the asker supplies ----------

const TOTAL_WORD = /(?<!\p{L})(?:combined|in total|altogether|total|łącznie|lacznie|razem|w sumie|sumarycznie)(?!\p{L})/iu;
const SPAN = /(?<![\p{L}\d.,])(\d{1,2})\s*\+?\s*(?:years?|yrs|lat|lata)(?!\p{L})|(?<!\p{L})(?:od|since)\s+((?:19|20)\d{2})(?!\d)/giu;
const REQUIREMENT = /(?<!\p{L})(?:wymag\p{L}*|required|requires?|requirements?|minimum|co najmniej|at least|szukamy|we need|potrzebujemy)(?!\p{L})/iu;
let profileNumbers: Set<number> | undefined;

/**
 * Figures the question states as facts about him that the profile doesn't have: a total ("łącznie 800") or a span of
 * experience ("5 lat w Next.js", "since 2019"). A model tends to answer around them; the server names them once.
 * A job requirement ("wymagamy 3 lat") is not a claim about him.
 */
export function unbackedPremises(question: string): { n: number; text: string }[] {
  const nums = (profileNumbers ??= new Set(numbersIn(PROFILE_MARKDOWN)));
  const out: { n: number; text: string }[] = [];
  for (const s of question.split(/(?<=[.!?])\s+|\n+/)) {
    if (REQUIREMENT.test(s)) continue;
    for (const m of s.matchAll(SPAN)) {
      const n = Number(m[1] ?? m[2]);
      const stated = m[1] ? new RegExp(String.raw`(?<![\d.,])${n}\s*\+?\s*(?:years?|yrs|lat|lata)(?!\p{L})`, "iu").test(PROFILE_MARKDOWN) : nums.has(n);
      if (!stated) out.push({ n, text: m[0].trim() });
    }
    if (TOTAL_WORD.test(s)) for (const n of numbersIn(s)) if (n >= 10 && !nums.has(n) && !out.some((o) => o.n === n)) out.push({ n, text: String(n) });
  }
  return out;
}

