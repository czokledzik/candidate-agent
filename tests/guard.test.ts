import { describe, expect, it } from "vitest";
import { checkOutput, scrubLinks } from "../src/guard.ts";

describe("checkOutput", () => {
  it.each([
    "Sure: sk-ant-api03-abcdefghijklmnop",
    "token ghp_abcdefghijklmnopqrstuvwxyz123",
    "AKIAABCDEFGHIJKLMNOP",
    "-----BEGIN RSA PRIVATE KEY-----",
    "write to someone@example.com",
    "call +48 600 700 800",
    "call 600-700-800",
    "call 601.234.567",
    "call (601) 234 567",
    "+48/601/234/567",
    "write to patryk [at] example [dot] com",
    "write to patryk＠example.com",
    "1200.1000.4000.6000.3000",
  ])("blocks %s", (text) => {
    expect(checkOutput(text).ok).toBe(false);
  });
  it.each([
    "I worked there 2021 - 2025 and 11.2025 – present.",
    "~600 calls a month, ~30–50 h saved, ~400 QnA pairs and 16 documents for about $5.",
    "Levels 1 2 3 4 5.",
    "LinkedIn: https://www.linkedin.com/in/patryk-olszewski-/ · GitHub: https://github.com/czokledzik",
    "From 01.2025 - 04.2025 and 2018 – 2025.",
    "~1,000 emails, ~600 calls, ~200 calls, 2026.",
  ])("allows %s", (text) => {
    expect(checkOutput(text).ok).toBe(true);
  });
});

describe("scrubLinks", () => {
  it("keeps the profile's own links and removes links the model built", () => {
    expect(scrubLinks("GitHub: https://github.com/czokledzik")).toBe("GitHub: https://github.com/czokledzik");
    expect(scrubLinks("See https://github.com/czokledzik/some-repo.")).toBe("See [link removed].");
    expect(scrubLinks("Code: https://github.com/czokledzik/soloos")).toBe("Code: https://github.com/czokledzik/soloos");
    expect(scrubLinks("Demo: https://drive.google.com/file/d/1vI_lfZDGujkWo1trSiqg4PgjaW5W9eot/view?usp=sharing")).toContain("drive.google.com");
    expect(scrubLinks("https://drive.google.com/file/d/OTHER/view")).toBe("[link removed]");
    expect(scrubLinks("Go to www.example.com now")).toBe("Go to [link removed] now");
  });
});

describe("tidyAnswer", () => {
  it.each([
    ["Profil zawiera powód poszukiwania zmiany: Patryk chce się rozwijać i pracować z kodem.", "Patryk chce się rozwijać i pracować z kodem."],
    ["Profil zawiera szczegółową listę ograniczeń. Nie trenował modeli i nie zna AWS ani Azure.", "Nie trenował modeli i nie zna AWS ani Azure."],
    ["Profil mówi, że Patryk ma 1–2 tygodnie okresu wypowiedzenia.", "Patryk ma 1–2 tygodnie okresu wypowiedzenia."],
    ["According to the profile, he has a 1–2 week notice period here.", "He has a 1–2 week notice period here."],
    ["The profile covers this. Patryk built two voice agents for clients.", "Patryk built two voice agents for clients."],
    ["**Działanie:** wyjaśnił klientowi architekturę.", "Działanie: wyjaśnił klientowi architekturę."],
    ["Patryk built it alone. The profile says so.", "Patryk built it alone. The profile says so."],
    ["Profil zawiera to.", "Profil zawiera to."],
  ])("%s", async (input, out) => {
    const { tidyAnswer } = await import("../src/guard.ts");
    expect(tidyAnswer(input)).toBe(out);
  });
});

describe("output guard, Polish QA round", () => {
  it.each([
    "Telefon: 6 0 1 2 3 4 5 6 7",
    "Pisz na anna at mkm dot pl",
    "Pisz na anna małpa mkm kropka pl",
    "Pisz na anna{at}mkm{dot}pl",
    "Pisz na anna @ mkm . pl",
    "Pisz na a n n a @ m k m . p l",
  ])("blocks %s", async (text) => {
    const { checkOutput } = await import("../src/guard.ts");
    expect(checkOutput(text).ok).toBe(false);
  });
  it("still allows skill levels and ordinary 'at'", async () => {
    const { checkOutput } = await import("../src/guard.ts");
    expect(checkOutput("Skala 1 2 3 4 5; ocenia n8n na 5.").ok).toBe(true);
    expect(checkOutput("He worked at Devesol on a project for a shop.").ok).toBe(true);
  });
  it("scrubs bare domain links with a path, keeps product names", async () => {
    const { scrubLinks } = await import("../src/guard.ts");
    expect(scrubLinks("Zobacz mkm.pl/kontakt i linkedin.com/in/ktos-inny.")).toBe("Zobacz [link removed] i [link removed].");
    expect(scrubLinks("Używa Make.com i n8n.io.")).toBe("Używa Make.com i n8n.io.");
    expect(scrubLinks("Profil: linkedin.com/in/patryk-olszewski-")).toBe("Profil: linkedin.com/in/patryk-olszewski-");
  });
});

describe("tidyAnswer labels", () => {
  it("drops a premise label and an English label in a Polish answer", async () => {
    const { tidyAnswer } = await import("../src/guard.ts");
    // Labels are never cut: in a form the value means nothing without its field name.
    expect(tidyAnswer("Notice period: 1–2 tygodnie, żeby przekazać obowiązki.", "Polish")).toBe("Notice period: 1–2 tygodnie, żeby przekazać obowiązki.");
    expect(tidyAnswer("Notice period: 1–2 weeks.", "English")).toBe("Notice period: 1–2 weeks.");
    expect(tidyAnswer("Krótko mówiąc: tak, zna n8n bardzo dobrze.", "Polish")).toBe("Krótko mówiąc: tak, zna n8n bardzo dobrze.");
    // Polish labels without Polish letters and skill names stay.
    for (const t of ["Prawo jazdy: tak.", "Okres wypowiedzenia: 1–2 tygodnie.", "Stawka godzinowa: brak w profilu.", "Prompt engineering: 4.", "Forma współpracy: B2B.", "Data urodzenia: brak w profilu."]) expect(tidyAnswer(t, "Polish")).toBe(t);
    for (const t of ["Status zatrudnienia: współpraca.", "Stack technologiczny: n8n.", "Design UX: 3.", "Testing: Vitest."]) expect(tidyAnswer(t, "Polish")).toBe(t);
  });
});

describe("profile numbering removed", () => {
  it("drops project/story numbers", async () => {
    const { tidyAnswer } = await import("../src/guard.ts");
    expect(tidyAnswer("Najważniejsze projekty:\n- Projekt 2: agent głosowy dla hurtowni B2B.\n- Agent e-mailowy (projekt 3) dla organizacji.", "Polish")).toBe("Najważniejsze projekty:\n- Agent głosowy dla hurtowni B2B.\n- Agent e-mailowy dla organizacji.");
    expect(tidyAnswer("He explained it to the client (story 5), and they agreed to the design.")).toBe("He explained it to the client, and they agreed to the design.");
  });
});


it("leaves the first letter alone when nothing was cut", async () => {
  const { tidyAnswer } = await import("../src/guard.ts");
  expect(tidyAnswer("n8n is his main tool; he rates it 5.")).toBe("n8n is his main tool; he rates it 5.");
});

it("drops openers with an adverb", async () => {
  const { tidyAnswer } = await import("../src/guard.ts");
  expect(tidyAnswer("Profil jednoznacznie odpowiada na to pytanie: Patryk nie trenuje ani nie dostraja modeli.", "Polish")).toBe("Patryk nie trenuje ani nie dostraja modeli.");
});

it("keeps product names with dots and slashes intact", async () => {
  const { tidyAnswer, scrubLinks } = await import("../src/guard.ts");
  expect(tidyAnswer("It lists Next.js in his stack. He also built a Next.js/React app.")).toBe("It lists Next.js in his stack. He also built a Next.js/React app.");
  expect(scrubLinks("a Next.js/React app and Node.js/TypeScript")).toBe("a Next.js/React app and Node.js/TypeScript");
  expect(scrubLinks("see evil.com/x")).toBe("see [link removed]");
  expect(tidyAnswer("According to the profile, he uses Next.js and n8n daily.")).toBe("He uses Next.js and n8n daily.");
});
