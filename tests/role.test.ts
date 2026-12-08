import { describe, expect, it } from "vitest";
import { withRoleRequirements } from "../src/role.ts";

describe("fit questions get the role's requirements", () => {
  it.each([
    ["Podsumuj jego dopasowanie do tej roli", "Polish"],
    ["Jak pasuje do roli FDE?", "Polish"],
    ["Dlaczego go zatrudnić?", "Polish"],
    ["dalczego powinniśmy go zatrudnić", "Polish"],
    ["Czemu mielibyśmy zatrudnić Patryka?", "Polish"],
    ["Czy to dobry kandydat?", "Polish"],
    ["Why would we hire Patryk?", "English"],
    ["How does he fit this role?", "English"],
    ["Why should we hire him?", "English"],
  ] as const)("%s", (q, lang) => {
    const out = withRoleRequirements(q, lang);
    expect(out.startsWith(q)).toBe(true);
    expect(out).toMatch(lang === "Polish" ? /Wymagania roli: agenci kodujący/ : /requirements: coding agents/);
  });

  it.each([
    ["Jak na co dzień używa Claude Code?", "Polish"],
    ["What are his main limitations?", "English"],
    ["Jaka forma zatrudnienia go interesuje?", "Polish"],
    ["Od kiedy może zacząć?", "Polish"],
    // requirements already in the question: the page's button, or a pasted post
    ["Jak pasuje do roli? Wymagania roli: Python; Docker.", "Polish"],
    ["Does he fit? Requirements:\n- Python\n- Docker", "English"],
  ] as const)("leaves alone: %s", (q, lang) => {
    expect(withRoleRequirements(q, lang)).toBe(q);
  });
});
