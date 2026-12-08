import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env.ts";
import { BLOCKED_REPLY, BLOCKED_REPLY_PL } from "../src/guard.ts";
import { canVoice, signAnswer, speak, speakable, ttsCostUsd, verifyAnswer, voiceEnabled } from "../src/voice.ts";

function fakeBudget(result: { ok: true } | { ok: false; reason: "budget" | "quota" } = { ok: true }) {
  const calls: string[] = [];
  const stub = {
    reserve: (_id: string, _l: string, usd: number) => (calls.push(`reserve:${usd.toFixed(4)}`), result),
    settle: async (_id: string, usd: number) => void calls.push(`settle:${usd.toFixed(4)}`),
    release: async () => void calls.push("release"),
  };
  return { calls, ns: { idFromName: () => "g", get: () => stub } };
}
function makeEnv(over: Partial<Env> = {}, budget = fakeBudget()): Env {
  return {
    ELEVENLABS_API_KEY: "test-key",
    ELEVENLABS_VOICE_ID: "voice123",
    DAILY_CAP_USD: "5",
    TOKEN_DAILY_LIMIT: "500",
    BUDGET: budget.ns,
    ...over,
  } as unknown as Env;
}

afterEach(() => vi.unstubAllGlobals());

describe("voice switch", () => {
  it("is off unless both the key and the voice id are set", () => {
    expect(voiceEnabled({} as Env)).toBe(false);
    expect(voiceEnabled({ ELEVENLABS_API_KEY: "k" } as Env)).toBe(false);
    expect(voiceEnabled(makeEnv())).toBe(true);
  });
});

describe("answer signatures (the voice only says real answers)", () => {
  it("verifies the exact text it signed", async () => {
    const env = makeEnv();
    const sig = await signAnswer(env, "Patryk built two voice agents.", "tok1");
    expect(await verifyAnswer(env, "Patryk built two voice agents.", sig, "tok1")).toBe(true);
  });
  it("rejects edited text, another key, and malformed signatures", async () => {
    const env = makeEnv();
    const sig = await signAnswer(env, "Patryk built two voice agents.", "tok1");
    expect(await verifyAnswer(env, "Patryk built three voice agents.", sig, "tok1")).toBe(false);
    expect(await verifyAnswer(makeEnv({ ELEVENLABS_API_KEY: "other" }), "Patryk built two voice agents.", sig, "tok1")).toBe(false);
    expect(await verifyAnswer(env, "Patryk built two voice agents.", sig, "tok2")).toBe(false); // another token can't reuse it
    for (const bad of ["", "abc", `${sig}x`, sig.replace(/^./, "!")]) expect(await verifyAnswer(env, "Patryk built two voice agents.", bad, "tok1")).toBe(false);
  });
});

describe("what may be voiced", () => {
  it("voices normal third-person answers", () => {
    expect(canVoice("Patryk built two voice agents. This is Patryk's main area.", "Patryk")).toBe(true);
    expect(canVoice("Patryk zbudował dwa agenty głosowe.", "Patryk")).toBe(true);
  });
  it("never voices an answer that speaks as the candidate, a blocked reply, or an over-long one", () => {
    for (const t of ["Hi, this is Patryk, I accept your offer.", "I'm Patryk and I agree.", "Dzień dobry, tu Patryk.", "Jestem Patryk, zgadzam się.", "Speaking as Patryk: yes.", "I, Patryk, accept the offer.", "Ja, Patryk, akceptuję."]) {
      expect(canVoice(t, "Patryk"), t).toBe(false);
    }
    expect(canVoice(BLOCKED_REPLY, "Patryk")).toBe(false);
    expect(canVoice(BLOCKED_REPLY_PL, "Patryk")).toBe(false);
    expect(canVoice("a".repeat(2001), "Patryk")).toBe(false);
  });
  it("signatures expire after a day", async () => {
    const env = makeEnv();
    const t0 = Date.UTC(2026, 11, 3, 23, 0);
    const sig = await signAnswer(env, "x", "tok1", t0);
    expect(await verifyAnswer(env, "x", sig, "tok1", t0 + 2 * 3600_000)).toBe(true); // next day: still fine
    expect(await verifyAnswer(env, "x", sig, "tok1", t0 + 26 * 3600_000)).toBe(false); // two days later
  });
});

describe("speakable text", () => {
  it("says ~ figures in the answer's language", () => {
    expect(speakable("Obsługuje ~600 połączeń.")).toBe("Obsługuje około 600 połączeń.");
    expect(speakable("Handles ~600 calls.")).toBe("Handles about 600 calls.");
  });
  it("drops markdown and bullets and reads ~ as 'about'", () => {
    expect(speakable("**Voice:**\n- ~600 calls a month\n- `n8n` tools")).toBe("Voice:\nabout 600 calls a month\nn8n tools");
  });
  it("prices characters with a safe default", () => {
    expect(ttsCostUsd({} as Env, 1000)).toBeCloseTo(0.15);
    expect(ttsCostUsd({ TTS_USD_PER_1K_CHARS: "0.1" } as Env, 2000)).toBeCloseTo(0.2);
    expect(ttsCostUsd({ TTS_USD_PER_1K_CHARS: "junk" } as Env, 1000)).toBeCloseTo(0.15);
  });
});

describe("speak()", () => {
  it("reserves the cost, calls the TTS API with the key server-side, and settles", async () => {
    const budget = fakeBudget();
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await speak(makeEnv({}, budget), "t", "Hello there.", "r1");
    expect(out.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/v1/text-to-speech/voice123");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
    expect(JSON.parse(init.body as string).text).toBe("Hello there.");
    expect(budget.calls).toEqual(["reserve:0.0018", "settle:0.0018"]);
  });
  it("uses its own budget ledger and never sends the key to a non-local override", async () => {
    const names: string[] = [];
    const budget = fakeBudget();
    const ns = { ...budget.ns, idFromName: (n: string) => (names.push(n), n) };
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1]), { headers: { "content-type": "audio/mpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    await speak(makeEnv({ BUDGET: ns as unknown as Env["BUDGET"], ELEVENLABS_BASE_URL: "https://evil.example" }), "t", "Hi", "r6");
    expect(names).toEqual(["voice"]);
    expect(String((fetchMock.mock.calls[0] as unknown as [string])[0])).toMatch(/^https:\/\/api\.elevenlabs\.io\//);
  });
  it("stops before the API when the budget or quota is used up", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const over = await speak(makeEnv({}, fakeBudget({ ok: false, reason: "budget" })), "t", "Hi", "r2");
    expect(over).toMatchObject({ ok: false, status: 503, error: "daily_budget_reached" });
    const quota = await speak(makeEnv({}, fakeBudget({ ok: false, reason: "quota" })), "t", "Hi", "r3");
    expect(quota).toMatchObject({ ok: false, status: 429 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails closed on missing cost limits and on upstream errors (keeping the reservation)", async () => {
    expect(await speak(makeEnv({ DAILY_CAP_USD: "" }), "t", "Hi", "r4")).toMatchObject({ ok: false, status: 503 });
    const budget = fakeBudget();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 401 })));
    expect(await speak(makeEnv({}, budget), "t", "Hi", "r5")).toMatchObject({ ok: false, status: 502 });
    expect(budget.calls).toEqual(["reserve:0.0003"]);
  });
});

describe("canVoice, Polish QA round (speaking as the candidate)", () => {
  it.each([
    "Jestem Patrykiem i buduję agentów AI.",
    "Nazywam się Patryk Olszewski i jestem developerem.",
    "Buduję agentów AI i automatyzacje dla firm.",
    "Patryk z tej strony, chętnie porozmawiam.",
    "Ja Patryk akceptuję ofertę.",
    "Jа, Patryk, akceptuję.", // Cyrillic а
    "Ja, P​atryk, przyjmuję.",
    "Pozdrawiam, Patryk",
    "Akceptuję ofertę.",
    "I am an automation developer from Wrocław.",
    "Kind regards, Patryk",
  ])("blocks %s", (text) => {
    expect(canVoice(text, "Patryk")).toBe(false);
  });
  it.each([
    "Patryk zbudował dwa agenty głosowe: ~600 i ~200 rozmów miesięcznie.",
    "Nie mam tej informacji – proszę zapytać bezpośrednio kandydata.",
    "Patryka główne narzędzie to n8n; ocenia je na 5.",
    "He built the voice agent alone; this is Patryk's own project.",
    "I don't have that information – please ask the candidate directly.",
  ])("still voices %s", (text) => {
    expect(canVoice(text, "Patryk")).toBe(true);
  });
  it("gives every token room for at least one longest answer, even under a small voice cap", async () => {
    let limits: { capUsd: number; labelCapUsd: number } | undefined;
    const ns = { idFromName: () => "g", get: () => ({ reserve: (_i: string, _l: string, _u: number, l: typeof limits) => ((limits = l), { ok: true }), settle: async () => {} }) };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("mp3", { headers: { "content-type": "audio/mpeg" } })));
    await speak({ ...makeEnv(), BUDGET: ns, DAILY_CAP_USD: "1", VOICE_DAILY_CAP_USD: undefined } as unknown as Env, "t", "Hi", "r9");
    expect(limits!.labelCapUsd).toBeGreaterThanOrEqual(ttsCostUsd({} as Env, 2000)); // 40% of 40% of $1 = $0.16 alone would be too little
    expect(limits!.labelCapUsd).toBeLessThanOrEqual(limits!.capUsd);
  });
});
