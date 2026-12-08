# Przewodnik po kodzie

Jedna strona: co robi każdy plik i jaką drogę przechodzi jedno pytanie. Nazwy funkcji zamiast numerów linii, bo linie się przesuwają.

## Droga jednego pytania (`POST /api/v1/chat`)

1. **`src/index.ts`**: aplikacja Hono, czyli wszystkie adresy (`app.get`, `app.post`). Każde żądanie dostaje `requestId` i nagłówki bezpieczeństwa (CSP, brak cache).
2. **`ipLimit`** (`index.ts`): limit na adres IP, *przed* sprawdzeniem tokenu, więc zgadywanie tokenów też jest hamowane.
3. **`auth`** (`index.ts` → `src/auth.ts`): token z nagłówka `Authorization: Bearer`. Liczę jego SHA-256 (`src/hash.ts`) i szukam skrótu w KV. Sam token nigdzie nie jest zapisany. Potem limit na token.
4. **`parseChatInput`** (`src/validate.ts`): sprawdza JSON, długość pytania, historię rozmowy i dozwolone pola. Błąd → 400/413 z czytelnym komunikatem.
5. **`answer()`** (`src/pipeline.ts`): serce aplikacji.
   - `systemPrompt()` i `userMessage()` (`src/prompt.ts`) budują prompt: zasady + cały profil (`profile/profile.md`) + pytanie jako *dane* w znacznikach. Tekst użytkownika jest oczyszczany (`sanitize`), żeby nie mógł zamknąć znaczników.
   - `detectLanguage()` ustala język odpowiedzi w kodzie, nie w modelu.
   - `meteredCall()` najpierw rezerwuje najgorszy możliwy koszt w budżecie (`src/budget.ts`, Durable Object), potem woła model (`callLlm` w `src/llm.ts`), na końcu rozlicza prawdziwy koszt.
   - Model zwraca JSON: części pytania, status każdej (`answered` / `unknown`) i dosłowne cytaty z profilu.
   - `compose()` (`src/compose.ts`) sprawdza każdy cytat w profilu (`locateQuote` w `src/facts.ts`). Twierdzenie bez cytatu → „nie wiem”. Sam wstawia jedno stałe zdanie „Nie mam tej informacji…”.
   - `src/checks.ts` sprawdza każde zdanie względem linii profilu, z których pochodzą jego cytaty: liczby i miesiące, poziomy 1–5 oraz twierdzenia „nie robił X” (muszą mieć w profilu linię, która sama mówi „nie”). Zdanie, które nie przejdzie, wypada, a model dostaje jedną poprawkę.
   - Jedna ponowna próba, jeśli JSON jest zepsuty, odpowiedź wyszła w złym języku albo w pierwszej osobie, albo serwer usunął zdanie.
   - `checkOutput()` (`src/guard.ts`): ostatnie sito, blokuje klucze, maile i telefony w odpowiedzi.
6. **`audit()`** (`src/audit.ts`): zapis pytania, odpowiedzi, kosztu i flag ataku do D1 (30 dni). Flagi tylko oznaczają, nic nie blokują.
7. Odpowiedź: `{answer, unknown, corrections, sources}` + nagłówek `Server-Timing` (z niego strona rysuje diagram etapów).

## Pozostałe pliki serwera

| Plik | Co robi |
|---|---|
| `src/mcp.ts` | Serwer MCP napisany ręcznie (JSON-RPC). `ask_candidate` woła to samo `answer()`. Narzędzia „data” czytają profil bez modelu. |
| `src/match.ts` | `match_job_requirements`: trzy niezależne przebiegi modelu, wynik większościowy, każdy cytat sprawdzony. |
| `src/facts.ts` | Parsowanie profilu (projekty, umiejętności, ograniczenia) i `locateQuote` (szukanie cytatu w profilu). |
| `src/github.ts` | Metadane publicznych repozytoriów z API GitHuba; lista repo pochodzi z profilu, cache 1 h w KV. Nic z GitHuba nie trafia do modelu. |
| `src/budget.ts` | Licznik kosztów (SQLite w Durable Object): limit dzienny, 40% limitu na token, limit pytań na token. |
| `src/llm.ts` | Jedno miejsce wołania modelu (Anthropic; OpenAI i Workers AI do porównań) + cennik do liczenia kosztu. |
| `src/voice.ts` | Głos (ElevenLabs); włącza się po ustawieniu dwóch sekretów. Czyta tylko podpisane odpowiedzi agenta. |
| `src/env.ts` | Typy konfiguracji: wszystkie zmienne i sekrety w jednym miejscu. |
| `wrangler.jsonc` | Konfiguracja Cloudflare: model, limity, KV, D1, Durable Object. |

## Strona (`public/`)

`index.html` (układ), `app.js` (czat, logowanie tokenem, karty), `tabs.js` (zakładki), `map.js` (tematy, z których biorą się podpowiedzi „Zapytaj dalej”), `charts.js` (wykresy), `face.js` (twarz agenta: kartka CV z oczami, nie zdjęcie kandydata), `dontknow.js` (rozpoznawanie stałego zdania „nie wiem”), `variant.js` (język i motyw przed załadowaniem stylów), `i18n.js` (polskie teksty), `style.css`. Odpowiedzi modelu są wstawiane wyłącznie przez `textContent`, nigdy jako HTML.

## Testy i sprawdzanie

- `npm run check`: typy, testy jednostkowe (`tests/`, ok. 450) i kontrola wycieków (`scripts/check-profile.ts`).
- `npm run evals -- <url>`: pytania end-to-end i kontrole HTTP z `evals/cases.json` na działającym agencie; wynik w `evals/report.md`.
- `npm run logs`: log pytań i odpowiedzi jako tabelka HTML; `node scripts/logs.ts --flagged`: kto i jak próbował zepsuć agenta.
- `node scripts/new-token.ts <nazwa> <dni> --remote`: nowy token (wypisany raz, w KV tylko skrót).
