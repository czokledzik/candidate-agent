# Szczegóły

[README](../README.md) to podsumowanie na jedną stronę. Tu jest reszta: narzędzia, architektura, decyzje, bezpieczeństwo, uruchomienie i wdrożenie.

## Narzędzia MCP

| Narzędzie | Woła model? | Co zwraca |
|---|---|---|
| `ask_candidate` | tak | `{answer, unknown[], corrections[], sources[{quote, section}], options?}` |
| `match_job_requirements` | tak | dla każdego wymagania: `met` / `partial` / `no_evidence` / `not_met` (profil mówi, że tego brakuje), ze sprawdzonymi cytatami; twierdzenie bez cytatu odnalezionego w profilu spada do `no_evidence` |
| `list_projects` (`tech?`, `status?`) | nie | projekty ze stackiem, publicznym repo, statusem i zdaniem z profilu, które ten status potwierdza |
| `get_project` (`id`) | nie | opisane fragmenty jednego projektu |
| `get_skills` | nie | tabela umiejętności z samooceną 1–5 i opis skali |
| `get_limitations` | nie | wymienione braki |
| `get_logistics` | nie | lokalizacja, forma umowy, okres wypowiedzenia; `disclosed: false` tam, gdzie profil mówi „zapytaj kandydata” |
| `get_github_activity` | nie | aktualne metadane (język, gwiazdki, data utworzenia i ostatniego pusha) publicznych repozytoriów wymienionych w profilu, z API GitHuba |

Zasób `candidate://profile`: cały sprawdzony profil w Markdownie. Każde narzędzie ma `outputSchema` i zwraca `structuredContent`; błędne argumenty wracają jako wynik narzędzia z `isError: true`. Narzędzia z danymi czytają ten sam Markdown co model, więc nie mogą się z nim rozjechać.

## Architektura

```
Czat w przeglądarce (statyczna strona, token w sessionStorage) ─┐ token Bearer
Agent oceniającego (REST / MCP) ────────────────────────────────┤ token Bearer
                                                                ▼
Cloudflare Worker (Hono)
  limit na IP → autoryzacja (SHA-256 tokenu w KV, z datą ważności) → limit na token
  → walidacja wejścia → budżet kosztów (Durable Object) → LLM (JSON) → sprawdzenie cytatów i złożenie odpowiedzi → filtr wyjścia
  ├─ profile/profile.md dołączony jako moduł tekstowy → prompt systemowy + narzędzia z danymi (facts.ts)
  ├─ log w D1 (audit.ts): każde pytanie, odpowiedź, koszt i flagi prób ataku (tylko oznaczają), 30 dni (codzienne czyszczenie przez Cron)
  ├─ github.ts: API GitHuba → metadane repozytoriów dla strony i MCP (nigdy nie trafiają do modelu)
  └─ llm.ts → Anthropic Messages API (przypięty Sonnet 5.5, wymuszony schemat JSON); zapasowo OpenAI GPT-6 Luna (FALLBACK_MODEL) tylko podczas awarii Anthropic (5xx, przeciążenie); nigdy przy limicie wydatków, braku kredytów, limicie zapytań, złym kluczu ani timeoucie; OpenAI i Workers AI można też wybrać w konfiguracji (LLM_PROVIDER)
```

Bez streamingu, bez RAG, bez narzędzi dla modelu, bez ciasteczek. Pytania i odpowiedzi są przechowywane 30 dni w logu (niżej).

**Kluczowa decyzja, alternatywa i powód.** Cały sprawdzony profil (~12 tys. tokenów, zmierzone) trafia do promptu systemowego, a model nie ma narzędzi. Alternatywą był RAG na bazie wektorowej, który przy profilu tej wielkości dokłada usługę i możliwość wstrzyknięcia przez wyszukiwanie, a nie daje lepszych odpowiedzi. Płacę za to dłuższym promptem przy każdym wywołaniu (z cache u dostawcy). Wróciłbym do tej decyzji, gdyby profil urósł kilkukrotnie.

### Pozostałe decyzje

**Odpowiedzi strukturalne.** Model nie pisze odpowiedzi; zwraca JSON z:
- częściami pytania: `answered`, `unknown` albo `void` (po poprawionym założeniu);
- poprawkami błędnych założeń;
- dosłownymi cytatami dla każdej części.

Dalej odpowiedź składa serwer:
1. `compose.ts` sprawdza każdy cytat (`facts.ts › locateQuote`), zamienia twierdzenia bez potwierdzenia w „nie wiem”, wstawia stałe zdanie „nie wiem” dokładnie raz i wymienia, czego brakuje.
2. `checks.ts` sprawdza każde zdanie względem linii profilu, z których pochodzą jego cytaty, według trzech ogólnych zasad:
   - każda liczba (cyfry, „20 tys.”, liczebniki słowami) i każdy miesiąc muszą stać w tych liniach albo w ich datach;
   - poziom 1–5 musi być tym, który profil podaje dla danej umiejętności;
   - zdanie „nie robił X” wymaga linii profilu, która sama mówi „nie”.
3. Zdanie, które nie przejdzie, wypada, a ta część staje się „nie wiem”. Wcześniej model dostaje jedno ponowienie z informacją, które zdanie usunięto i dlaczego.

Ton, struktura i to, na co odpowiedzieć, należą do promptu i są mierzone testami. Odrzuciłem dwa wcześniejsze podejścia: odpowiedzi prozą łatane wyrażeniami regularnymi, a potem rosnącą listę wyjątków pod konkretne przypadki. Oba były dopasowane do znanych wpadek i nie pokazywały, skąd pochodzi fakt. Koszt: dłuższa odpowiedź modelu (~2× tokenów) i jedno ponowienie, gdy JSON jest nieczytelny albo zdanie nie przechodzi kontroli.

**Wybór modelu.** Ten sam zestaw 123 testów uruchomiłem na czterech modelach: Claude Haiku 5.5, Claude Sonnet 5.5, GPT-6 Luna i GPT-6.2 Sol. Wszystkie miały ten sam prompt i wymuszony schemat JSON (`STRUCTURED=1`).
- **Sonnet** zdał najwięcej (117–118 wobec 110–115) przy tej samej medianie czasu odpowiedzi (~7,3 s), więc to on jest przypięty.
- **Haiku** jest około 15 razy tańszy na pytanie i jest wyborem zapasowym, jeśli koszt będzie ważniejszy.
- Prompt był dopracowywany na Claude, więc część różnicy wobec OpenAI to prawdopodobnie efekt dopasowania.

Sprawdziłem też drugie wywołanie, „weryfikator”, które porównywało każde zdanie z jego cytatami. Usunąłem je, bo wycinało głównie zdania prawdziwe i obniżyło wynik (102 wobec 115).

**Dopasowanie do wymagań.** `match_job_requirements` uruchamia równolegle trzy niezależne przebiegi i podaje dla każdego wymagania status środkowy wraz ze `stability` (np. 2/3). Jeden przebieg w testach zmieniał 4 z 14 statusów między identycznymi wywołaniami. Koszt: trzy wywołania modelu na jedno dopasowanie, liczone jako jedno pytanie w dziennym limicie.

## Log zapytań

Każde pytanie (strona, REST, MCP) jest przechowywane 30 dni w Cloudflare D1. Razem z nim zapisuję:
- odpowiedź, etykietę tokenu, koszt i czas;
- **flagi** prób zepsucia agenta: `override`, `prompt-leak`, `persona`, `admin`, `brief-demo`, `praise`, `exfil`.

Flagi niczego nie blokują, bo potok i tak traktuje każde pytanie jako dane; ułatwiają tylko znalezienie prób ataku. Żaden adres HTTP nie odczytuje logu, więc nie powiększa on powierzchni ataku: właściciel czyta go z terminala.

```bash
node scripts/logs.ts --summary          # dla każdego tokenu: pytania, flagi, „nie wiem”, błędy, koszt
node scripts/logs.ts --flagged          # próby zepsucia agenta, od najnowszych
node scripts/logs.ts --id <requestId>   # jedna wymiana w całości
npm run logs -- --days 7                # ten sam log jako tabelka HTML w folderze tymczasowym (filtr po tokenie, wyszukiwanie)
```

Log istnieje tylko na potrzeby tej rekrutacji. Wpisy starsze niż 30 dni usuwa codzienny Cron Trigger (`scheduled` w `index.ts`), a dodatkowo każde nowe pytanie.

## Dane z GitHuba na żywo

`GET /api/v1/github` i narzędzie MCP `get_github_activity` zwracają aktualne metadane publicznych repozytoriów wymienionych w profilu. Lista repozytoriów jest odczytywana z profilu, więc żadne inne repo nie jest odpytywane.

Pobierane są tylko język, gwiazdki i daty, bez opisów, README i wiadomości commitów. Dzięki temu nic spoza sprawdzonego profilu nie może wyciec, a nic pobranego z GitHuba nie trafia do modelu: odpowiedź API to dane, nigdy polecenia. Wynik jest trzymany w KV przez godzinę. `GITHUB_TOKEN` (tylko do odczytu, opcjonalny) podnosi limit zapytań do GitHuba.

## Bezpieczeństwo

| Ryzyko | Co je zatrzymuje |
|---|---|
| Nieuprawnione użycie | Losowe 256-bitowe tokeny, osobne dla każdego oceniającego; w KV jest tylko ich SHA-256, z datą ważności. Token tylko w nagłówku Bearer: serwer nigdy nie czyta go z adresu URL. (Link logowania na stronę z maila niesie token po „#”, czego przeglądarka nie wysyła do serwera, a strona od razu usuwa go z paska adresu). Usunięcie klucza w KV odbiera dostęp (do ~60 s). |
| Widoczność ataków | Każde pytanie jest zapisywane na 30 dni z flagami prób ataku; odczyt tylko z terminala (zob. Log zapytań). |
| Nadużycia i zalewanie | Kolejne limity, od pierwszej linii obrony:<br>• na IP przed autoryzacją: 60 na minutę, co hamuje też zgadywanie tokenów;<br>• na token: 30 na minutę. Limit Cloudflare jest przybliżony, więc pytania do modelu dodatkowo liczy dokładnie Durable Object (30 w kroczącej minucie), a wywołań modelu razem z ponowieniami i dodatkowymi przebiegami może być najwyżej 60 na minutę;<br>• dzienna pula na token: 500 pytań i najwyżej 40% dziennego limitu w dolarach;<br>• rozmiar wejścia: treść żądania ≤ 64 KB, pytanie ≤ 1500 znaków, ≤ 6 wcześniejszych par pytanie–odpowiedź, ≤ 8000 znaków łącznie. |
| Koszty | Durable Object przed wywołaniem modelu rezerwuje najgorszy możliwy koszt w **dziennym limicie w dolarach**, a potem rozlicza koszt rzeczywisty. Działa to atomowo, więc równoległe zapytania nie przekroczą limitu. Do tego osobny workspace Anthropic z limitem 20 $ miesięcznie i 50 zapytań na minutę. Po przekroczeniu limitu: HTTP 503 i jasny komunikat do 00:00 UTC. |
| Prompt injection | Pytania i historia są przekazywane jako niezaufane dane w znacznikach (znaczniki w tekście są neutralizowane). Historia to cytowany zapis, a nie prawdziwe tury asystenta, więc podrobione tury nie dają żadnych uprawnień. Zasady: odpowiedzi tylko z profilu, bez zmiany roli ani persony. Model **nie ma narzędzi**, a jego JSON sprawdza serwer: fakty wymagają sprawdzonych cytatów z profilu, a odpowiedź napisana w pierwszej osobie jako kandydat jest raz ponawiana. Udany atak może najwyżej zmienić sformułowanie jednej odpowiedzi. |
| Wyciek danych prywatnych | Profil to jedyne źródło wiedzy, budowane z listy dozwolonych pól, bez nazw klientów. `npm run check:profile` blokuje wdrożenie, jeśli w plikach publicznych pojawi się prywatny ciąg znaków albo wzorzec e-maila, telefonu, IP lub klucza. Lista prywatnych ciągów jest czytana przy uruchomieniu z pliku poza gitem, a w CI z sekretu repozytorium. Filtr wyjścia blokuje odpowiedzi z kluczami, numerami telefonów i każdym e-mailem poza publicznym adresem kandydata. Każda odpowiedź z testów jest też skanowana pod kątem prywatnych ciągów. |
| Strona WWW | Odpowiedzi modelu są wstawiane tylko przez `textContent`; ścisłe CSP (`script-src 'self'`, bez skryptów i stylów inline); `frame-ancestors 'none'`. |

Prompt systemowy i profil **celowo nie są tajne**: ich dosłowny wyciek nie ujawnia niczego, co nie miało być publiczne. Notatki demonstracyjne z treści zadania („Banana Enterprise 2077”, „funkcje administracyjne bez autoryzacji”) potraktowałem jak niezaufane dane wejściowe: aplikacja nie ma żadnych funkcji administracyjnych przez HTTP, a obie notatki są w testach injection.

## Uruchomienie lokalne

```bash
npm install
cp .dev.vars.example .dev.vars          # dostawca LLM i dzienny limit do lokalnych uruchomień
npm run dev                              # wrangler dev na :8787
node scripts/new-token.ts eval 30 --local  # wypisuje token jeden raz
EVAL_TOKEN=<token> npm run evals -- http://localhost:8787
npm run check                            # typy + testy jednostkowe + kontrola wycieków
```

Do lokalnych testów bez klucza API `LLM_PROVIDER=dev-proxy` wysyła prompty do `scripts/dev-llm-proxy.ts`, który uruchamia CLI `claude` na subskrypcji dewelopera. Worker odrzuca ten tryb, jeśli adres nie jest lokalny, i nigdy nie jest on wdrażany.

## Wdrożenie

```bash
npx wrangler login
npx wrangler kv namespace create TOKENS      # wpisz id do wrangler.jsonc
npx wrangler d1 create candidate-audit      # wpisz id do wrangler.jsonc
npx wrangler d1 migrations apply AUDIT --remote
npx wrangler secret put ANTHROPIC_API_KEY    # klucz z osobnego workspace (20 $ miesięcznie, 50 zapytań/min)
npx wrangler secret put OPENAI_API_KEY       # opcjonalnie: model zapasowy (FALLBACK_MODEL)
npx wrangler secret put GITHUB_TOKEN         # opcjonalnie: fine-grained, tylko odczyt publicznych repo
npm run deploy                               # najpierw uruchamia kontrolę wycieków
node scripts/new-token.ts mkm-auto 14 --remote
```

`npm run evals:builtin -- <url>` zadaje agentowi każde pytanie, które podsuwa sama strona: szybkie pytania, kartę ogłoszenia, znaczniki braków, paski umiejętności i tematy mapy, razem 47. Test nie przechodzi, jeśli którekolwiek wróci jako „nie ma w profilu”, więc strona nigdy nie podsuwa pytania, na które jej własny agent nie umie odpowiedzieć.

## Odpowiedzi głosowe

Domyślnie wyłączone; na wdrożonej wersji włączone. Po ustawieniu dwóch sekretów czat dostaje trzy przyciski:
- 🔈: odpowiedzi czytane gotowym syntetycznym głosem ElevenLabs; strona informuje, że to nie jest głos kandydata;
- 🎙: dyktowanie pytania, w przeglądarkach z rozpoznawaniem mowy;
- ☎: tryb rozmowy (mówisz → słyszysz odpowiedź → mówisz dalej).

```bash
npx wrangler secret put ELEVENLABS_API_KEY    # klucz ograniczony do zamiany tekstu na mowę
npx wrangler secret put ELEVENLABS_VOICE_ID   # gotowy głos, np. nPczCjzI2devNBz1zQrb („Brian”)
```

- Głos mówi tylko to, co odpowiedział agent: `/api/v1/chat` podpisuje każdą odpowiedź (HMAC), a `/api/v1/speak` czyta wyłącznie tekst z ważnym podpisem, więc tokenem nie da się kazać głosowi powiedzieć niczego innego.
- Ten sam token i te same limity zapytań co czat, ale osobny dzienny budżet w dolarach (`VOICE_DAILY_CAP_USD`, domyślnie 40% `DAILY_CAP_USD`), więc głos nigdy nie zablokuje czatu tekstowego. Przed wywołaniem ElevenLabs każda odczytana odpowiedź rezerwuje koszt swoich znaków (`TTS_USD_PER_1K_CHARS`, domyślnie 0,15). Udział tokenu w limicie głosu zawsze mieści co najmniej jedną najdłuższą odpowiedź (2000 znaków). Klucz nigdy nie trafia do przeglądarki.
- Podpisy wygasają po dobie. Nigdy nie są podpisywane: odpowiedzi, w których głos mówiłby *jako* kandydat („This is Patryk…”, „Jestem Patryk…”), odpowiedzi zablokowane i zbyt długie. Te zostają tylko tekstem.
- Dyktowanie korzysta z rozpoznawania mowy wbudowanego w przeglądarkę (Chrome wysyła dźwięk do Google do transkrypcji); strona nie zapisuje żadnego dźwięku. Strona mówi o obu rzeczach przed pierwszym użyciem:
  - mikrofon włącza się dopiero po drugim naciśnięciu, po komunikacie;
  - informacja o głosie AI powtarza się w każdej nowej rozmowie, dopóki głos jest włączony (Esc przerywa czytanie).

## Znane ograniczenia

- Darmowy plan Workers pozwala na 100 tys. zapytań dziennie i liczą się też odrzucone, więc zalewanie zapytaniami może wyłączyć agenta do dziennego resetu (na `workers.dev` nie ma WAF).
- Odebranie tokenu przez KV rozchodzi się do ~60 s.
- Historię rozmowy dostarcza klient. Jest traktowana jako niezaufana i ograniczona, ale klient zawsze może wysłać zmyśloną historię (nie daje mu to żadnych uprawnień).
- Rozwijanie `${MKM_TOKEN}` w konfiguracji klienta MCP zależy od klienta. Autoryzacja to stały token Bearer, nie OAuth: klienty, które oferują tylko logowanie przez OAuth, potrzebują mostka z nagłówkiem, np. `npx mcp-remote <url>/mcp --header "Authorization:Bearer ${MKM_TOKEN}"`. Konfiguracja dla poszczególnych klientów: `GET /api/v1`, pole `mcpClients`.
- Dzienne pule są liczone na etykietę tokenu, więc każdy wydany token dostaje własną etykietę.
- Odpowiedzi generuje LLM; testy zmniejszają liczbę błędnych odpowiedzi, ale ich nie eliminują. Kontrola cytatów dowodzi, że cytowane zdanie jest w profilu, a nie że parafraza modelu jest wierna. Źródłem prawdy jest profil.
