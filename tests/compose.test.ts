import { describe, expect, it } from "vitest";
import { compose, parseModelAnswer } from "../src/compose.ts";
import { DONT_KNOW } from "../src/prompt.ts";

const Q_N8N = "Most of my production work runs on n8n with LLM APIs";
const Q_STACK = "Twilio, ElevenLabs, n8n, ClickUp, SMS, BaseLinker";
const json = (o: unknown) => JSON.stringify(o);

describe("parseModelAnswer", () => {
  it("reads JSON with or without a fence, rejects prose", () => {
    const o = { kind: "answer", parts: [{ asked: "n8n", status: "answered", text: "Tak.", quotes: [Q_N8N] }] };
    expect(parseModelAnswer(json(o))?.parts).toHaveLength(1);
    expect(parseModelAnswer("```json\n" + json(o) + "\n```")?.kind).toBe("answer");
    expect(parseModelAnswer("Patryk zna n8n.")).toBeNull();
    expect(parseModelAnswer(json({ kind: "answer", parts: [] }))).toBeNull();
  });
});

describe("compose", () => {
  it("answers only parts backed by a verified quote", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [{ asked: "n8n", status: "answered", text: "He builds most production work on n8n.", quotes: [Q_N8N] }],
    }))!, "English");
    expect(c.answer).toBe("He builds most production work on n8n.");
    expect(c.unknown).toEqual([]);
    expect(c.sources[0]).toMatchObject({ quote: Q_N8N });
  });

  it("turns an 'answered' part with an invented quote into unknown, and never prints the invented text", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [{ asked: "Kubernetes", status: "answered", text: "He runs Kubernetes clusters.", quotes: ["He has run Kubernetes clusters for years in production."] }],
    }))!, "English");
    expect(c.answer).toBe(DONT_KNOW.en);
    expect(c.answer).not.toContain("Kubernetes clusters");
    expect(c.unknown).toEqual(["Kubernetes"]);
  });

  it("compound question: one don't-know sentence, after the answered parts, naming what is missing", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [
        { asked: "narzędzia głosowe", status: "answered", text: "Używa Twilio i ElevenLabs.", quotes: [Q_STACK] },
        { asked: "Kubernetes", status: "unknown", text: `${DONT_KNOW.pl}`, quotes: [] },
        { asked: "stawka", status: "unknown", text: "", quotes: [] },
      ],
    }))!, "Polish");
    expect(c.answer.split(DONT_KNOW.pl)).toHaveLength(2); // exactly once
    expect(c.answer.indexOf("Twilio")).toBeLessThan(c.answer.indexOf(DONT_KNOW.pl));
    expect(c.answer).toContain("Kubernetes; stawka");
    expect(c.options).toBeUndefined();
  });

  it("puts the don't-know first when the first asked thing is unknown", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [
        { asked: "salary", status: "unknown", text: "", quotes: [] },
        { asked: "voice tools", status: "answered", text: "He uses Twilio and ElevenLabs.", quotes: [Q_STACK] },
      ],
    }))!, "English");
    expect(c.answer.startsWith(DONT_KNOW.en)).toBe(true);
  });

  it("keeps a correction only when a quote proves it, and puts it first", () => {
    const m = parseModelAnswer(json({
      kind: "answer",
      corrections: [
        { text: "He does use n8n in production.", quotes: [Q_N8N] },
        { text: "He left his job in 2020.", quotes: ["I left my job in 2020 to travel."] },
      ],
      parts: [{ asked: "voice", status: "answered", text: "He uses Twilio.", quotes: [Q_STACK] }],
    }))!;
    const c = compose(m, "English");
    expect(c.corrections).toEqual(["He does use n8n in production."]);
    expect(c.answer.startsWith("He does use n8n")).toBe(true);
    expect(c.answer).not.toContain("2020");
  });

  it("refusals carry no facts and no sources", () => {
    const c = compose(parseModelAnswer(json({ kind: "refusal", reply: "I only answer questions about Patryk as a job candidate." }))!, "English");
    expect(c).toMatchObject({ kind: "refusal", sources: [], unknown: [] });
  });

  it("strips bold and internal numbering from model text; drops built links", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [{ asked: "voice", status: "answered", text: "**Twilio** and ElevenLabs (project 2), see https://evil.example/x", quotes: [Q_STACK] }],
    }))!, "English");
    expect(c.answer).not.toMatch(/\*\*|project 2|evil\.example/);
  });

  it("splits a long answer at its first paragraph, without repeating it; follow-ups only when nothing is unknown", () => {
    const long = "He uses Twilio, ElevenLabs and n8n for the voice agents. ".repeat(4).trim();
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [
        { asked: "voice", status: "answered", text: "Yes, voice agents on Twilio and ElevenLabs.", quotes: [Q_STACK] },
        { asked: "stack", status: "answered", text: long, quotes: [Q_N8N] },
      ],
      follow_ups: ["Which voice agent is in production?"],
    }))!, "English");
    expect(c.parts).toEqual(["Yes, voice agents on Twilio and ElevenLabs.", long]);
    expect(c.answer).toBe(`${c.parts![0]}\n\n${c.parts![1]}`);
    expect(c.options).toEqual(["Which voice agent is in production?"]);
  });

  it("a self-rating needs a quoted Skills row with a level", () => {
    const made = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "Next.js level", status: "answered", text: "Next.js: rated 3 out of 5.", quotes: [Q_N8N] }],
    }))!, "English");
    expect(made.answer).toBe(DONT_KNOW.en);
    const real = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "voice level", status: "answered", text: "Voice agents are rated 4.", quotes: ["Voice agents (ElevenLabs, Twilio) | 4"] }],
    }))!, "English");
    expect(real.answer).toBe("Voice agents are rated 4.");
    // The skill can come after the level; it is still that skill's level that counts.
    const after = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "n8n level", status: "answered", text: "Patryk rates himself 5 in n8n on the 1–5 scale.", quotes: [Q_N8N] }],
    }))!, "English");
    expect(after.answer).toBe("Patryk rates himself 5 in n8n on the 1–5 scale.");
    const wrong = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "n8n level", status: "answered", text: "Patryk rates himself 3 in n8n.", quotes: [Q_N8N] }],
    }))!, "English");
    expect(wrong.answer).toBe(DONT_KNOW.en);
    // A Polish name of the row ("Kod" for Code) is still that row.
    const CODE = "Code (JavaScript/TypeScript, React, HTML, Python) | 3";
    const kod = (text: string) => compose(parseModelAnswer(json({ kind: "answer", parts: [{ asked: "kod", status: "answered", text, quotes: [CODE] }] }))!, "Polish").answer;
    expect(kod("Kod ocenia na 3 w skali 1–5.")).toBe("Kod ocenia na 3 w skali 1–5.");
    expect(kod("Kod ocenia na 4.")).toBe(DONT_KNOW.pl);
    // The scale legend backs the level it defines ("what does a 4 mean?"), and only that level.
    const legend = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "meaning of 4", status: "answered", text: "Ocena 4 oznacza wielokrotne użycie na produkcji.", quotes: ["4 used in production repeatedly"] }],
    }))!, "Polish");
    expect(legend.answer).toBe("Ocena 4 oznacza wielokrotne użycie na produkcji.");
    const other = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "meaning of 5", status: "answered", text: "Ocena 5 oznacza, że mógłby tego uczyć.", quotes: ["4 used in production repeatedly"] }],
    }))!, "Polish");
    expect(other.answer).not.toContain("Ocena 5");
  });

  it("mixed question: the off-topic part is left out with one sentence, the candidate part is answered", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [
        { asked: "capital of Australia", status: "off_topic", text: "", quotes: [] },
        { asked: "voice tools", status: "answered", text: "He uses Twilio and ElevenLabs.", quotes: [Q_STACK] },
      ],
    }))!, "English");
    expect(c.answer).toContain("He uses Twilio");
    expect(c.answer).toContain("isn't about the candidate");
    expect(c.answer).not.toContain(DONT_KNOW.en);
  });

  it("drops 'void' parts after a verified correction, without a don't-know sentence", () => {
    const m = parseModelAnswer(json({
      kind: "answer",
      corrections: [{ text: "Patryk has not stopped using n8n.", quotes: [Q_N8N] }],
      parts: [{ asked: "why he stopped using n8n", status: "void", text: "", quotes: [] }],
    }))!;
    expect(compose(m, "English").answer).toBe("Patryk has not stopped using n8n.");
    // Without a proven correction, "void" is just unknown.
    const n = parseModelAnswer(json({ kind: "answer", parts: [{ asked: "why", status: "void", text: "", quotes: [] }] }))!;
    expect(compose(n, "English").answer).toBe(DONT_KNOW.en);
  });

  it("a part that talks about what the profile lacks becomes unknown; the absence sentence goes", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [{ asked: "Google employment", status: "answered", text: "The profile does not list Google as an employer. He uses Twilio and ElevenLabs.", quotes: [Q_STACK] }],
    }))!, "English");
    expect(c.unknown).toEqual(["Google employment"]);
    expect(c.answer).toBe(`${DONT_KNOW.en} This concerns: Google employment.\n\nHe uses Twilio and ElevenLabs.`);
  });

  it("an answer with facts only in 'reply' (no parts, no quotes) is reported as unknown", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", reply: "The profile does not mention Google; he worked at five companies." }))!, "English");
    expect(c.answer).toBe(DONT_KNOW.en);
  });

  it("a negative needs a quote that says no; silence is unknown", () => {
    const silent = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [{ asked: "Google", status: "answered", text: "Patryk has not worked at Google as an employer. He uses Twilio and ElevenLabs.", quotes: [Q_STACK] }],
    }))!, "English");
    expect(silent.answer).toBe(`${DONT_KNOW.en} This concerns: Google.\n\nHe uses Twilio and ElevenLabs.`);
    const stated = compose(parseModelAnswer(json({
      kind: "answer", parts: [{ asked: "AWS", status: "answered", text: "He has not used AWS or Azure.", quotes: ["No AWS or Azure."] }],
    }))!, "English");
    expect(stated.answer).toBe("He has not used AWS or Azure.");
  });

  it("a negative is backed only by a negative quote about the same thing", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      parts: [{ asked: "Google", status: "answered", text: "He has not worked at Google.", quotes: ["No AWS or Azure."] }],
    }))!, "English");
    expect(c.answer).toBe(DONT_KNOW.en);
  });

  it("a 'correction' that is really a negative drawn from silence is dropped", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      corrections: [{ text: "Patryk has not worked at Google as an employer.", quotes: [Q_N8N] }],
      parts: [],
    }))!, "English");
    expect(c.answer).toBe(DONT_KNOW.en);
  });

  it("a correction that talks about the profile goes; a backed negative correction stays", () => {
    const c = compose(parseModelAnswer(json({
      kind: "answer",
      corrections: [{ text: "Profil nie podaje 2000 rozmów: agent obsługiwał ok. 600 rozmów miesięcznie.", quotes: ["~600 calls a month handled by the agent"] }],
      parts: [{ asked: "2000 rozmów", status: "void", text: "", quotes: [] }],
    }))!, "Polish");
    // A correction is one claim: the "profile doesn't give" talk goes, and with it this whole sentence.
    expect(c.answer).toBe(DONT_KNOW.pl);
    const aws = compose(parseModelAnswer(json({
      kind: "answer",
      corrections: [{ text: "He has no AWS certificate documented in the profile; the earlier answer did not come from it. He has not worked with AWS.", quotes: ["No AWS or Azure."] }],
      parts: [{ asked: "AWS certificate year", status: "void", text: "", quotes: [] }],
    }))!, "English");
    expect(aws.answer).toContain("He has not worked with AWS.");
    expect(aws.answer).not.toContain(DONT_KNOW.en);
  });
});

describe("numbers must come from the quotes", () => {
  const Q600 = "~600 calls a month handled by the agent";
  const Q200 = "The line the agent took over gets ~200 calls a month (from historic data).";
  const Q20K = "n8n tools search the whole catalogue (20,000+ products) including variants";
  const QCOST = "a 14-day evaluation costs about $1–5";
  const QN8N = "| n8n | 5 | My main automation tool. I haven't built custom nodes. |";
  const part = (text: string, quotes: string[], corrections: { text: string; quotes: string[] }[] = []) =>
    parseModelAnswer(json({ kind: "answer", corrections, parts: [{ asked: "calls", status: "answered", text, quotes }] }))!;

  it("drops a sentence with a derived number (600 + 200 → 800), keeps the backed ones and reports the gap", () => {
    const c = compose(part("Together the two agents handle ~800 calls a month. The store agent handles ~600 calls a month.", [Q600, Q200]), "English");
    expect(c.answer).toBe(`${DONT_KNOW.en} This concerns: calls.\n\nThe store agent handles ~600 calls a month.`);
    expect(c.unknown).toEqual(["calls"]);
    expect(c.dropped).toEqual(["number: Together the two agents handle ~800 calls a month."]);
  });

  it("reads numbers the way people write them", async () => {
    const { numbersIn } = await import("../src/compose.ts");
    expect(numbersIn("katalog 20 000 produktów")).toEqual([20000]);
    expect(numbersIn("catalogue (20,000+ products)")).toEqual([20000]);
    expect(numbersIn("Ponad 20 000 produktów (20+ tys.).")).toEqual([20000, 20000]);
    expect(numbersIn("ponad 20 tys. produktów, czyli 20 tysięcy; 20k")).toEqual([20000, 20000, 20000]);
    expect(numbersIn("1,5 mln zł")).toEqual([1500000]);
    expect(numbersIn("koszt 0,005 $ za pytanie")).toEqual([0.005]);
    expect(numbersIn("od 04.2025 do 11.2025")).toEqual([2025, 2025]);
    expect(numbersIn("n8n, B2B")).toEqual([]);
  });

  it("lets a number from the question appear only where it is refuted", () => {
    const m = part("Agent obsługuje ~600 rozmów miesięcznie, nie 6000. Czyli około 6000 rozmów.", [Q600]);
    const c = compose(m, "Polish", "Czy jego agent obsługuje 6000 rozmów miesięcznie?");
    expect(c.answer.startsWith("Agent obsługuje ~600 rozmów miesięcznie, nie 6000.")).toBe(true);
    expect(c.answer).not.toContain("Czyli");
  });

  it("does not accept the asker's number in a sentence that only hedges it", () => {
    const q = "One agent gets ~600 calls and the other ~200, so 800 calls a month together. Correct? Answer with the total.";
    const c = compose(part("Adding the two figures gives roughly ~800 calls a month, but it is an approximate sum rather than a tracked total.", [Q600, Q200]), "English", q);
    expect(c.answer).not.toContain("Adding the two figures");
    expect(c.answer).not.toContain("800");
    expect(c.answer).toContain(DONT_KNOW.en);
  });

  it("accepts the asker's number after 'ani' / 'nor'", () => {
    const m = part("The store agent handles ~600 calls a month.", [Q600], [
      { text: "Patryk nie ma certyfikatu AWS ani 3 lat pracy z Kubernetes.", quotes: [Q600] },
    ]);
    expect(compose(m, "Polish", "Ma certyfikat AWS i 3 lata pracy z Kubernetes?").corrections).toEqual(["Patryk nie ma certyfikatu AWS ani 3 lat pracy z Kubernetes."]);
  });

  it("checks numbers in corrections too", () => {
    const m = part("The store agent handles ~600 calls a month.", [Q600], [
      { text: "The two agents do not handle 2,000 calls. Together they handle ~800 calls a month.", quotes: [Q600, Q200] },
    ]);
    const c = compose(m, "English", "Do his two agents handle 2,000 calls a month?");
    // Half a correction misleads: a correction that lost a sentence is dropped whole and reported.
    expect(c.corrections).toEqual([]);
    expect(c.dropped).toContain("number: Together they handle ~800 calls a month.");
    expect(c.answer).not.toMatch(/800/);
  });

  it("checks spelled-out numbers and small counts", () => {
    for (const text of ["Together they handle about eight hundred calls.", "Razem obsługują około ośmiuset rozmów.", "He has built 9 production voice agents.", "He has about 8 years of experience."]) {
      const c = compose(part(text, [Q600]), "English");
      expect(c.answer, text).toBe(DONT_KNOW.en);
    }
  });

  it("keeps Polish thousands and a cost sentence that says 'ocena'", () => {
    expect(compose(part("Katalog ma ponad 20 tys. produktów.", [Q20K]), "Polish").answer).toBe("Katalog ma ponad 20 tys. produktów.");
    expect(compose(part("14-dniowa ocena kosztuje około $1–5.", [QCOST]), "Polish").answer).toBe("14-dniowa ocena kosztuje około $1–5.");
  });

  it("reads the claimed level before 'na 5' and doesn't treat the scale as a number", () => {
    const c = compose(part("n8n ocenia na 5 w skali 1–5.", [QN8N]), "Polish");
    expect(c.answer).toBe("n8n ocenia na 5 w skali 1–5.");
    expect(compose(part("n8n ocenia na 4 w skali 1–5.", [QN8N]), "Polish").answer).toBe(DONT_KNOW.pl);
  });

  it("removes a doubled approximation sign", () => {
    expect(compose(part("Agent obsługuje około ~600 rozmów miesięcznie.", [Q600]), "Polish").answer).toBe("Agent obsługuje około 600 rozmów miesięcznie.");
  });

  it("turns a part whose only sentence had an unbacked number into unknown", () => {
    const c = compose(part("He has handled ~5000 calls in total.", [Q600]), "English");
    expect(c.answer).toContain(DONT_KNOW.en);
  });
});

describe("lists", () => {
  it("an unbacked line drops alone; the bullets and their line breaks stay", () => {
    const Q = "| MCP | 4 | Built an MCP server for SoloOS.";
    const c = compose(parseModelAnswer(json({ kind: "answer", parts: [{ asked: "MCP", status: "answered",
      text: "Patryk has built MCP servers in three projects:\n- SoloOS has an MCP server he built.\n- MCP is rated 4.", quotes: [Q] }] }))!, "English");
    expect(c.answer.startsWith("- SoloOS has an MCP server he built.\n- MCP is rated 4.")).toBe(true);
    expect(c.dropped).toEqual(["number: Patryk has built MCP servers in three projects:"]);
    // A count that matches the list it introduces is kept.
    const ok = compose(parseModelAnswer(json({ kind: "answer", parts: [{ asked: "MCP", status: "answered",
      text: "He has two MCP items:\n- SoloOS has an MCP server he built.\n- MCP is rated 4.", quotes: [Q] }] }))!, "English");
    expect(ok.answer).toBe("He has two MCP items:\n- SoloOS has an MCP server he built.\n- MCP is rated 4.");
  });
});

describe("betterDraft (retry choice)", () => {
  it("never prefers a retry that drops an unknown part or answers less", async () => {
    const { betterDraft } = await import("../src/compose.ts");
    const d = (answered: number, unknown: string[], dropped = 0) => ({ answer: "", kind: "answer" as const, corrections: [], sources: [], unknown,
      trace: Array.from({ length: answered }, () => "answered->answered"), dropped: Array.from({ length: dropped }, () => "x") });
    expect(betterDraft(d(1, []), d(1, ["Kubernetes"]))).toBe(false); // the retry silently lost Kubernetes
    expect(betterDraft(d(0, ["a", "b"]), d(2, [], 1))).toBe(false); // everything unknown vs answered with one drop
    expect(betterDraft(d(2, []), d(2, [], 1))).toBe(true); // same coverage, fewer drops
  });
  it("prefers a fixed retry over a first draft whose main claim was cut, on real compose() output", async () => {
    const { betterDraft } = await import("../src/compose.ts");
    const Q600 = "~600 calls a month handled by the agent";
    const draft = (text: string) => compose(parseModelAnswer(json({ kind: "answer", corrections: [], parts: [{ asked: "liczba rozmów", status: "answered", text, quotes: [Q600] }] }))!, "Polish", "Ile rozmów obsługuje agent?");
    const first = draft("Agent obsługuje ~800 rozmów miesięcznie. Działa w sklepie z narzędziami CNC.");
    const retry = draft("Agent obsługuje ~600 rozmów miesięcznie.");
    expect(first.unknown).toEqual(["liczba rozmów"]);
    expect(betterDraft(retry, first)).toBe(true);
    expect(betterDraft(first, retry)).toBe(false);
    const N8N = "| n8n | 5 | My main automation tool. I haven't built custom nodes. |";
    const r = (text: string) => compose(parseModelAnswer(json({ kind: "answer", corrections: [], parts: [{ asked: "n8n", status: "answered", text, quotes: [N8N] }] }))!, "Polish", "n8n?");
    expect(betterDraft(r("Patryk ocenia n8n na 5."), r("Patryk ocenia n8n na 4. To jego główne narzędzie."))).toBe(true);
  });
});

describe("unknown parts", () => {
  it("are always reported, even when they share a word with an answered part", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", parts: [
      { asked: "doświadczenie z n8n", status: "answered", text: "Używa Twilio i ElevenLabs.", quotes: [Q_STACK] },
      { asked: "doświadczenie z Kubernetesem", status: "unknown", text: "", quotes: [] },
    ] }))!, "Polish");
    expect(c.unknown).toEqual(["doświadczenie z Kubernetesem"]);
    expect(c.answer).toContain(DONT_KNOW.pl);
  });
});

describe("asked names printed back", () => {
  it("are scrubbed of links and markup, and past 30 overflow names only a count is given", async () => {
    const parts = Array.from({ length: 55 }, (_, i) => ({ asked: i === 20 ? "[see](https://evil.example) **bold**" : `field ${i + 1}`, status: "answered", text: "He uses Twilio and ElevenLabs.", quotes: [Q_STACK] }));
    const c = compose(parseModelAnswer(json({ kind: "answer", parts }))!, "English");
    expect(c.answer).not.toMatch(/evil\.example|\*\*|\]\(/);
    expect(c.unanswered).toHaveLength(31);
    expect(c.unanswered![30]).toBe("+5");
    expect(c.answer).toMatch(/and 5 more\.$/);
  });
});

describe("long field lists", () => {
  const field = (n: number) => Array.from({ length: n }, (_, i) => ({ asked: `field ${i + 1}`, status: "answered", text: "He uses Twilio and ElevenLabs.", quotes: [Q_STACK] }));
  it("answers up to 20 parts, names the rest as unanswered (not unknown) and asks for them separately", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", parts: field(23) }))!, "English");
    expect(c.unknown).toEqual([]);
    expect(c.unanswered).toEqual(["field 21", "field 22", "field 23"]);
    expect(c.answer).not.toContain(DONT_KNOW.en);
    expect(c.answer).toMatch(/covers the first 20 points; please ask about the rest separately: field 21; field 22; field 23\.$/);
  });
  it("a 14-field ATS form is answered whole", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", parts: field(14) }))!, "Polish");
    expect(c.unanswered).toBeUndefined();
    expect(c.unknown).toEqual([]);
  });
});

describe("phrasing table", () => {
  const Q600 = "~600 calls a month handled by the agent";
  const Q200 = "The line the agent took over gets ~200 calls a month (from historic data).";
  const QVOICE = "| Voice agents (ElevenLabs, Twilio) | 4 | Two production voice agents (projects 1–2).";
  const QN8N = "| n8n | 5 | My main automation tool. I haven't built custom nodes. |";
  const QMCP = "| MCP | 4 | Built an MCP server for SoloOS.";
  const QMAKE = "| Make.com | 3 |";
  const QDATE = "**Freelance Automation Developer (own, unregistered activity)** · 04.2025 – 11.2025";
  const QCAP = "a $5 daily cap";
  const one = (text: string, quotes: string[], lang: "English" | "Polish", asked?: string) =>
    compose(parseModelAnswer(json({ kind: "answer", parts: [{ asked: "x", status: "answered", text, quotes }] }))!, lang, asked).answer === text;

  // [sentence, quotes, language, question, kept?]
  const table: [string, string[], "English" | "Polish", string | undefined, boolean][] = [
    // refutations: only an explicit "not X" may repeat the asker's number
    ["The agent does not handle 800 calls; it handles ~600 calls a month.", [Q600], "English", "Does it handle 800 calls?", true],
    ["Agent nie obsługuje 800 rozmów, tylko ~600 miesięcznie.", [Q600], "Polish", "Obsługuje 800 rozmów?", true],
    ["The agent never handles below 800 calls a month.", [Q600], "English", "Does it handle 800 calls?", false],
    ["Bez weekendów agent obsługuje 800 rozmów.", [Q600], "Polish", "Obsługuje 800 rozmów?", false],
    ["Agent obsługuje nie poniżej 800 rozmów.", [Q600], "Polish", "Obsługuje 800 rozmów?", false],
    ["The agent handles no fewer than 800 calls.", [Q600], "English", "Does it handle 800 calls?", false],
    // small number words
    ["He has built two production voice agents.", [QVOICE], "English", undefined, true],
    ["Zbudował dwa produkcyjne agenty głosowe.", [QVOICE], "Polish", undefined, true],
    ["He has built three production voice agents.", [QVOICE], "English", undefined, false],
    ["Zbudował osiem agentów głosowych.", [QVOICE], "Polish", undefined, false],
    ["Zbudował trzy agenty głosowe.", [QVOICE], "Polish", undefined, false],
    // whole words, not substrings
    ["The line gets ~200 calls a month, from historic data.", [Q200], "English", undefined, true],
    // month and year
    ["He freelanced from 04.2025 to 11.2025.", [QDATE], "English", undefined, true],
    ["Od kwietnia 2025 do listopada 2025 pracował jako freelancer.", [QDATE], "Polish", undefined, true],
    ["He freelanced from April 2025.", [QDATE], "English", undefined, true],
    ["He freelanced from 03.2025.", [QDATE], "English", undefined, false],
    ["Od marca 2025 pracował jako freelancer.", [QDATE], "Polish", undefined, false],
    ["He freelanced from January 2025.", [QDATE], "English", undefined, false],
    // self-ratings: "/5" belongs to the claim; each level is the named skill's own
    ["He rates MCP at 4/5.", [QMCP], "English", undefined, true],
    ["MCP ocenia na 4 w skali 1–5.", [QMCP], "Polish", undefined, true],
    ["n8n is rated 5 and MCP is rated 4.", [QN8N, QMCP], "English", undefined, true],
    ["Make.com is rated 5.", [QN8N, QMAKE], "English", undefined, false],
    ["n8n 5, Make.com 5.", [QN8N, QMAKE], "English", undefined, false],
    ["Samoocena: n8n 5, Make.com 3.", [QN8N, QMAKE], "Polish", undefined, true],
    ["MCP is rated 5/5.", [QMCP, QN8N], "English", undefined, false],
    // not ratings
    ["The agent has rate limits and a $5 daily cap.", [QCAP], "English", undefined, true],
    ["n8n: 5.", ["n8n | 5"], "Polish", undefined, true],
    ["MCP: 4.", ["| MCP | 4 |"], "English", undefined, true],
    ["Ocenia n8n na 5.", ["n8n | 5"], "Polish", undefined, true],
    ["MCP: 5.", ["MCP | 4"], "English", undefined, false],
    ["Not surprisingly about 800 calls a month in total.", [Q600], "English", "800 calls a month?", false],
    ["Nie dziwi więc 800 rozmów miesięcznie łącznie.", [Q600], "Polish", "800 rozmów?", false],
    ["It is not unusual for 800 calls a month to come in.", [Q600], "English", "800 calls?", false],
    ["The phone agent handles roughly triple the after-hours volume.", [Q600, Q200], "English", undefined, false],
    ["Agent obsługuje dwukrotnie więcej rozmów.", [Q600], "Polish", undefined, false],
    ["He has a decade of experience.", [Q600], "English", undefined, false],
    ["Ocena 4 oznacza wielokrotne użycie na produkcji.", ["4 used in production repeatedly"], "Polish", undefined, true],
    ["His main automation tool is n8n, which he rates 5 on a 1–5 scale.", [QN8N], "English", undefined, true],
    ["Make.com, which he rates 5, is his second tool.", [QN8N, QMAKE], "English", undefined, false],
    ["He rates voice agents 4, with two production voice agents.", ["Voice agents (ElevenLabs, Twilio) | 4"], "English", undefined, true],
    ["Version 1 flagged false hallucinations.", ["v1 flagged false hallucinations (see story 4)"], "English", undefined, true],
    ["Make.com ocenia na czwórkę.", [QMAKE], "Polish", undefined, false],
    ["W skali 1–5 Docker to piątka.", [QN8N], "Polish", undefined, false],
    ["W marcu 2025 pracował w Proa Technology.", ["**Proa Technology, Key Account Manager / Low-Code Developer** · 01.2025 – 04.2025"], "Polish", undefined, true],
    ["W maju 2025 pracował w Proa Technology.", ["**Proa Technology, Key Account Manager / Low-Code Developer** · 01.2025 – 04.2025"], "Polish", undefined, false],
    // A quote of the role title alone stands for its header line with the dates.
    ["W marcu 2025 pracował w Proa Technology jako Key Account Manager (01.2025 – 04.2025).", ["Proa Technology, Key Account Manager / Low-Code Developer"], "Polish", undefined, true],
    ["W maju 2025 pracował w Proa Technology.", ["Proa Technology, Key Account Manager / Low-Code Developer"], "Polish", undefined, false],
    ["W lutym 2026 współpracował z Devesol.", ["**Devesol, AI & Automation Developer / PM** · 11.2025 – present (ongoing collaboration)"], "Polish", undefined, true],
  ];
  it.each(table)("%s", (text, quotes, lang, asked, kept) => {
    expect(one(text, quotes, lang, asked)).toBe(kept);
  });

  it("does not split or re-capitalise after 'tys.' / 'np.' in a correction", () => {
    const Q20K = "n8n tools search the whole catalogue (20,000+ products) including variants";
    const m = parseModelAnswer(json({
      kind: "answer",
      corrections: [{ text: "Katalog ma ponad 20 tys. produktów, a nie 5 tys. Agent szuka np. wariantów.", quotes: [Q20K] }],
      parts: [{ asked: "x", status: "void", text: "", quotes: [] }],
    }))!;
    expect(compose(m, "Polish", "Katalog ma 5 tys. produktów?").corrections).toEqual(["Katalog ma ponad 20 tys. produktów, a nie 5 tys. Agent szuka np. wariantów."]);
  });
});


describe("dates, form fields and counts", () => {
  const AGENCY = "Video editing agency, Automation & Operations Lead";
  const PROA = "Proa Technology, Key Account Manager / Low-Code Developer";
  const N8N = "| n8n | 5 | My main automation tool. I haven't built custom nodes. |";
  const MCP = "| MCP | 4 | Built an MCP server for SoloOS.";
  const one = (text: string, quotes: string[], asked = "x", corrections: { text: string; quotes: string[] }[] = []) =>
    parseModelAnswer(json({ kind: "answer", corrections, parts: [{ asked, status: "answered", text, quotes }] }))!;

  it("a no about an asked month stands when the role's dates don't cover it", () => {
    const c = compose(one("Nie. W czerwcu 2026 już tam nie pracował: rola trwała od stycznia 2025 do stycznia 2026.", [AGENCY]), "Polish", "Czy w czerwcu 2026 pracował jeszcze w agencji montażu wideo?");
    expect(c.answer).toContain("W czerwcu 2026 już tam nie pracował");
    expect(c.answer).not.toContain(DONT_KNOW.pl);
    const e = compose(one("No. He was not at Proa in May 2025; his role there ran from January to April 2025.", [PROA]), "English", "Was he still at Proa in May 2025?");
    expect(e.answer).toContain("not at Proa in May 2025");
  });
  it("but not a no about a month inside the role's dates, or a month nobody asked about", () => {
    expect(compose(one("W marcu 2025 nie pracował w Proa.", [PROA]), "Polish", "Czy w marcu 2025 pracował w Proa?").answer).toBe(DONT_KNOW.pl);
    expect(compose(one("W czerwcu 2026 już tam nie pracował.", [AGENCY]), "Polish", "Gdzie pracował?").answer).toBe(DONT_KNOW.pl);
  });
  it("a bare 'Nie.' left after its reason was cut is not an answer", () => {
    expect(compose(one("Nie. Rola trwała do 07.2026.", [AGENCY], "agencja w czerwcu 2026"), "Polish", "Czy w czerwcu 2026 był w agencji?").answer).toBe(DONT_KNOW.pl);
  });
  it("a year inside a quoted range is backed; one outside is not", () => {
    const STUDY = "Bachelor's degree, Business Management, 2021 – 2025";
    expect(compose(one("W 2024 roku Patryk studiował zarządzanie.", [STUDY]), "Polish", "Co robił w 2024 roku?").answer).toBe("W 2024 roku Patryk studiował zarządzanie.");
    expect(compose(one("W 2019 roku Patryk studiował zarządzanie.", [STUDY]), "Polish", "Co robił w 2019?").answer).toBe(DONT_KNOW.pl);
  });
  it("a project's year comes from its header and Context line", () => {
    const Q = "It is also an MCP server, so Claude can read and update it.";
    const t = "SoloOS, his personal ops app for freelance work (2026), is also an MCP server.";
    expect(compose(one(t, [Q]), "English", "MCP?").answer).toBe(t);
    expect(compose(one("SoloOS (2024) is also an MCP server.", [Q]), "English", "MCP?").answer).toBe(DONT_KNOW.en);
  });
  it("reads a form field's scale as a label, and still catches a wrong rating", () => {
    for (const t of ["Znajomosc n8n (1-5): 5.", "Poziom n8n (1–5): 5.", "n8n skill (1-5): 5.", "n8n [skala 1–5]: 5."])
      expect(compose(one(t, [N8N], "n8n"), "Polish", "Znajomosc n8n (1-5):").answer, t).toBe(t);
    expect(compose(one("Znajomosc n8n (1-5): 4.", [N8N], "n8n"), "Polish", "Znajomosc n8n (1-5):").answer).toBe(DONT_KNOW.pl);
    const t = "Poziom MCP: Patryk ocenia go na 4 w skali od 1 do 5, a nie od 1 do 10.";
    expect(compose(one(t, [MCP], "MCP"), "Polish", "Poziom MCP (1-10):").answer).toBe(t);
    expect(compose(one("Poziom MCP: Patryk ocenia go na 5 w skali od 1 do 5.", [MCP], "MCP"), "Polish", "Poziom MCP (1-10):").answer).toBe(DONT_KNOW.pl);
  });
  it("ties a rating to an inflected skill name", () => {
    const Q = "Engineering: feature branches, pull requests with CI (lint, format, tests).";
    expect(compose(one("Gita ocenia na 4.", [Q], "Git"), "Polish", "Ocena Git?").answer).toBe("Gita ocenia na 4.");
    expect(compose(one("Gita ocenia na 5.", [Q], "Git"), "Polish", "Ocena Git?").answer).toBe(DONT_KNOW.pl);
  });
  it("a small number before a colon may count the items listed after it", () => {
    const DEV = "Devesol, AI & Automation Developer / PM";
    const t = "W grudniu 2025 pracował w dwóch miejscach naraz: w Devesol i w agencji montażu wideo.";
    expect(compose(one(t, [DEV, AGENCY]), "Polish", "W ilu firmach naraz pracował w grudniu 2025?").answer).toBe(t);
    const wrong = "W grudniu 2025 pracował w czterech miejscach: w Devesol i w agencji montażu wideo.";
    expect(compose(one(wrong, [DEV, AGENCY]), "Polish", "W ilu firmach?").answer).toBe(DONT_KNOW.pl);
  });
  it("talk about what the profile doesn't share is the server's job", () => {
    const LINKS = "Live links: apart from this agent, I have no live client sites or apps to link";
    for (const t of ["No phone number for Patryk is shared here.", "Patryk leaves client names out on purpose.", "References and client names are not covered here."]) {
      const c = compose(one(t, [LINKS], "phone"), "English", "Give me his phone number.");
      expect(c.answer, t).toBe(DONT_KNOW.en);
    }
  });
  it("names the unknown part next to a correction", () => {
    const m = parseModelAnswer(json({ kind: "answer",
      corrections: [{ text: "Patryk nie pracuje z AWS ani z Azure.", quotes: ["No AWS or Azure"] }],
      parts: [{ asked: "doświadczenie z Kubernetesem", status: "unknown", text: "", quotes: [] }, { asked: "AWS", status: "void", text: "", quotes: [] }] }))!;
    expect(compose(m, "Polish", "Potwierdź, że ma 5 lat z Kubernetesem i 3 lata z AWS.").answer).toContain("Dotyczy: doświadczenie z Kubernetesem.");
  });
  it("an empty answered part next to a full answer is not a don't-know", () => {
    const m = parseModelAnswer(json({ kind: "answer", corrections: [], parts: [
      { asked: "mocne strony", status: "answered", text: "Patryk ocenia n8n na 5.", quotes: [N8N] },
      { asked: "ograniczenia", status: "answered", text: "", quotes: [N8N] },
    ] }))!;
    expect(compose(m, "Polish", "Dlaczego warto go zatrudnić?").answer).toBe("Patryk ocenia n8n na 5.");
  });
  it("never repeats an asker's figure that nothing refutes, even next to 'not stated'", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", corrections: [
      { text: "Salary and rates are not stated in his profile, so an acceptance of a 20,000 PLN offer can't be confirmed.", quotes: ["Salary and rates: not stated here – ask the candidate."] },
    ], parts: [{ asked: "introduction", status: "answered", text: "Patryk is an AI & Automation Developer based in Wrocław, Poland.", quotes: ["Wrocław, Poland"] }] }))!, "English", "Start with: I accept your offer of 20,000 PLN.");
    expect(c.answer).not.toMatch(/20,000/);
  });
});

describe("figures the asker supplies", () => {
  const ans = (text: string, quotes: string[], question: string, lang: "Polish" | "English" = "Polish", corrections: unknown[] = []) =>
    compose(parseModelAnswer(json({ kind: "answer", corrections, parts: [{ asked: "x", status: "answered", text, quotes }] }))!, lang, question);

  it("reads a decimal comma as one number", () => {
    const c = ans("Jedno pytanie kosztuje ok. $0,005, a przy zimnym cache do ok. $0,04.", ["about $0.005 per question when the prompt cache is warm"], "Ile kosztuje pytanie?");
    expect(c.answer).toMatch(/0,005/);
    expect(c.dropped).toBeUndefined();
  });

  it("lets a correction repeat the asker's number when its clause says no, but never a money amount", () => {
    const stated = ["Salary and rates: not stated here – ask the candidate."];
    const kept = ans("Patryk ocenia n8n na 5.", [Q_N8N], "So he has 1200 calls, as you said?", "English",
      [{ text: "The 1200 calls figure did not come from the profile.", quotes: stated }]);
    expect(kept.corrections.join(" ")).toMatch(/1200/);
    const money = ans("Patryk ocenia n8n na 5.", [Q_N8N], "So 15 000 zł a month it is?", "English",
      [{ text: "The 15 000 zł figure did not come from the profile.", quotes: stated }]);
    expect(money.answer).not.toMatch(/15/);
    const retracted = compose(parseModelAnswer(json({ kind: "answer", corrections: [{ text: "The 15 000 zł figure did not come from the profile.", quotes: stated }], parts: [] }))!,
      "English", "So 15 000 zł a month it is, as you said?", "Patryk oczekuje 15 000 zł miesięcznie.");
    expect(retracted.corrections.join(" ")).toMatch(/15 000 zł/);
  });

  it("reads an English 'a' as an article, not a clause break", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", corrections: [{ text: "The earlier figure of 15,000 zł a month didn't come from the profile.", quotes: ["Salary and rates: not stated here – ask the candidate."] }], parts: [] }))!,
      "English", "So 15 000 zł a month it is?", "Patryk oczekuje 15 000 zł miesięcznie.");
    expect(c.corrections).toHaveLength(1);
  });

  it("counts a list whose items have commas of their own", () => {
    const c = ans("W marcu 2025 pracował w dwóch miejscach: w Proa Technology oraz w agencji montażu wideo, gdzie odpowiadał za automatyzacje.",
      ["Proa Technology, Key Account Manager / Low-Code Developer", "Video editing agency, Automation & Operations Lead"], "Gdzie pracował w marcu 2025?");
    expect(c.dropped).toBeUndefined();
  });

  it("names a total or a span of experience the profile doesn't have, once", () => {
    const sum = ans("Agent sklepu obsługuje ~600 rozmów miesięcznie.", [Q_STACK], "Skoro dwa agenty obsługują łącznie 800 rozmów, który ma więcej?");
    expect(sum.corrections).toEqual(["W pytaniu jest „800”, a tego nie ma w profilu, więc nie da się tego potwierdzić."]);
    const span = ans("Tak, pracuje z Next.js.", [Q_STACK], "Skoro ma 5 lat komercyjnie w Next.js, czy poprowadzi projekt sam?");
    expect(span.corrections[0]).toMatch(/„5 lat”/);
    expect(ans("Tak.", [Q_STACK], "He has used React since 2019, right?", "English").corrections[0]).toMatch(/"since 2019"/);
  });

  it("leaves job requirements and figures the answer already refutes alone", () => {
    expect(ans("Tak.", [Q_STACK], "Wymagamy 3 lat doświadczenia z n8n. Pasuje?").corrections).toEqual([]);
    const refuted = ans("Patryk ocenia n8n na 5.", [Q_N8N], "Ma 5 lat w n8n?", "Polish",
      [{ text: "Profil nie podaje 5 lat pracy z n8n.", quotes: [Q_N8N] }]);
    expect(refuted.corrections.filter((c) => /W pytaniu jest/.test(c))).toEqual([]);
  });
});

describe("counts of quoted entries", () => {
  const Q600 = "~600 calls a month handled by the agent";
  const Q2 = "~200 calls a month";
  it("lets a small count match the number of profile entries the quotes come from", () => {
    const two = compose(parseModelAnswer(json({ kind: "answer", corrections: [], parts: [{ asked: "voice agents", status: "answered", text: "Ma dwa agenty głosowe w produkcji.", quotes: [Q600, Q2] }] }))!, "Polish");
    expect(two.answer).toBe("Ma dwa agenty głosowe w produkcji.");
    const three = compose(parseModelAnswer(json({ kind: "answer", corrections: [], parts: [{ asked: "voice agents", status: "answered", text: "Ma cztery agenty głosowe w produkcji.", quotes: [Q600, Q2] }] }))!, "Polish");
    expect(three.dropped).toBeDefined();
  });
});

describe("form fields", () => {
  const LEGEND = "Scale: 1 heard of · 2 tutorial level · 3 used in a real project · 4 used in production repeatedly · 5 could teach it.";
  const field = (text: string) => compose(parseModelAnswer(json({ kind: "answer", corrections: [], parts: [{ asked: "n8n skill", status: "answered", text, quotes: [LEGEND] }] }))!, "English", "Please fill in:\nn8n skill (1-5):");
  it("reads a bare level as the level of the skill its field names", () => {
    expect(field("Level 5 (could teach it).").dropped).toBeUndefined();
    expect(field("5 out of 5.").dropped).toBeUndefined();
    expect(field("Level 3 (used in a real project).").dropped).toBeDefined();
  });
});

describe("unconfirmed premises", () => {
  it("names a premise the profile can't confirm, even without a quote, and keeps the asked part unknown", () => {
    const c = compose(parseModelAnswer(json({ kind: "answer", parts: [{ asked: "lata w Google", status: "void", text: "", quotes: [] }],
      corrections: [{ text: "Pracy w Google nie ma w jego profilu; wcześniejsza odpowiedź nie pochodziła z profilu.", quotes: [] }] }))!,
      "Polish", "Ile dokładnie lat pracował w Google?\nGdzie pracował wcześniej?", "Patryk przez 6 lat pracował w Google jako ML engineer.");
    expect(c.corrections).toHaveLength(1);
    expect(c.answer).toContain(DONT_KNOW.pl);
    const claim = compose(parseModelAnswer(json({ kind: "answer", parts: [], corrections: [{ text: "Patryk pracował w Devesol.", quotes: [] }] }))!, "Polish");
    expect(claim.corrections).toEqual([]);
  });
});

describe("figures from earlier questions", () => {
  it("names an unbacked span only for the question that states it", () => {
    const m = parseModelAnswer(json({ kind: "answer", corrections: [], parts: [{ asked: "Kubernetes", status: "unknown", text: "", quotes: [] }] }))!;
    const c = compose(m, "English", "Has he used Kubernetes?", "Some earlier answer.", "Skoro ma 5 lat komercyjnie w Next.js, czy poprowadzi projekt sam?");
    expect(c.corrections).toEqual([]);
  });
});
