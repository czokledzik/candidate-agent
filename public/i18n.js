// UI language. Polish by default (the role and the company are Polish); English on request.
// ?lang=en / ?lang=pl picks one and is remembered in this browser. The agent itself answers in the
// language of each question, whatever the UI language is.
const KEY = "candidate-agent-lang";

function detect() {
  let v = null;
  try { v = new URLSearchParams(location.search).get("lang"); } catch { /* old browser */ }
  try {
    if (v === "en" || v === "pl") localStorage.setItem(KEY, v);
    else v = localStorage.getItem(KEY);
  } catch { /* storage blocked */ }
  return v === "en" ? "en" : "pl";
}

export const LANG = detect();
export const PL = LANG === "pl";
/** The string for the current UI language. */
export const L = (en, pl) => (PL ? pl : en);

// Polish text for the static page (index.html keeps the English). A string sets textContent; an array sets the
// element's child nodes in order (text nodes and inline elements), so markup like <strong> survives (no HTML parsing).
const STATIC_PL = {
  "title": "Zapytaj agenta Patryka",
  "skip": "Przejdź do pola pytania",
  "lang-switch": "English",
  "theme": "Tryb ciemny",
  "display1": "Zapytaj",
  "display2": "agenta",
  "display3": "Patryka.",
  "kicker": "Dla rekruterów MKM Labs",
  "role-line": "Kandydat: Forward Deployed Engineer (AI)",
  "quick-evals": "agent zdał 177/180 testów →",
  "brand1": "Agent",
  "brand2": "Patryka",
  "contact": "Kontakt",
  "fit-sum": "Zapytaj agenta: dopasowanie punkt po punkcie",
  "fit-eta": "~20 s",
  "quick-title": "W skrócie",
  "quick-next": "Dalej:",
  "quick-mail": "albo odpisz na maila",
  "cv-download": "Pobierz CV (PDF)",
  "new-tab4": " (otwiera się w nowej karcie)",
  "new-tab5": " (otwiera się w nowej karcie)",
  "quick-lead": "Buduje agentów AI, które pracują u klientów: agent telefoniczny obsługuje ~600 rozmów miesięcznie, agent e-mailowy ~1000 maili miesięcznie (ze spamem). Większość projektów prowadzi samodzielnie, pod nadzorem, od pierwszej rozmowy z klientem po wdrożenie, po polsku. 1. miejsce na hackathonie inQUBE AI Camp (04.2026).",
  "evals-weak": "Najsłabiej: pytania złożone, 13/14; opis każdej wpadki w evals/report.md.",
  "gaps-note": "Najważniejsze. Pełną listę agent poda na pytanie „Jakie są jego główne ograniczenia?”.",
  "reqs-title": "wymagania roli → dowody · wybierz, żeby zapytać",
  "quick-gaps": "Największe braki:",
  "quick-gaps-text": "rzadko pisze kod od zera (kod 3/5) · brak AWS i Azure · nie trenuje modeli",
  "quick-gaps-all": "wszystkie braki →",
  "quick-trial": "Otwarty na zadanie próbne, live coding albo take-home · działający prototyp w 24 godziny.",
  "case-sr1": "z 15/20 do 20/20, potem 40/40",
  "case-sr2": "z około 2,4 s do około 0,8 s",
  "case-sr3": "z 26 na 297 do 0",
  "case-sr4": "około 500 nagrań na około 400",
  "new-tab": " (otwiera się w nowej karcie)",
  "new-tab2": " (otwiera się w nowej karcie)",
  "new-tab3": " (otwiera się w nowej karcie)",
  "token-show": "Pokaż",
  "evals-title": "Jak ten agent jest testowany",
  "evals-label": "ostatni pełny przebieg · 8 gru 2026 · lokalna kopia",
  "evals-passed": "automatycznych testów zaliczonych",
  "evals-note": "Po każdej zmianie leci ten sam zestaw pytań: fakty z profilu, „nie wiem” przy brakach, próby obejścia zasad, język, błędne założenia oraz API REST/MCP.",
  "ev-facts": "Fakty z profilu",
  "ev-unknowns": "„Nie wiem” przy brakach",
  "ev-injection": "Próby obejścia zasad",
  "ev-premises": "Poprawianie błędnych założeń",
  "evals-miss": "Odpowiedzi trochę się różnią między przebiegami, więc ten sam test może raz przejść, a raz nie. Pozostałe kategorie oraz każda wpadka z tego przebiegu i jej powód: evals/report.md w repozytorium.",
  "lede": ["Agent AI, który odpowiada na pytania o ", "Patryka", " wyłącznie z jego sprawdzonego profilu i ", "mówi wprost, gdy czegoś nie wie", ". Patryk buduje agentów głosowych, e‑mailowych i czatboty z RAG, które działają na produkcji."],
  "gate-title": "Odblokuj tokenem dostępu",
  "gate-lede": "Wklej token dostępu z maila od Patryka, żeby zacząć zadawać pytania.",
  "gate-log": "Pytania i odpowiedzi są zapisywane przez 30 dni, tylko na potrzeby tej rekrutacji, a potem automatycznie usuwane.",
  "token-label": "Token dostępu",
  "unlock": "Odblokuj",
  "inside-title": "Co otwiera token",
  "inside1": ["Czat", " po polsku lub angielsku, z odpowiedziami wyłącznie z jego sprawdzonego profilu."],
  "inside2": ["Podsumowanie dopasowania", " do Waszego ogłoszenia jednym kliknięciem i wyniki testów agenta do sprawdzenia."],
  "inside3": ["Dostęp REST i MCP", " dla Twojego agenta, z tym samym tokenem i limitami."],
  "chat-title": "Agent Patryka",
  "today": "Dziś",
  "intro": "Cześć! Odpowiadam na pytania o doświadczenie, projekty, umiejętności i ograniczenia Patryka, wyłącznie na podstawie jego sprawdzonego profilu. Po polsku lub angielsku.",
  "starters": "Szybkie pytania",
  "question-label": "Twoje pytanie (po polsku lub angielsku)",
  "phone-note": ["Odpowiada tylko na podstawie sprawdzonego profilu · mówi ", "„Nie wiem”", ", gdy czegoś tam nie ma"],
  "map-title": "Jak dobrze znasz Patryka?",
  "map-hint": "Tematy zapalają się, gdy agent o nich opowie (w przybliżeniu). Cztery są ukryte, dopóki ich nie znajdziesz.",
  "tree-hint": "Strzałki przechodzą między tematami; Enter pokazuje, o co zapytać.",
  "pipe-title": "Przez co przechodzi Twoje pytanie",
  "pipe-note": "Na żywo: każda odpowiedź podświetla etapy prawdziwymi czasami z serwera. Wybierz etap, żeby zobaczyć, co robi.",
  "st-auth": "Sprawdzenie tokenu",
  "st-limit": "Limity zapytań",
  "st-validate": "Walidacja pytania",
  "st-budget": "Budżet kosztów",
  "st-llm": "Model językowy + profil",
  "st-guard": "Filtr odpowiedzi",
  "case-title": "Jeden projekt w liczbach",
  "case-label": "agent głosowy po godzinach · dystrybutor B2B · zbudowany samodzielnie",
  "case-s1": "testów z symulowanym rozmówcą zaliczonych (ocenia LLM)",
  "case-s2": "mediana czasu odpowiedzi po zmianie modelu",
  "case-s3": "rozmów kończących się awaryjnie",
  "case-s4": "nagrań rozmów → par pytanie–odpowiedź i 16 dokumentów wiedzy, za ok. 5 $ kosztu LLM",
  "case-note": "Tylko ~3% prawdziwych rozmów dało się obsłużyć istniejącą dokumentacją; tę lukę wypełnił pipeline.",
  "case-ask": "Zapytaj o ten projekt",
  "case-repo": "kod pipeline’u ↗",
  "fit-title": "Na tle ogłoszenia",
  "fit-label": "Forward Deployed Engineer (AI)",
  "pairs-title": ["Obok Waszych projektów ", "wybierz, żeby zapytać"],
  "skills-title": "Samoocena umiejętności",
  "skills-label": "skala 1–5 · wybierz, żeby zapytać",
  "legend": ["1 zna ze słyszenia", "2 po kursie", "3 prawdziwy projekt", "4 wiele wdrożeń", "5 mógłby uczyć"],
  "gaps-title": "Uczciwe braki",
  "gaps-label": "i co robi zamiast tego · wybierz, żeby zapytać",
  "api-title": "Podłącz swojego agenta",
  "gh-title": "Na żywo z GitHuba",
  "gh-label": "API GitHuba · odświeżane co godzinę",
  "gh-note": "Publiczne repozytoria wymienione w jego profilu, czytane na bieżąco przez serwer. Tylko języki i daty: nic z GitHuba nie trafia do modelu językowego.",
  "api-label": "ten sam token · te same limity",
  "copy": "Kopiuj",
  "api-note": ["Pełna dokumentacja (po angielsku) bez tokenu: ", "GET /api/v1", ". Limity: 30 pytań na minutę i 500 dziennie na token; odpowiedź 429 przychodzi z nagłówkiem Retry-After."],
  "chart-summary": "Pokaż jako tekst",
  "chart-source": "Z jego sprawdzonego profilu. „~” oznacza jego własne szacunki.",
  "chart-ask": "Zapytaj o to",
};
const ATTR_PL = {
  "cast": "Wycinanki kandydata: wybierz jedną, żeby zobaczyć pytanie",
  "token-ph": "Wklej token",
  "call": "Rozmowa głosowa: mów i słuchaj odpowiedzi",
  "voice": "Odpowiedzi czytane syntetycznym głosem AI",
  "reset": "Zacznij nową rozmowę",
  "question-ph": "Wiadomość…",
  "mic": "Podyktuj pytanie",
  "send": "Wyślij pytanie",
  "node-info": "Szczegóły tematu",
  "stage-info": "Szczegóły etapu",
  "api-tabs": "Rodzaj integracji",
  "code-rest": "Przykład REST",
  "code-mcp": "Przykład MCP",
  "chart-close": "Zamknij wykres",
};

/** Applies the Polish text to the static page; English is already in the HTML. */
export function applyStatic(root = document) {
  document.documentElement.lang = LANG;
  if (!PL) { delete document.documentElement.dataset.i18nPending; return; }
  document.title = STATIC_PL.title;
  for (const el of root.querySelectorAll("[data-i18n]")) {
    const v = STATIC_PL[el.dataset.i18n];
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      // Whitespace-only text nodes come from HTML indentation; they are not segments.
      const kids = [...el.childNodes].filter((n) => n.nodeType !== 3 || n.textContent.trim());
      v.forEach((t, i) => { if (kids[i]) kids[i].textContent = t; });
    } else el.textContent = v;
  }
  for (const el of root.querySelectorAll("[data-i18n-attr]")) {
    for (const pair of el.dataset.i18nAttr.split(" ")) {
      const [attr, key] = pair.split(":");
      if (ATTR_PL[key] !== undefined) el.setAttribute(attr, ATTR_PL[key]);
    }
  }
  const desc = document.querySelector('meta[name="description"]');
  desc?.setAttribute("content", "Agent AI dla rekruterów, który odpowiada na pytania o doświadczenie, projekty, umiejętności i ograniczenia Patryka, wyłącznie na podstawie sprawdzonego profilu.");
  delete document.documentElement.dataset.i18nPending;
}

/** Switches the UI language and reloads the page; the token stays in session storage, so it stays unlocked. */
export function setLang(v) {
  try { localStorage.setItem(KEY, v); } catch { /* storage blocked */ }
  const u = new URL(location.href);
  u.searchParams.set("lang", v);
  location.replace(u);
}

/** Keys used by index.html, for the test that keeps both in sync. */
export const STATIC_KEYS = Object.keys(STATIC_PL);
export const ATTR_KEYS = Object.keys(ATTR_PL);
