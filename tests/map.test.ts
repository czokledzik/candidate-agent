import { describe, expect, it } from "vitest";
// @ts-ignore -- plain browser ES module, no types
import { topicsIn } from "../public/map.js";

const ids = (a: string) => [...(topicsIn(a) as Set<string>)].sort();

describe("knowledge map matching", () => {
  it("counts a topic named after a negated clause", () => {
    expect(ids("The profile doesn't give a percentage, and that he codes mainly with Claude Code in VS Code.")).toContain("code");
  });
  it("doesn't count a topic right after a negation", () => {
    expect(ids("He has not used n8n for this.")).not.toContain("n8n");
    expect(ids("He doesn't build voice agents with Twilio.")).not.toContain("voice");
  });
  it("a don't-know answer only finds the blind spot", () => {
    expect(ids("I don't have that information – please ask the candidate directly. He works with n8n and Claude Code.")).toEqual(["blindspot"]);
  });
  it("limitations always count for the Limitations topic", () => {
    expect(ids("Main limitations: no AWS or Azure.")).toContain("limits");
  });
  it("tightened patterns ignore loose words", () => {
    expect(ids("He added voice input to his Telegram bot.")).not.toContain("voice");
    expect(ids("The data lives in Airtable.")).not.toContain("backoffice");
  });
});
