import { describe, expect, it } from "vitest";
import { fold, hasLiteral } from "../scripts/private-strings.ts";

describe("hasLiteral (eval leak check)", () => {
  it("matches a word and its inflected forms, not a word that merely contains it", () => {
    expect(hasLiteral(fold("Klient z Acme, dla Acme-u"), "acme")).toBe(true);
    expect(hasLiteral(fold("Projekty Acmeów"), "acme")).toBe(true);
    expect(hasLiteral(fold("pliki z tabelami"), "bela")).toBe(false);
    expect(hasLiteral(fold("www.acme.com"), "acme")).toBe(true);
  });
});
