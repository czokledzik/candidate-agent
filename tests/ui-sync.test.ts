import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import profile from "../profile/profile.md";

// The web page shows a skill chart; its numbers must match the profile's Skills table.
const appJs = readFileSync(join(import.meta.dirname, "../public/app.js"), "utf8");
const skills = [...appJs.matchAll(/\["([^"]+)", ([\d.]+), "[^"]+"\]/g)].map((m) => [m[1], Number(m[2])] as const);
const rows = [...profile.matchAll(/^\| (.+?) \| ([\d.]+|–) \|/gm)].map((m) => [m[1], m[2] === "–" ? 0 : Number(m[2])] as const);

describe("UI skill chart matches profile", () => {
  it("has one bar per profile skill row", () => {
    expect(skills.length).toBe(rows.length);
  });
  it.each(skills.map((s, i) => [s[0], s[1], rows[i]?.[1]]))("%s level %d matches profile (%d)", (_n, ui, prof) => {
    expect(ui).toBe(prof);
  });
  it("labels share their first word with the profile row", () => {
    skills.forEach(([name], i) => {
      expect(rows[i][0].toLowerCase()).toContain(name.split(/[ /(]/)[0].toLowerCase());
    });
  });
});

describe("web page safety", () => {
  it("never uses innerHTML or inline handlers", () => {
    for (const f of ["app.js", "map.js", "face.js"]) {
      const js = readFileSync(join(import.meta.dirname, "../public", f), "utf8");
      expect(js, f).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
    }
    const html = readFileSync(join(import.meta.dirname, "../public/index.html"), "utf8");
    expect(html).not.toMatch(/\son[a-z]+=|<script>(?!<)|style="/);
  });
});

describe("job-post card claims come from the profile", () => {
  const fit = appJs.slice(appJs.indexOf("const FIT = ["), appJs.indexOf("];", appJs.indexOf("const FIT = [")));
  const rows = [...fit.matchAll(/\["([^"]+)", "([^"]+)", "([^"]+)"\]/g)];
  it("has 8 requirements", () => expect(rows.length).toBe(8));
  it.each(rows.map((r) => [r[1], r[2]]))("%s: every figure and named tool is in the profile", (_title, evidence) => {
    for (const n of evidence.match(/~?[\d,]+/g) ?? []) expect(profile, n).toContain(n);
    for (const tool of evidence.match(/\b(Claude Code|Docker|Postgres|Vercel|Neon|Airtable|n8n|Next\.js|Python|TypeScript)\b/g) ?? []) {
      expect(profile, tool).toContain(tool);
    }
  });
});

describe("MKM project pairs: his side comes from the profile", () => {
  const block = appJs.slice(appJs.indexOf("const PAIRS = ["), appJs.indexOf("];", appJs.indexOf("const PAIRS = [")));
  const rows = [...block.matchAll(/\["([^"]+)", "([^"]+)", "([^"]+)", "([^"]+)"\]/g)];
  it("has 2 pairs", () => expect(rows.length).toBe(2));
  it.each(rows.map((r) => [r[1], r[3]]))("%s: figures and named tools are in the profile", (_name, his) => {
    for (const n of his.match(/~?[\d,]+/g) ?? []) expect(profile, n).toContain(n);
    for (const tool of his.match(/\b(Claude Code|Telegram|Shoper|Airtable|Linux|LLM|B2B distributor)\b/g) ?? []) expect(profile, tool).toContain(tool);
  });
});

describe("Polish UI text covers the page", async () => {
  // @ts-expect-error plain JS module from the static site
  const { STATIC_KEYS, ATTR_KEYS } = await import("../public/i18n.js");
  const html = readFileSync(join(import.meta.dirname, "../public/index.html"), "utf8");
  const used = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  const attrs = [...html.matchAll(/data-i18n-attr="([^"]+)"/g)].flatMap((m) => m[1].split(" ").map((p) => p.split(":")[1]));
  it("every data-i18n key has a Polish string, and every Polish string is used", () => {
    expect(new Set(used)).toEqual(new Set((STATIC_KEYS as string[]).filter((k) => k !== "title")));
  });
  it("every data-i18n-attr key has a Polish string, and every one is used", () => {
    expect(new Set(attrs)).toEqual(new Set(ATTR_KEYS as string[]));
  });
  it("new UI modules don't use innerHTML either", () => {
    for (const f of ["i18n.js", "tabs.js", "charts.js"]) {
      const js = readFileSync(join(import.meta.dirname, "../public", f), "utf8");
      expect(js, f).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
    }
  });
});

describe("don't-know sentence", () => {
  it("the page recognises the server's exact sentence in both languages", async () => {
    const { DONT_KNOW } = await import("../src/prompt.ts");
    // @ts-expect-error plain JS module from the static site
    const { UNKNOWN_START, UNKNOWN_ANY } = await import("../public/dontknow.js");
    for (const s of [DONT_KNOW.en, DONT_KNOW.pl]) {
      expect(UNKNOWN_START.test(s)).toBe(true);
      expect(UNKNOWN_ANY.test(`Fakt. ${s}`)).toBe(true);
    }
  });
});
