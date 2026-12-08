/**
 * The role this agent was built for. A fit question that names no requirements ("how does he fit this role?",
 * "why hire him?") gets the role's requirements appended, so the model checks them one by one instead of asking
 * the recruiter to paste a job post that the page already shows.
 */
export const ROLE_REQUIREMENTS = {
  English: [
    "coding agents every day",
    "VPS, Linux, Docker, deploys",
    "non-technical clients, in Polish",
    "AI agents in production",
    "integrations and automations",
    "trade and distribution",
    "testing before handover",
    "autonomy step by step (people approve, staged rollouts)",
  ],
  Polish: [
    "agenci kodujący na co dzień",
    "VPS, Linux, Docker, wdrożenia",
    "klienci spoza IT, po polsku",
    "agenci AI na produkcji",
    "integracje i automatyzacje",
    "handel i dystrybucja",
    "testy przed przekazaniem",
    "autonomia krok po kroku (ludzie zatwierdzają, wdrożenia etapami)",
  ],
} as const;

const FIT_QUESTION =
  /\b(fit|match|suited|right (person|candidate)|good candidate)\b|why (should|would) (we|i|you|anyone) hire|\bhire (him|patryk)\b|dopasowa|pasuje do|nadaje się|(dobry|dobrym|właściwy|właściwym) kandydat|\b(go|jego|patryka)\s+(\p{L}+\s+)?zatrudni(ć|ać|my|łbym|łabym)|zatrudni(ć|ać|my|łbym|łabym)\s+(go|jego|patryka)\b/iu;
// The asker already listed requirements (a pasted post, a list, or the page's own button).
const HAS_REQUIREMENTS = /requir|wymaga|wymóg|\n\s*[-•*\d]/i;

export function withRoleRequirements(question: string, lang: "English" | "Polish"): string {
  if (!FIT_QUESTION.test(question) || HAS_REQUIREMENTS.test(question)) return question;
  const reqs = ROLE_REQUIREMENTS[lang].join("; ");
  return lang === "Polish"
    ? `${question}\n\nRola: Forward Deployed Engineer (AI) w MKM Labs. Wymagania roli: ${reqs}. Do każdego wymagania jedno krótkie zdanie z dowodem (nie zaczynaj każdego zdania od imienia; przy agentach AI na produkcji podaj liczby z profilu). Na końcu jedna część z jego największymi brakami względem tej roli, w tej kolejności: rzadko pisze kod od zera, brak AWS i Azure, nie trenuje modeli (cytuj sekcję Limitations). Bez wstępu i bez części z ogólną oceną dopasowania.`
    : `${question}\n\nRole: Forward Deployed Engineer (AI) at MKM Labs. The role's requirements: ${reqs}. One short sentence of evidence per requirement (don't start every sentence with his name; for AI agents in production give the profile's figures). Then one part with his biggest gaps for this role, in this order: rarely writes code from scratch, no AWS or Azure, no model training (quote the Limitations section). No introduction and no part for the overall fit.`;
}
