<img src="assets/icon.svg" width="64" height="64" alt="">

# Agent rekrutacyjny kandydata

Agent AI, który odpowiada rekruterom i ich agentom AI na pytania o jednego kandydata: doświadczenie, projekty, umiejętności i **ograniczenia**. Odpowiada wyłącznie na podstawie sprawdzonego profilu i każdą odpowiedź opiera na dosłownych cytatach, które serwer odnajduje w profilu (liczby i poziomy umiejętności muszą w nich stać). Gdy czegoś w profilu nie ma, mówi jedno stałe zdanie: *„Nie mam tej informacji – proszę zapytać bezpośrednio kandydata.”*

- **Czat w przeglądarce**: `/` (telefon i komputer, po polsku lub po angielsku; odpowiedzi można odsłuchać syntetycznym głosem AI, a pytanie podyktować; CV do pobrania w menu „Kontakt”)
- **REST**: `POST /api/v1/chat`, opis API bez tokenu pod `GET /api/v1`
- **MCP** (Streamable HTTP): `POST /mcp`, osiem narzędzi, m.in. `ask_candidate`, `match_job_requirements`, `get_github_activity`

<!-- EVALS:START -->
**Testy:** 2026-12-08 20:45 UTC · 177/180 zaliczonych · mediana czasu odpowiedzi 14,8 s · cel: lokalny wrangler dev (model przez proxy CLI, wolniej niż API). Niezaliczone: `pl-history-aws-premise`, `ratings-list-pl`, `count-places-pl`. Wyniki według kategorii i powody: [`evals/report.md`](evals/report.md).
<!-- EVALS:END -->

| | |
|---|---|
| **Model** | Claude Sonnet 5.5 (`claude-sonnet-5-5`, przypięta wersja), odpowiedź w JSON wymuszonym schematem. Wygrał z Haiku 5.5 i dwoma modelami OpenAI na tych samych testach. Zapasowy dostawca (GPT-6 Luna, te same kontrole) tylko na czas awarii Anthropic, nigdy do obejścia limitu. |
| **Hosting** | Jeden Cloudflare Worker (darmowy plan): KV na hashe tokenów, Durable Object na licznik kosztów, D1 na log zapytań. |
| **Wiedza** | Tylko `profile/profile.md` (~12 tys. tokenów), sprawdzony, bez nazw klientów. Bez RAG, model nie ma narzędzi. Pytania po polsku dostają te same zasady napisane po polsku (`src/prompt-pl.ts`). |
| **Koszt miesięczny** | ~0,005 $ za pytanie przy ciepłym cache promptu (zmierzone), do ~0,04 $ bez cache. 14 dni oceny: **1–5 $**. Limity: 5 $ dziennie w Workerze (najwyżej 40% na jeden token) oraz osobny workspace Anthropic z limitem 20 $ miesięcznie i 50 zapytań na minutę. Głos (ElevenLabs): osobny dzienny limit, domyślnie 40% limitu dziennego. |

## Bezpieczeństwo

- **Dostęp:** 256-bitowe tokeny, osobne dla każdego oceniającego. W bazie jest tylko ich hash SHA-256 z datą ważności. Token podaje się wyłącznie w nagłówku Bearer. Nie ma żadnych endpointów administracyjnych.
- **Nadużycia i koszty:** limity na IP i na token (pytania liczone dokładnie, 30 na minutę; wywołania modelu razem z ponowieniami, 60 na minutę), limity długości wejścia, dzienna pula na token. Budżet w dolarach jest rezerwowany atomowo *przed* każdym wywołaniem modelu.
- **Prompt injection:** pytania i historia rozmowy to niezaufane dane, oddzielone od instrukcji, a model nie ma narzędzi. Odpowiedź bez cytatu odnalezionego w profilu zamienia się w „nie wiem”. Zdanie, którego liczby albo poziomu umiejętności nie ma w cytatach, jest usuwane. Model dostaje wtedy jedno ponowienie, a to, czego nadal nic nie potwierdza, trafia na listę „nie wiem”. To dowodzi, skąd pochodzi fakt, ale nie tego, że każda parafraza jest wierna. Tę stronę sprawdzają testy injection i testy faktów.
- **Dane prywatne:** kontrola wycieków blokuje prywatne ciągi znaków w plikach publicznych i w odpowiedziach z testów. Filtr wyjścia blokuje klucze, numery telefonów i każdy e-mail poza publicznym adresem kandydata.
- **Wgląd:** pytania są zapisywane w D1 na 30 dni (codzienny Cron usuwa starsze wpisy, strona o tym informuje), z flagami prób ataku. Odczyt tylko z terminala właściciela: `npm run logs` (tabelka HTML) albo `node scripts/logs.ts --flagged`.

## Kluczowe decyzje

| Decyzja | Odrzucona alternatywa | Dlaczego |
|---|---|---|
| Cały sprawdzony profil (~12 tys. tokenów) w prompcie systemowym z cache | RAG na bazie wektorowej | Przy tym rozmiarze wyszukiwanie dokłada usługę i powierzchnię ataku, a odpowiedzi nie są lepsze. |
| Model zwraca JSON: części pytania, status każdej z nich, dosłowne cytaty | Odpowiedzi wolnym tekstem | Serwer może sprawdzić każdy cytat w profilu i sam, raz, stałymi słowami napisać zdanie „nie wiem”. |
| Trzy ogólne kontrole zdań (`src/checks.ts`): liczby i daty, poziomy umiejętności 1–5 oraz zdania „nie robił” muszą stać w cytowanych liniach profilu | Osobna reguła na każdą wpadkę znalezioną w przeglądach (moduł urósł do 785 linii) | Reguły pod znane wpadki się nie uogólniają. Ogólne kontrole bywają ostrzejsze, niż trzeba (zbędne „nie wiem”), ale nie przepuszczą liczby, której nie ma w profilu. |
| Claude Sonnet 5.5, przypięta wersja; drugi dostawca tylko na czas awarii Anthropic | Haiku 5.5 (tańszy), dwa modele OpenAI | Wybrany na tych samych testach; zapasowy dostawca nigdy nie omija limitu. |
| Jeden Cloudflare Worker: KV (hashe tokenów), Durable Object (licznik kosztów), D1 (log) | VPS albo osobny backend | Darmowy plan, nic do utrzymania, a limit kosztów działa atomowo. |
| Tokeny dla każdego oceniającego osobno, przekazane jednorazowym linkiem; brak endpointów admina | Wspólne hasło, OAuth | Każdy dostęp można odebrać osobno i nikt nie zakłada konta. OAuth dla klientów MCP jest na liście dalszych kroków. |
| REST i MCP na tym samym potoku co czat | Osobne API dla agentów | Agent MKM i czat dostają te same odpowiedzi, limity i logi. |
| Domyślnie polski (pytanie bez angielskiego słowa jest po polsku); trzeci język dostaje odpowiedź po angielsku | Język z ustawień przeglądarki | Rekruterzy piszą po polsku, często bez polskich znaków; krótkie pola formularza („Lokalizacja?”) nie mogą przełączać na angielski. |
| Testy jako bramka jakości: 180 przypadków, w tym injection, błędne założenia i podrobiona historia; raport ma odcisk kodu (CI nie przejdzie z nieaktualnym raportem) | Ręczne sprawdzanie wyrywkowe | Każdą zmianę mierzę na tych samych pytaniach. |
| Głos (ElevenLabs) czyta tylko odpowiedzi podpisane przez serwer, z osobnym dziennym budżetem | Endpoint zamiany dowolnego tekstu na mowę | Tokenem nie da się kazać głosowi powiedzieć niczego innego, a koszty głosu nigdy nie zablokują czatu. |

## Czas pracy

Mój własny czas pracy: około **12 h** w ciągu 5 dni, policzone z historii rozmów z agentem kodującym (sesje z przerwami do 20 minut). To więcej niż 3–5 h z treści zadania; większość nadwyżki poszła na rundy testów i poprawek.

| Etap | Czas (podział szacunkowy) |
|---|---|
| Projekt: wymagania → architektura, zabezpieczenia i limity kosztów, plan po przeglądzie | ~2 h |
| Profil: odpowiedzi na ankietę, decyzje, co jest publiczne | ~2,5 h |
| Budowa: kierowanie agentem kodującym (Claude Code), przegląd zmian, decyzje | ~3,5 h |
| Rundy testów: czytanie wyników testów i przeglądów, decyzje, co poprawić, a co zostawić | ~4 h |

Między tymi decyzjami agent kodujący sam uruchamiał budowanie, testy i rundy przeglądów; tego czasu maszyny nie liczę.

## Uruchomienie i sprawdzenie

```bash
npm install && cp .dev.vars.example .dev.vars
npm run dev                                    # http://localhost:8787
npm run typecheck && npm test                  # dla każdego: typy i testy jednostkowe
EVAL_TOKEN=<token> npm run evals -- <url>      # 180 testów end-to-end (160 pytań, 19 sprawdzeń HTTP/MCP, 1 seria pod limit zapytań)
npm run evals:verify                           # raport zgadza się z obecnymi przypadkami, profilem, promptami i kontrolami (CI)
```

Wdrożenie, narzędzia MCP, architektura, wszystkie zabezpieczenia, tryb głosowy: [`docs/DETAILS.md`](docs/DETAILS.md). Przewodnik po kodzie: [`docs/CODE-TOUR.md`](docs/CODE-TOUR.md).

## Dalsze kroki

- Złagodzić kontrole tam, gdzie testy pokazują nadmierną ostrość: kontrast „nie X, jego rola to Y”, liczby zebrane z kilku cytowanych wpisów.
- Sprawdzanie wierności zdań z mocnymi czasownikami („prowadził”, „zaprojektował”), wąsko: ogólny weryfikator obniżył wynik testów.
- OAuth dla klientów MCP, które nie mogą wysłać stałego nagłówka.
- Panel nad logiem zapytań, gdy będzie go czytać więcej niż jedna osoba.
