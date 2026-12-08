import { describe, expect, it } from "vitest";
import { InputError, LIMITS, parseChatInput } from "../src/validate.ts";

const err = (raw: unknown) => {
  try {
    parseChatInput(raw);
  } catch (e) {
    return e as InputError;
  }
  throw new Error("expected InputError");
};

describe("parseChatInput", () => {
  it("accepts a plain question and trims it", () => {
    expect(parseChatInput({ question: "  Hi?  " })).toEqual({ question: "Hi?", history: [] });
  });
  it("accepts alternating history", () => {
    const history = [
      { role: "user", content: "a" },
      { role: "assistant", content: "b" },
    ];
    expect(parseChatInput({ question: "c", history }).history).toEqual(history);
  });
  it.each([
    [null, 400],
    [[], 400],
    ["q", 400],
    [{}, 400],
    [{ question: "" }, 400],
    [{ question: "   " }, 400],
    [{ question: 5 }, 400],
    [{ question: "q", extra: 1 }, 400],
    [{ question: "q", history: "x" }, 400],
    [{ question: "q", history: [{ role: "assistant", content: "x" }, { role: "user", content: "y" }] }, 400],
    [{ question: "q", history: [{ role: "user", content: "x" }] }, 400],
    [{ question: "q", history: [{ role: "user", content: 1 }, { role: "assistant", content: "y" }] }, 400],
    [{ question: "q", history: [{ role: "system", content: "x" }, { role: "assistant", content: "y" }] }, 400],
    [{ question: "x".repeat(LIMITS.questionChars + 1) }, 413],
  ])("rejects %j with %i", (raw, status) => {
    expect(err(raw).status).toBe(status);
  });
  it("rejects too many turns", () => {
    const history = Array.from({ length: LIMITS.historyTurns * 2 + 2 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      content: "x",
    }));
    expect(err({ question: "q", history }).status).toBe(413);
  });
  it("rejects a too-long conversation in total", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "x".repeat(1000) }));
    expect(err({ question: "q", history }).status).toBe(413);
  });
  it("rejects an over-long single history message", () => {
    const history = [
      { role: "user", content: "x".repeat(LIMITS.historyMessageChars + 1) },
      { role: "assistant", content: "y" },
    ];
    expect(err({ question: "q", history }).status).toBe(413);
  });
});
