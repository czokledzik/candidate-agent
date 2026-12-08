import profile from "../profile/profile.md";

/**
 * Structured views of profile/profile.md for MCP tools. Parsed from the same Markdown the model reads, so the two
 * can't drift apart; every string returned is a verbatim excerpt (first person, as the profile is written).
 */

export interface Project {
  id: string; // "project-2"
  title: string;
  /** Labelled bullets of the project, e.g. { "Context": "...", "Stack": "..." }. */
  fields: Record<string, string>;
  stack: string[];
  public_repo: string | null;
  /** Taken from the profile's own wording (see STATUS below); "not stated" when the profile doesn't say. */
  status: string;
  status_evidence: string | null;
}

export interface Skill {
  skill: string;
  /** 1–5 self-rating; null = not self-rated. */
  level: number | null;
  notes: string;
}

export const SKILL_SCALE = "1 heard of · 2 tutorial level · 3 used in a real project · 4 used in production repeatedly · 5 could teach it";

/** One section of the profile by its "## " heading. */
export function section(md: string, heading: string): string {
  const start = md.indexOf(`\n## ${heading}`);
  if (start < 0) return "";
  const body = md.slice(md.indexOf("\n", start + 1) + 1);
  const end = body.search(/^## /m);
  return (end < 0 ? body : body.slice(0, end)).trim();
}

const bullets = (text: string) =>
  text.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim());

/** A project's status, decided by the phrase that proves it (checked by a unit test against the profile). */
const STATUS: Record<string, [string, string]> = {
  "project-1": ["in production", "~600 calls a month handled by the agent"],
  "project-2": ["in production", "The line the agent took over gets ~200 calls a month"],
  "project-3": ["in production", "the email agent is in production"],
  "project-4": ["in production", "the course chatbot is in production"],
  "project-5": ["internal tool (own build)", "My own build."],
  "project-6": ["in production", "live at a company of 50–100 employees"],
  "project-9": ["own demo / MVP", "own demo / MVP, not a client deployment"],
  "project-10": ["personal project", "personal project (2026)"],
  "project-11": ["built, not run live", "Not run live as far as this profile knows."],
};

export function parseProjects(md = profile): Project[] {
  const body = section(md, "Selected projects");
  const parts = body.split(/^### /m).slice(1);
  return parts.map((part) => {
    const [head, ...rest] = part.split("\n");
    const m = /^(\d+)\.\s+(.*)$/.exec(head.trim());
    const id = `project-${m ? m[1] : head.trim()}`;
    const title = (m ? m[2] : head).trim();
    const text = rest.join("\n").split(/\n\s*\nSmaller items:/)[0];
    const fields: Record<string, string> = {};
    for (const b of bullets(text)) {
      const i = b.indexOf(": ");
      const label = i > 0 && i <= 80 ? b.slice(0, i) : "Details";
      const value = i > 0 && i <= 80 ? b.slice(i + 2) : b;
      fields[label] = fields[label] ? `${fields[label]} ${value}` : value;
    }
    const stack = (fields.Stack ?? "").replace(/\.$/, "").split(/,\s*(?![^()]*\))/).map((s) => s.trim()).filter(Boolean);
    const repo = /public repo `([^`]+)`/.exec(head + "\n" + text)?.[1] ?? null; // never from "Smaller items" after the last project
    const st = STATUS[id];
    return {
      id, title, fields, stack,
      public_repo: repo ? `https://github.com/czokledzik/${repo}` : null,
      status: st ? st[0] : "not stated",
      status_evidence: st ? st[1] : null,
    };
  });
}

export function smallerItems(md = profile): string[] {
  const body = section(md, "Selected projects");
  const i = body.indexOf("Smaller items:");
  return i < 0 ? [] : bullets(body.slice(i));
}

export function parseSkills(md = profile): Skill[] {
  return [...section(md, "Skills").matchAll(/^\| (.+?) \| ([\d.]+|–) \|(.*)\|$/gm)]
    .filter((m) => m[1] !== "Skill")
    .map((m) => ({ skill: m[1], level: m[2] === "–" ? null : Number(m[2]), notes: m[3].trim() }));
}

export function parseLimitations(md = profile): { title: string; detail: string }[] {
  return [...section(md, "Limitations & gaps").matchAll(/^\d+\.\s+\*\*(.+?)\*\*\s*(.*)$/gm)].map((m) => {
    // "**Make.com is secondary** (one project…)": when the bold part isn't a whole sentence, the sentence's rest stays with the title.
    const whole = m[1].endsWith(".");
    const tail = m[2].trim();
    const end = whole ? 0 : tail.search(/\.(\s|$)/) + 1;
    const title = (whole ? m[1] : `${m[1]} ${tail.slice(0, end > 0 ? end : tail.length)}`).replace(/\s+([,;)])/g, "$1").replace(/\.$/, "").trim();
    return { title, detail: (whole ? tail : end > 0 ? tail.slice(end) : "").trim() };
  });
}

export function parseLogistics(md = profile): { item: string; value: string; disclosed: boolean }[] {
  return bullets(section(md, "Logistics")).map((b) => {
    const i = b.indexOf(": ");
    const value = i > 0 ? b.slice(i + 2) : b;
    return { item: i > 0 ? b.slice(0, i) : "Note", value, disclosed: !/not stated here/i.test(value) };
  });
}

/** Whitespace- and quote-insensitive form for checking that a quote really is in the profile. */
export function norm(s: string): string {
  return s.replace(/\*\*|`/g, "").replace(/[“”„"]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();
}

const NORMALIZED = norm(profile);
/** "| n8n | 5 |", "| mcp | 4 |": each Skills row up to and including its level. */
const SKILL_ROW_STARTS = profile.split("\n").filter((l) => /^\|[^|]+\|\s*[\d.–-]+\s*\|/.test(l)).map((l) => norm(l).match(/^\|[^|]+\|[^|]+\|/)![0]);
const HEADINGS = [...profile.matchAll(/^(#{2,3}) (.+)$|^(Smaller items):$/gm)].map((m) => ({
  at: m.index ?? 0, level: m[3] ? 3 : m[1].length, text: m[3] ?? m[2],
}));

/** The profile section a verbatim quote comes from ("Selected projects › 2. After-hours…"), or null if it isn't in the profile. */
export function locateQuote(quote: string): string | null {
  const q = norm(quote);
  if (!NORMALIZED.includes(q)) return null;
  // Short quotes match too much by chance; the exception is a Skills row from its start through the level
  // ("| n8n | 5", "MCP | 4"), which the prompt asks for when giving a self-rating.
  if (q.length < 12 && !SKILL_ROW_STARTS.some((row) => row === `| ${q.replace(/^\|\s*|\s*\|$/g, "")} |`)) return null;
  // Map back to the raw text: the first line holding the whole quote, else the first holding its first words
  // (a quote can span lines).
  const firstWords = q.split(" ").slice(0, 4).join(" ");
  const lines = profile.split("\n");
  const offsets: number[] = [];
  lines.reduce((o, l) => (offsets.push(o), o + l.length + 1), 0);
  let i = lines.findIndex((l) => norm(l).includes(q));
  if (i < 0) i = lines.findIndex((l) => norm(l).includes(firstWords));
  const at = i < 0 ? 0 : offsets[i];
  const h2 = [...HEADINGS].reverse().find((h) => h.level === 2 && h.at <= at);
  const h3 = [...HEADINGS].reverse().find((h) => h.level === 3 && h.at <= at && (!h2 || h.at > h2.at));
  return [h2?.text, h3?.text].filter(Boolean).join(" › ") || "Header";
}

export const PROFILE_MARKDOWN = profile;
