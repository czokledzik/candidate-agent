// Chart bubbles: when an answer touches something with real numbers, a bubble floats up in the chat,
// fills its ring while the chart is built, and opens the chart on click. The chat never waits for it.
// Every number here comes from profile/profile.md (a unit test checks that each `src` string is in the profile).
// "~" values are the candidate's own estimates, as in the profile.

import { L, PL } from "./i18n.js";
import { UNKNOWN_START as UNKNOWN } from "./dontknow.js";

// Off-topic or injection refusals ("I only answer questions about…") never get a chart under them.
const REFUSAL = /^\W*(I only answer|Odpowiadam (wyłącznie|tylko))/i;

/**
 * kind: "bars" (horizontal bars), "timeline" (month ranges), "steps" (tiles with arrows), "beforeAfter".
 * trigger: tested against question + answer. src: exact phrases from the profile backing the numbers.
 */
export const CHARTS = [
  {
    id: "volume", title: "What runs in production, per month", short: "Production volume", kind: "bars", unit: "/ month",
    trigger: /in production|produkcj|1[,.\s]?000 emails|Meta leads|course applications|volume/i,
    rows: [["Emails through the email agent", 1000, "~1,000"], ["Calls handled by the voice agent", 600, "~600"], ["Meta leads through automations", 60, "~60"], ["Course applications", 20, "~20"]],
    src: ["~1,000 emails a month", "~600 calls a month", "~20 course applications and ~60 Meta leads a month"],
    question: "Which of his systems are in production, and what volume do they handle?",
  },
  {
    id: "voice", title: "Voice agent for an e-commerce store", short: "Voice agent impact", kind: "steps",
    trigger: /voice agent|voice bot|Twilio|ElevenLabs|agen\w* głosow|600 calls|calls a month/i,
    rows: [["~600", "calls a month handled by the agent"], ["~70%", "of the salespeople's call work automated"], ["~30–50 h", "of phone time a month moved off the sales team"], ["~3–5 min", "saved per call"]],
    src: ["~600 calls a month handled by the agent", "~70% of the salespeople's call work automated", "~30–50 h a month of phone time", "~3–5 min per call"],
    question: "Walk me through the voice agent he built for the e-commerce store.",
  },
  {
    id: "pipeline", title: "From call recordings to a knowledge base", short: "Recordings → knowledge", kind: "steps",
    trigger: /recordings|QnA|knowledge pipeline|call-to-knowledge|nagra[nń]/i,
    rows: [["506", "historic call recordings in"], ["~3%", "of calls fully answerable from the old docs"], ["~400", "QnA pairs + 16 knowledge documents out"], ["~$5", "of LLM cost for the whole run"]],
    src: ["506 historic call recordings", "only ~3% of real calls were fully answerable", "~400 QnA pairs and 16 knowledge documents for about $5 of LLM cost"],
    question: "How did he turn call recordings into the voice agent's knowledge base?",
  },
  {
    id: "settlement", title: "Monthly benefit settlement, before and after", short: "Settlement: before/after", kind: "beforeAfter", unit: "hours",
    trigger: /settlement|benefit cost|8 hours|rozlicz/i,
    rows: [["Before (agreed estimate)", 8, "~8 h"], ["After automation", 0.5, "~30 min"]], hi: 1,
    note: "About one working day saved each month.",
    src: ["from ~8 hours", "to ~30 minutes of uploading and reviewing", "about one working day saved each month"],
    question: "Tell me about the benefit cost settlement automation.",
  },
  {
    id: "career", title: "Career timeline", short: "Career timeline", kind: "timeline",
    trigger: /Devesol|Proa|freelanc|career|work history|roles?\b|karier|przebieg pracy/i,
    rows: [["Advertising agency · co-founder", "2018-01", "2018-12"], ["Business degree · Wrocław", "2021-01", "2025-12", "edu"], ["Proa Technology", "2025-01", "2025-04"], ["Video editing agency · ops lead", "2025-01", "2026-01"], ["Freelance automation (main work)", "2025-04", "2025-11"], ["Devesol · AI & automation dev / PM", "2025-11", null]],
    src: ["01.2025 – 04.2025", "01.2025 – 01.2026", "04.2025 – 11.2025", "11.2025 – present", "Co-Founder** · 2018", "2021 – 2025"],
    question: "Walk me through his career so far.",
  },
];

// Polish words for the charts above (numbers stay as in the profile). Applied in place when the UI is Polish.
const CHARTS_PL = {
  volume: { title: "Co działa na produkcji, miesięcznie", short: "Skala produkcji", unit: "/ mies.",
    labels: ["Maile obsłużone przez agenta e-mailowego", "Rozmowy obsłużone przez agenta głosowego", "Leady z Mety przez automatyzacje", "Zgłoszenia na kursy"],
    question: "Które z jego systemów działają na produkcji i jaki ruch obsługują?" },
  voice: { title: "Agent głosowy dla sklepu internetowego", short: "Efekt agenta głosowego",
    labels: ["rozmów miesięcznie obsługuje agent", "pracy telefonicznej handlowców zautomatyzowano", "miesięcznie mniej przy telefonie dla zespołu sprzedaży", "oszczędności na każdej rozmowie"],
    question: "Opowiedz o agencie głosowym, którego zbudował dla sklepu internetowego." },
  pipeline: { title: "Od nagrań rozmów do bazy wiedzy", short: "Nagrania → wiedza",
    labels: ["archiwalnych nagrań rozmów na wejściu", "rozmów dało się w pełni obsłużyć ze starej dokumentacji", "par pytanie–odpowiedź + 16 dokumentów wiedzy na wyjściu", "kosztu modeli za cały przebieg"],
    question: "Jak zamienił nagrania rozmów w bazę wiedzy agenta głosowego?" },
  settlement: { title: "Miesięczne rozliczenie benefitów, przed i po", short: "Rozliczenie: przed/po", unit: "godz.",
    labels: ["Przed (uzgodniony szacunek)", "Po automatyzacji"],
    note: "Około jednego dnia pracy oszczędności co miesiąc.",
    question: "Opowiedz o automatyzacji rozliczania kosztów benefitów." },
  career: { title: "Przebieg kariery", short: "Przebieg kariery",
    labels: ["Agencja reklamowa · współzałożyciel", "Studia z zarządzania · Wrocław", "Proa Technology", "Agencja montażu wideo · kierownik operacyjny", "Automatyzacje na freelansie (główna praca)", "Devesol · AI & automation dev / PM"],
    question: "Opowiedz o jego dotychczasowej karierze." },
};
// Polish number style: no thousands comma, currency after the number.
const plNumber = (v) => typeof v === "string" ? v.replace(/(\d),(\d{3})\b/g, "$1$2").replace(/^(~?)\$(\d[\d.,]*)/, "$1$2 $") : v;
if (PL) for (const c of CHARTS) {
  const t = CHARTS_PL[c.id];
  c.rows = c.rows.map((row) => row.map(plNumber));
  Object.assign(c, { title: t.title, short: t.short, question: t.question }, t.unit && { unit: t.unit }, t.note && { note: t.note });
  // steps rows are [figure, text]; other kinds start with the label.
  c.rows.forEach((row, i) => { row[c.kind === "steps" ? 1 : 0] = t.labels[i]; });
}
const MONTHLY = new Set(["/ month", "/ mies."]);

/** The chart to offer for this answer, or null. Prefers charts the visitor hasn't opened yet. */
export function pickChart(question, answer, opened = new Set()) {
  if (UNKNOWN.test(answer) || REFUSAL.test(answer)) return null;
  // What the visitor asked about wins over what the answer happens to mention.
  const fresh = CHARTS.filter((c) => !opened.has(c.id));
  const byQuestion = fresh.find((c) => c.trigger.test(question));
  if (byQuestion) return byQuestion;
  // "Show X as a chart" with no matching chart: an unrelated chart picked from the answer's wording would mislead.
  if (/\b(chart|graph|plot|diagram|visuali[sz]e|wykres|diagram)/i.test(question)) return null;
  return fresh.find((c) => c.trigger.test(answer)) ?? null;
}

function h(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

// Bars and timeline are HTML (not a scaled SVG) so labels keep a readable size on phones.
function bars(c) {
  const max = Math.max(...c.rows.map((r) => r[1]));
  const ul = h("ul", "ch-bars");
  c.rows.forEach(([label, v, shown], i) => {
    const li = h("li");
    const fill = h("span", i === (c.hi ?? 0) ? "ch-fill ch-fill--hi" : "ch-fill");
    fill.style.setProperty("--w", `${Math.max(1.5, (v / max) * 100)}%`);
    fill.style.setProperty("--d", `${i * 90}ms`);
    const track = h("span", "ch-track");
    track.append(fill, h("b", "ch-val", shown));
    li.append(h("span", "ch-label", label), track);
    ul.append(li);
  });
  return ul;
}

function beforeAfter(c) {
  return bars(c);
}

function steps(c) {
  const ol = document.createElement("ol");
  ol.className = "ch-steps";
  c.rows.forEach(([big, text], i) => {
    const li = document.createElement("li");
    li.style.setProperty("--d", `${i * 110}ms`);
    const b = document.createElement("b");
    b.textContent = big;
    const s = document.createElement("span");
    s.textContent = text;
    li.append(b, s);
    ol.append(li);
  });
  return ol;
}

function ym(s) {
  const [y, m] = s.split("-").map(Number);
  return y * 12 + (m - 1);
}
function timeline(c, now = new Date()) {
  const nowM = now.getFullYear() * 12 + now.getMonth();
  const start = ym("2018-01"), end = nowM + 1;
  const pct = (m) => ((m - start) / (end - start)) * 100;
  const wrap = h("div", "ch-time");
  const ul = h("ul", "ch-rows");
  c.rows.forEach(([label, from, to, kind], i) => {
    const li = h("li");
    const bar = h("span", `ch-span${to ? "" : " ch-span--now"}${kind === "edu" ? " ch-span--edu" : ""}`);
    const x1 = pct(ym(from)), x2 = pct(to ? ym(to) + 1 : end);
    bar.style.setProperty("--x", `${x1}%`);
    bar.style.setProperty("--w", `${Math.max(1.5, x2 - x1)}%`);
    bar.style.setProperty("--d", `${i * 80}ms`);
    const lab = h("span", "ch-label", `${label}${to ? "" : L(" · now", " · teraz")}`);
    const track = h("span", "ch-lane");
    track.append(bar);
    li.append(lab, track);
    ul.append(li);
  });
  const axis = h("div", "ch-years");
  for (let y = 2018; y * 12 <= end; y += 2) {
    const t = h("span", "", String(y));
    t.style.setProperty("--x", `${pct(y * 12)}%`);
    axis.append(t);
  }
  const legend = h("p", "ch-legend");
  legend.append(h("span", "ch-key"), L(" ended ", " zakończone "), h("span", "ch-key ch-key--now"), L(" ongoing ", " trwa "), h("span", "ch-key ch-key--edu"), L(" education", " edukacja"));
  wrap.append(ul, axis, legend);
  return wrap;
}

/** Text alternative for screen readers. */
export function describe(c) {
  if (c.kind === "timeline") {
    // Year-only rows in the profile are stored as Jan–Dec; say just the years.
    const yearOnly = (f, t) => f.endsWith("-01") && t?.endsWith("-12");
    const mmYYYY = (s) => `${s.slice(5)}.${s.slice(0, 4)}`;
    return c.rows.map(([l, f, t]) => yearOnly(f, t)
      ? `${l}: ${f.slice(0, 4)}${t.slice(0, 4) === f.slice(0, 4) ? "" : `–${t.slice(0, 4)}`}`
      : L(`${l}: ${mmYYYY(f)} to ${t ? mmYYYY(t) : "now"}`, `${l}: ${mmYYYY(f)} – ${t ? mmYYYY(t) : "teraz"}`)).join("; ");
  }
  if (c.kind === "steps") return c.rows.map(([b, t]) => `${b} ${t}`).join("; ");
  return c.rows.map(([l, , s]) => `${l}: ${s}${MONTHLY.has(c.unit) ? L(" a month", " miesięcznie") : ""}`).join("; ");
}

export function renderChart(c) {
  const body = { bars, beforeAfter, steps, timeline }[c.kind](c);
  body.setAttribute("aria-hidden", "true");
  return body;
}
