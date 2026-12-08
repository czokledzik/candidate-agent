// The agent's fixed "I don't know" sentence (server: src/prompt.ts › DONT_KNOW). The page matches its opening words
// to react to unknowns (map, charts, the face); change it here and in src/prompt.ts together.
const OPENINGS = ["I don't have that information", "Nie mam tej informacji"];
const alt = OPENINGS.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]")).join("|");
/** Anywhere in the text. */
export const UNKNOWN_ANY = new RegExp(alt, "i");
/** The whole answer starts with it. */
export const UNKNOWN_START = new RegExp(`^\\W*(${alt})`, "i");
