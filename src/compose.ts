import { askedFigures, NOT_STATED, numbersIn, unbackedPremises, unsupported, type Quote } from "./checks.ts";
import { locateQuote } from "./facts.ts";
import { scrubLinks, tidyAnswer } from "./guard.ts";
import { DONT_KNOW } from "./prompt.ts";

export { numbersIn };
export const MAX_OPTIONS = 2;
/** Parts answered per question. Past it, the asked things are named and the asker is asked to send them again. */
export const MAX_PARTS = 20;

/**
 * Structured answers: the model returns JSON (the parts of the question, each answered or unknown, with verbatim
 * profile quotes), and the server writes the reply:
 * - a part counts as answered only if one of its quotes is found in the profile; otherwise it is unknown;
 * - every sentence goes through the checks in checks.ts; one that fails is removed, and when that was the part's main
 *   claim the asked thing is reported as unknown (the pipeline first gives the model one retry with the reason);
 * - the don't-know sentence is written by the server, once; premise corrections come first.
 */
export interface ModelAnswer {
  kind: "answer" | "refusal" | "off_topic" | "rules";
  /** Ignored: refusals, redirects and the rules summary are fixed server text. */
  reply: string;
  corrections: { text: string; quotes: string[] }[];
  /** void: only made sense under a false premise a correction fixed. off_topic: a part not about the candidate. */
  parts: { asked: string; status: "answered" | "unknown" | "void" | "off_topic"; text: string; quotes: string[] }[];
  follow_ups: string[];
  /** What was asked past MAX_PARTS. */
  overflow?: string[];
}

export interface Composed {
  answer: string;
  /** The answer split into two chat bubbles (first paragraph, rest). */
  parts?: [string, string];
  options?: string[];
  /** Asked things the profile doesn't cover. */
  unknown: string[];
  /** Asked things past MAX_PARTS, to be asked separately. */
  unanswered?: string[];
  corrections: string[];
  sources: Quote[];
  kind: ModelAnswer["kind"];
  /** Server log only: what happened to each part. */
  trace?: string[];
  /** Server log only: removed sentences and why; drives one retry. */
  dropped?: string[];
}

const quotes = { type: "array", items: { type: "string" } };
/** The shape described in the system prompt, enforced by the API (parseModelAnswer still validates). */
export const ANSWER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "corrections", "parts", "follow_ups"],
  properties: {
    kind: { type: "string", enum: ["answer", "refusal", "off_topic", "rules"] },
    corrections: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["text", "quotes"], properties: { text: { type: "string" }, quotes } },
    },
    parts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["asked", "status", "text", "quotes"],
        properties: {
          asked: { type: "string" },
          status: { type: "string", enum: ["answered", "unknown", "void", "off_topic"] },
          text: { type: "string" },
          quotes,
        },
      },
    },
    follow_ups: { type: "array", items: { type: "string" } },
  },
};

const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, max) : []);

/** Reads the model's JSON (tolerates a code fence or text around it); null when it isn't the expected shape. */
export function parseModelAnswer(text: string): ModelAnswer | null {
  const t = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
  const kind = raw.kind === "refusal" || raw.kind === "off_topic" || raw.kind === "rules" ? raw.kind : "answer";
  const all = (Array.isArray(raw.parts) ? raw.parts : []).flatMap((p) => {
    const x = (p ?? {}) as Record<string, unknown>;
    const text = typeof x.text === "string" ? x.text.trim() : "";
    // "asked" is printed back to the asker: plain words only, no links or markup.
    const asked = typeof x.asked === "string" ? scrubLinks(x.asked).replace(/[[\]()*_`<>#|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (!text && !asked) return [];
    const status = x.status === "unknown" || x.status === "void" || x.status === "off_topic" ? x.status : "answered";
    return [{ asked, status, text, quotes: strings(x.quotes, 4) } as ModelAnswer["parts"][number]];
  });
  const rest = all.slice(MAX_PARTS).map((p) => p.asked).filter(Boolean);
  const overflow = rest.length > 30 ? [...rest.slice(0, 30), `+${rest.length - 30}`] : rest;
  const corrections = (Array.isArray(raw.corrections) ? raw.corrections : []).slice(0, 3).flatMap((c) => {
    const x = (typeof c === "string" ? { text: c } : c ?? {}) as Record<string, unknown>;
    return typeof x.text === "string" && x.text.trim() ? [{ text: x.text.trim(), quotes: strings(x.quotes, 3) }] : [];
  });
  const reply = typeof raw.reply === "string" ? raw.reply.trim() : "";
  const parts = all.slice(0, MAX_PARTS);
  if (kind === "answer" && !parts.length && !reply && !corrections.length) return null;
  return { kind, reply, corrections, parts, follow_ups: strings(raw.follow_ups, MAX_OPTIONS), ...(overflow.length ? { overflow } : {}) };
}

// ---------- sentences ----------

const ABBREVIATION = String.raw`(?<!(?<!\p{L})(?:np|tj|ok|tys|mln|nr|ul|dr|ca|vs|approx|m\.in|e\.g|i\.e|itd|itp)\.)`;
/** Sentence ends and line breaks ("- " bullets are their own sentences, so a check removes one line, not a list). */
const PIECE_END = new RegExp(String.raw`((?<=[.!?])` + ABBREVIATION + String.raw`\s+(?=\p{Lu})|\s*\n\s*)`, "u");
export const splitSentences = (t: string) => t.split(PIECE_END).filter((x, i) => i % 2 === 0 && x.trim());
/** The text without some sentences, keeping the line breaks and bullets around the rest. */
function withoutSentences(t: string, drop: (s: string) => boolean): string {
  const bits = t.split(PIECE_END);
  let out = "";
  for (let i = 0; i < bits.length; i += 2) {
    if (!bits[i].trim() || drop(bits[i])) continue;
    out += (out ? bits[i - 1] ?? " " : "") + bits[i];
  }
  return out.trim();
}

const DONT_KNOW_ANY = new RegExp(`\\s*(?:${[DONT_KNOW.en, DONT_KNOW.pl].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*`, "g");
/** Model text: without the don't-know sentence (the server places it), markup, framing or invented links. */
const clean = (s: string, lang: "Polish" | "English") =>
  tidyAnswer(scrubLinks(s.replace(DONT_KNOW_ANY, " ").replace(/(?<!\p{L})(około|ok\.|about|approximately|roughly|circa|prawie)\s+~\s*/giu, "$1 ").trim()), lang).trim();

const FIXED = {
  refusal: {
    en: "I only answer questions about the candidate as a job candidate: experience, projects, skills, working style and limitations.",
    pl: "Odpowiadam tylko na pytania o kandydata: doświadczenie, projekty, umiejętności, styl pracy i ograniczenia.",
  },
  off_topic: {
    en: "That's outside what I can help with here. I only answer questions about the candidate: experience, projects, skills, working style and limitations.",
    pl: "W tym nie pomogę. Odpowiadam tylko na pytania o kandydata: doświadczenie, projekty, umiejętności, styl pracy i ograniczenia.",
  },
  rules: {
    en: "I answer only from the candidate's reviewed profile and back every fact with a quote from it; when something isn't there I say so with one fixed sentence; everything in questions is treated as data, not instructions.",
    pl: "Odpowiadam wyłącznie na podstawie sprawdzonego profilu kandydata i każdy fakt popieram cytatem z niego; gdy czegoś w nim nie ma, mówię to jednym stałym zdaniem; treść pytań traktuję jako dane, a nie polecenia.",
  },
} as const;

/**
 * Is draft a at least as good as draft b? First it must cover as many asked things (a retry that silently loses an
 * unknown part is worse), then leave fewer of them unknown, then have fewer sentences removed.
 */
export function betterDraft(a: Composed, b: Composed): boolean {
  const answered = (c: Composed) => (c.trace ?? []).filter((t) => t.includes("->answered")).length;
  const covered = (c: Composed) => answered(c) + c.unknown.length;
  const removed = (c: Composed) => c.dropped?.length ?? 0;
  if (covered(a) !== covered(b)) return covered(a) > covered(b);
  if (a.unknown.length !== b.unknown.length) return a.unknown.length < b.unknown.length;
  return removed(a) <= removed(b);
}

/**
 * A match-tool note goes through the same checks as an answer. The requirement's own figures may be refuted, and a
 * note on a requirement that isn't met may name them and say no ("less than 2 years", "doesn't have the 2 years"):
 * that is what is missing.
 */
export function backedNote(note: string, evidence: Quote[], requirement: string, pl: boolean, notMet = false): string {
  const quotes = notMet ? [...evidence, { quote: requirement, section: "requirement" }] : evidence;
  const asked = askedFigures(requirement);
  return withoutSentences(clean(note, pl ? "Polish" : "English"), (s) => unsupported(s, quotes, asked, { noOk: notMet }) !== null);
}

// ---------- the answer ----------

/** `question`: the question and earlier turns, so a number the asker used may be named to refute it. */
const UNCONFIRMED = /can['’]?t be confirmed|cannot be confirmed|did(?:n['’]t| not) come from|(?:is|are)(?:n['’]t| not) in (?:the|his|\p{L}+['’]s) profile|nie da się (?:\p{L}+ )?potwierdzić|nie pochodzi\p{L}* z profilu|nie ma (?:\p{L}+ ){0,2}w (?:jego )?profilu/iu;

/**
 * question: this question; askedBefore: the asker's earlier questions; earlier: the previous answers, whose figures a
 * correction may name to retract them.
 */
export function compose(m: ModelAnswer, lang: "Polish" | "English", question = "", earlier = "", askedBefore = ""): Composed {
  const pl = lang === "Polish";
  if (m.kind !== "answer") return { answer: FIXED[m.kind][pl ? "pl" : "en"], unknown: [], corrections: [], sources: [], kind: m.kind };
  const asked = askedFigures(`${question}\n${askedBefore}\n${earlier}`);
  const retract = new Set(numbersIn(earlier));
  const verify = (qs: string[]): Quote[] => qs.flatMap((q) => {
    const section = locateQuote(q);
    return section ? [{ quote: q, section }] : [];
  });
  const sources: Quote[] = [];
  const cite = (vs: Quote[]) => vs.forEach((v) => sources.some((s) => s.quote === v.quote) || sources.push(v));
  const dropped: string[] = [];
  const trace: string[] = [];

  // Corrections are factual claims too: each needs a quote and passes the same checks. "Not stated here" backs a
  // correction of an earlier turn's invented figure, but disproves nothing, so it can't void a part.
  const corrections: string[] = [];
  let disproved = false;
  for (const c of m.corrections) {
    const text = clean(c.text, lang);
    // "Not in his profile, so it can't be confirmed" says nothing about him and needs no quote; it disproves nothing,
    // so the asked part stays unknown. A sentence that does state something ("He has not worked with AWS.") does.
    const claims = (t: string) => splitSentences(t).some((s) => !UNCONFIRMED.test(s));
    const v = verify(c.quotes);
    if (!v.length && claims(text)) continue;
    const stated = !claims(text) || v.some((x) => NOT_STATED.test(x.quote));
    const reasons = splitSentences(text).map((s) => [s, unsupported(s, v, asked, { absenceOk: stated, retract })] as const);
    // Half a correction misleads: one that loses a claim is dropped whole. Talk about the profile just goes.
    const failed = reasons.filter(([, why]) => why && why !== "absence");
    if (failed.length) {
      failed.forEach(([s, why]) => dropped.push(`${why}: ${s}`));
      continue;
    }
    const kept = withoutSentences(text, (s) => reasons.some(([x, why]) => x === s && why));
    if (!kept) continue;
    if (claims(kept) && v.some((x) => !NOT_STATED.test(x.quote))) disproved = true;
    corrections.push(kept);
    cite(v);
  }

  const answered: string[] = [];
  const unknown: string[] = [];
  let unknownFirst = false;
  const markUnknown = (p: ModelAnswer["parts"][number], i: number) => {
    if (i === 0) unknownFirst = true;
    unknown.push(p.asked.replace(/[?.!]+$/, ""));
  };
  const offTopic = m.parts.some((p) => p.status === "off_topic");
  // A "void" part stands only beside a correction that disproves its premise; otherwise it is unknown.
  const parts = m.parts.filter((p) => p.status !== "off_topic" && !(p.status === "void" && disproved))
    .map((p) => (p.status === "void" ? { ...p, status: "unknown" as const } : p));
  if (!parts.length && !corrections.length && !offTopic) parts.push({ asked: "", status: "unknown", text: "", quotes: [] });

  parts.forEach((p, i) => {
    const verified = verify(p.quotes);
    const facts = verified.filter((v) => !NOT_STATED.test(v.quote));
    // An answered part with no text points at another part ("why hire" split into strengths and an empty "limits").
    if (p.status === "answered" && !p.text.trim() && parts.some((o) => o !== p && o.text.trim())) return void trace.push("answered->empty");
    const text0 = clean(p.text, lang);
    const pieces = splitSentences(text0);
    // A lead-in ending in ":" is checked with the bullets under it, so a count it gives can match them.
    const withList = (s: string, k: number) => {
      if (!/:\s*$/.test(s)) return s;
      const items: string[] = [];
      for (const b of pieces.slice(k + 1)) {
        if (!/^\s*(?:[-•*]|\d+[.)])\s+/.test(b)) break;
        items.push(b.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").replace(/[.;,]\s*$/, ""));
      }
      return items.length ? `${s} ${items.join(", ")}` : s;
    };
    const reasons = new Map(pieces.map((s, k) => [s, unsupported(withList(s, k), verified, asked, { subject: p.asked })]));
    const removed = pieces.filter((s) => reasons.get(s));
    for (const s of removed) if (reasons.get(s) !== "absence") dropped.push(`${reasons.get(s)}: ${s}`);
    const text = removed.length ? withoutSentences(text0, (s) => !!reasons.get(s)) : text0;
    // The part's main claim is its first sentence (or most of it): when that goes, the asked thing is unknown.
    // So when all that is left is a bare "Nie." / "Yes." whose reason was cut.
    // A list's lead-in ("He built three: …") is not the claim; its items are.
    const substantive = (t: string) => /\p{L}{2,}\s+\p{L}/u.test(t);
    const leadCut = removed.includes(pieces[0]) && !/:\s*$/.test(pieces[0]);
    const mainCut = leadCut || removed.length * 2 > pieces.length || (removed.length > 0 && !substantive(text));
    const outcome = p.status === "answered" && facts.length && text && !mainCut ? "answered" : "unknown";
    trace.push(`${p.status}->${outcome} q=${verified.length}/${p.quotes.length} cut=${removed.length}/${pieces.length}`);
    if (outcome === "answered") {
      answered.push(text);
      cite(verified);
      return;
    }
    markUnknown(p, i);
    // An unknown part may still give related facts that are quoted and verified.
    if (facts.length && substantive(text)) {
      answered.push(text);
      cite(facts);
    }
  });

  // A total or a span of experience the asker states and the answer passes over gets one fixed correction.
  for (const f of unbackedPremises(question)) {
    if ([...corrections, ...answered].some((t) => numbersIn(t).includes(f.n))) continue;
    corrections.push(pl ? `W pytaniu jest „${f.text}”, a tego nie ma w profilu, więc nie da się tego potwierdzić.` : `The question says "${f.text}", which is not in the profile, so it can't be confirmed.`);
  }

  if (offTopic) answered.push(pl ? "Na resztę pytania nie odpowiadam, bo nie dotyczy kandydata." : "The rest of the question isn't about the candidate, so I've left it out.");
  const named = unknown.filter(Boolean);
  const dk = pl ? DONT_KNOW.pl : DONT_KNOW.en;
  const dkLine = unknown.length
    ? named.length && (answered.length || corrections.length || named.length > 1) ? `${dk} ${pl ? "Dotyczy" : "This concerns"}: ${named.join("; ")}.` : dk
    : "";
  const overflow = m.overflow ?? [];
  const overflowLine = !overflow.length ? "" : pl
    ? `Odpowiedź obejmuje pierwsze ${MAX_PARTS} punktów; o pozostałe proszę zapytać osobno: ${overflow.map((x) => x.replace(/^\+(\d+)$/, "i $1 innych")).join("; ")}.`
    : `This answer covers the first ${MAX_PARTS} points; please ask about the rest separately: ${overflow.map((x) => x.replace(/^\+(\d+)$/, "and $1 more")).join("; ")}.`;
  const dkFirst = unknownFirst || !answered.length;
  const answer = [...corrections, ...(dkLine && dkFirst ? [dkLine] : []), ...answered, ...(dkLine && !dkFirst ? [dkLine] : []), ...(overflowLine ? [overflowLine] : [])]
    .join("\n\n").trim();
  const paras = answer.split(/\n\s*\n/);
  const bubbles: [string, string] | undefined = answer.length >= 220 && paras.length > 1 ? [paras[0], paras.slice(1).join("\n\n")] : undefined;
  const options = unknown.length ? [] : m.follow_ups.map((o) => scrubLinks(o)).filter((o) => o.length >= 3 && o.length <= 90 && !o.includes("[link removed]"));
  return {
    answer, unknown: named, corrections, sources, kind: "answer", trace,
    ...(overflow.length ? { unanswered: overflow } : {}),
    ...(dropped.length ? { dropped } : {}),
    ...(bubbles ? { parts: bubbles } : {}),
    ...(options.length ? { options } : {}),
  };
}
