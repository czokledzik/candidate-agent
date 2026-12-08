import { describe, expect, it } from "vitest";
import profile from "../profile/profile.md";
import { locateQuote, norm, parseLimitations, parseLogistics, parseProjects, parseSkills, smallerItems } from "../src/facts.ts";
import { parseRequirements, verify } from "../src/match.ts";

describe("structured profile views", () => {
  const projects = parseProjects();
  it("finds every numbered project, with a title and a stack", () => {
    const headings = [...profile.matchAll(/^### (\d+)\./gm)].map((m) => `project-${m[1]}`);
    expect(projects.map((p) => p.id)).toEqual(headings);
    for (const p of projects) {
      expect(p.title.length).toBeGreaterThan(5);
      expect(p.fields.Context ?? p.fields["What I built"] ?? p.fields["What was built"]).toBeTruthy();
      if (p.fields.Stack) expect(p.stack.length).toBeGreaterThan(0);
    }
  });
  it("every excerpt is verbatim profile text", () => {
    for (const p of projects) for (const v of Object.values(p.fields)) for (const part of v.split(/(?<=\.) /).filter((x) => x.length > 20)) expect(norm(profile)).toContain(norm(part));
  });
  it("every status has evidence that is in the profile", () => {
    for (const p of projects) if (p.status_evidence) expect(profile).toContain(p.status_evidence);
  });
  it("public repos are only the ones the profile names", () => {
    for (const p of projects) if (p.public_repo) expect(profile).toContain(`public repo \`${p.public_repo.split("/").pop()}\``);
  });
  it("skills match the table, limitations and logistics are parsed", () => {
    const rows = [...profile.matchAll(/^\| (.+?) \| ([\d.]+|–) \|/gm)].filter((m) => m[1] !== "Skill");
    expect(parseSkills().length).toBe(rows.length);
    expect(parseLimitations().length).toBeGreaterThanOrEqual(8);
    const log = parseLogistics();
    expect(log.find((l) => /salary/i.test(l.item))?.disclosed).toBe(false);
    expect(log.find((l) => /notice/i.test(l.item))?.disclosed).toBe(true);
    expect(smallerItems().length).toBeGreaterThan(3);
  });
});

describe("job matching keeps only verified quotes", () => {
  it("locates a real quote and rejects an invented one", () => {
    expect(locateQuote("the email agent is in production")).toMatch(/Selected projects › 3\./);
    expect(locateQuote("five years of AWS experience in production")).toBeNull();
  });
  it("downgrades a claim with no verified quote", () => {
    const out = verify(["AWS", "voice agents"], {
      results: [
        { status: "met", evidence: ["He has deep AWS experience across many teams"], note: "Strong AWS." },
        { status: "met", evidence: ["~600 calls a month handled by the agent"], note: "Production voice agent." },
      ],
    });
    expect(out[0]).toMatchObject({ status: "no_evidence", evidence: [] });
    expect(out[0].note).not.toMatch(/Strong AWS/);
    expect(out[1].status).toBe("met");
    expect(out[1].evidence[0].section).toMatch(/1\. Inbound phone agent/);
  });
  it("falls back to a note that fits the row: a sum sentence only for a stated total", () => {
    const Q = "~600 calls a month handled by the agent";
    const row = (note: string) => ({ status: "met", evidence: [Q], note });
    const out = verify(
      ["n8n", "Praca razem z klientem przez min. 2 lata", "Agent głosowy obsługujący łącznie 800 rozmów miesięcznie", "~600 + ~200 calls"],
      { results: [row("Pracuje od 2019."), row("Pracuje od 2019."), row("Razem 800 rozmów."), row("Together 800 calls.")] },
      "pl",
    );
    expect(out[0].note).toBe("Cytaty powyżej potwierdzają to wymaganie.");
    expect(out[1].note).toBe("Cytaty powyżej potwierdzają to wymaganie.");
    expect(out[2].note).toBe("Profil podaje te liczby osobno i ich nie sumuje.");
  });
  it("keeps a note naming the requirement's figure as the shortfall, and explains a dropped not_met note", () => {
    const Q = "~600 calls a month handled by the agent";
    const row = (note: string, status = "not_met") => ({ status, evidence: [Q], note });
    const req = "At least 2 years of client-facing work";
    for (const note of ["He has worked with clients for less than 2 years.", "That is under 2 years.", "So he can't show 2 years of it.", "So he doesn't have the 2 years."])
      expect(verify([req], { results: [row(note)] }, "en")[0].note, note).toBe(note);
    expect(verify(["2-3 live websites or apps you can show"], { results: [row("So he can't show 2-3.")] }, "en")[0].note).toBe("So he can't show 2-3.");
    expect(verify(["2–3 strony live"], { results: [row("Więc 2–3 stron nie pokaże.")] }, "pl")[0].note).toBe("Więc 2–3 stron nie pokaże.");
    // An invented figure next to the shortfall is still caught, and the fallback says what not_met means.
    expect(verify([req], { results: [row("He has 1 year, less than 2 years.")] }, "en")[0].note).toBe("The quotes above show this requirement isn't met.");
    expect(verify([req], { results: [row("He has 2 years.", "met")] }, "en")[0].note).toBe("The quotes above back this requirement.");
  });
  it("validates input", () => {
    expect(() => parseRequirements({ requirements: [] })).toThrow();
    expect(() => parseRequirements({ requirements: ["x".repeat(301)] })).toThrow();
    expect(() => parseRequirements({ requirements: ["n8n"], extra: 1 })).toThrow();
    expect(parseRequirements({ requirements: ["n8n"], language: "pl" })).toEqual({ requirements: ["n8n"], language: "pl" });
  });
});

describe("match: three passes", () => {
  it("takes the median status, evidence from the agreeing passes, and reports stability", async () => {
    const { combine } = await import("../src/match.ts");
    const row = (status: "met" | "partial" | "no_evidence" | "not_met", quote?: string) =>
      [{ requirement: "r", status, evidence: quote ? [{ quote, section: "S" }] : [], note: status }];
    expect(combine([row("met", "a"), row("no_evidence"), row("met", "b")])[0]).toMatchObject({ status: "met", stability: "2/3", evidence: [{ quote: "a" }, { quote: "b" }] });
    expect(combine([row("met", "a"), row("partial", "c"), row("no_evidence")])[0]).toMatchObject({ status: "partial", stability: "1/3", note: "partial" });
    // Two passes (one failed): the lower status wins.
    expect(combine([row("met", "a"), row("partial", "c")])[0].status).toBe("partial");
    expect(combine([row("no_evidence", "No AWS or Azure."), row("no_evidence"), row("met", "x")])[0]).toMatchObject({ status: "no_evidence", stability: "2/3", evidence: [{ quote: "No AWS or Azure." }] });
    expect(combine([row("not_met", "No AWS or Azure."), row("not_met", "No AWS or Azure."), row("no_evidence")])[0]).toMatchObject({ status: "not_met", stability: "2/3" });
  });

  it("treats two overlapping cuts of one line as one quote, and checks numbers in notes", async () => {
    const { combine, verify } = await import("../src/match.ts");
    const row = (quote: string) => [{ requirement: "r", status: "met" as const, evidence: [{ quote, section: "S" }], note: "" }];
    expect(combine([row("~600 calls a month handled by the agent"), row("calls a month handled by the agent; ~70% of"), row("x")])[0].evidence).toHaveLength(2);
    const Q600 = "~600 calls a month handled by the agent";
    const out = verify(["800 calls a month combined"], { results: [{ requirement: "800 calls a month combined", status: "partial", evidence: [Q600], note: "The agent handles ~600 calls a month. Together with the other line that is ~800 combined." }] });
    expect(out[0].note).toBe("The agent handles ~600 calls a month.");
    const empty = verify(["800 calls combined"], { results: [{ requirement: "800 calls combined", status: "partial", evidence: [Q600], note: "That is ~800 combined." }] }, "pl");
    expect(empty[0].note).toMatch(/^Profil podaje te liczby osobno/);
  });

  it("keeps one quote per fact when one pass quoted a shorter cut of the same line", async () => {
    const { combine } = await import("../src/match.ts");
    const row = (quote: string) => [{ requirement: "r", status: "met" as const, evidence: [{ quote, section: "S" }], note: "" }];
    const long = "Two production voice agents (projects 1–2).";
    expect(combine([row("Two production voice agents"), row(long), row("Built an MCP server for SoloOS.")])[0].evidence.map((e) => e.quote))
      .toEqual([long, "Built an MCP server for SoloOS."]);
  });
});

it("project 11 has no public repo (the 'Smaller items' list after it doesn't count)", async () => {
  const { parseProjects } = await import("../src/facts.ts");
  expect(parseProjects().find((p) => p.id === "project-11")?.public_repo).toBeNull();
});
