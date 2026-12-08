import { describe, expect, it } from "vitest";
import profile from "../profile/profile.md";
// @ts-expect-error plain JS module from the static site
import { CHARTS, pickChart } from "../public/charts.js";

type Chart = { id: string; src: string[]; rows: unknown[][]; kind: string };
const charts = CHARTS as Chart[];

describe("chart bubbles only show numbers from the profile", () => {
  it.each(charts.flatMap((c) => c.src.map((s) => [c.id, s])))("%s: profile contains %s", (_id, s) => {
    expect(profile).toContain(s);
  });
  it.each(charts.filter((c) => c.kind !== "timeline").map((c) => [c.id, c]))("%s: every shown figure appears in a source phrase", (_id, c) => {
    // Polish shows "~1000" where the profile writes "~1,000": compare without thousands commas.
    const srcText = (c as Chart).src.join(" ").replace(/(\d),(\d{3})\b/g, "$1$2");
    for (const row of (c as Chart).rows) {
      const shown = String(row.length === 3 ? row[2] : row[0]);
      for (const n of shown.replace(/(\d),(\d{3})\b/g, "$1$2").match(/\d+(?:[.,]\d+)?/g) ?? []) expect(srcText).toContain(n);
    }
  });
});

describe("pickChart", () => {
  it("offers nothing for a don't-know answer", () => {
    expect(pickChart("Did he work at Google?", "I don't have that information – please ask the candidate directly. He works at Devesol.")).toBeNull();
  });
  it("matches a voice-agent answer", () => {
    expect(pickChart("Tell me about the voice agent", "The agent handles ~600 calls a month via Twilio.")?.id).toBe("voice");
  });
  it("prefers the chart the question asks about", () => {
    expect(pickChart("Walk me through his career so far.", "He built voice agents at Devesol.")?.id).toBe("career");
  });
  it("skips charts already opened", () => {
    const a = "The agent handles ~600 calls a month; it is in production.";
    expect(pickChart("q", a, new Set(["volume"]))?.id).toBe("voice");
  });
});

describe("Polish chart details", () => {
  it("uses Polish number style and offers no chart under refusals or skill questions", () => {
    const volume = charts.find((c) => c.id === "volume") as Chart;
    expect(JSON.stringify(volume.rows)).not.toContain("1,000");
    expect(pickChart("Jakie ma doświadczenie z AWS?", "Nie pracował z AWS; zna API Google.")).toBeNull();
    expect(pickChart("Opowiedz o Devesol", "Odpowiadam tylko na pytania o Patryka jako kandydata.")).toBeNull();
  });
});
