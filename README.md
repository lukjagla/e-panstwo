# e-Państwo na żywo

Niezależny monitor KSeF, P1, mObywatela, login.gov.pl, ePUAP, ZUS i innych. Cloudflare Worker + D1 + Browser Run.

## Wdrożenie

```bash
pnpm install
pnpm run deploy
```

Bazę D1 zakłada wrangler, tabele tworzy Worker. Pierwsze dane pojawiają się po kilku minutach, bo Cloudflare rozsyła harmonogram do 15 minut.

Z GitHuba: Cloudflare → Workers → Create → Import a repository, polecenie wdrożenia `pnpm run deploy`.

- Alerty mailowe: `MAIL_TO` i `send_email` w `wrangler.jsonc`. Mail przychodzi na początku i na końcu awarii. Maile idą przez kolejkę (tabela `wysylka`), nieudane wracają do niej przez 3 godziny. Ostatni błąd jest w tabeli `meta`, klucz `mail_blad`.
- Zapisy klientów: `ZAPISY` w `wrangler.jsonc` („test” albo „otwarte”), strona `/powiadomienia`. Mail do obcych adresów wymaga planu Workers Paid.
- Dodatkowo webhook: `npx wrangler secret put WEBHOOK_URL` (n8n, Slack).
- Adres: https://status.setluk.pl (`routes` w `wrangler.jsonc`), zapasowo e-panstwo.lukjagla.workers.dev.
- Robot logowania: `ROBOT_CO_MIN` w `wrangler.jsonc`. Darmowy plan daje 10 minut przeglądarki dziennie.
- Usługi, ścieżki robota i miejsca na mapie: `src/uslugi.json`.

## Podstrony dla wyszukiwarek

`src/strony.ts` tworzy `/czy-dziala/…`, spis `/czy-dziala` i `/sitemap.xml`. Porady prawne były sprawdzane 31.12.2026, przeglądaj je co jakiś czas. Lista linków w `public/index.html` (`#czy`) i mapa `STR` są wpisane na stałe: po dodaniu podstrony uzupełnij je.

## Typy usług w `src/uslugi.json`

- `http`: strona z właściwym tekstem (`tekst`). `kody` to odpowiedzi zdrowego API dla kogoś bez klucza, np. 401.
- `api`: odpowiedź JSON z polem `pole`. `tls`: serwer przyjmuje połączenia.
- `wiele`: kilka serwerów tej samej usługi (`adresy`), np. oddziały NFZ. Awaria, gdy milczą wszystkie. Gdy milczy część, żółty stan po 3 pomiarach z rzędu.
- `operator`: oficjalne strony stanu Statuspage (`zrodla`), np. BLIK u PayU i Autopay. Awaria, gdy zgłaszają ją wszyscy.
- Nowy adres sprawdź najpierw z Warszawy: wpisz do tabeli `meta` klucz `proba` z listą `[{"id":"x","url":"https://…"}]`. Wynik po minucie jest pod kluczem `proba_wynik`.

## Zasady pomiaru

- Dwa punkty: węzeł Cloudflare najbliżej Warszawy (`placement`) mierzy wszystko, a czego nie dosięgnie, sprawdza węzeł harmonogramu. Skuteczność obu jest w tabeli `meta`, klucz `proby`.
- Awaria po 2 błędach z rzędu zwróconych przez serwer albo po 3 pomiarach bez odpowiedzi z obu punktów. Gdy punkt w Warszawie nie działa, cisza daje „Brak danych”, a nie awarię. Gdy zawodzi łącze Workera, nic nie zapisujemy.
- Usługa, której z sieci Cloudflare nigdy nie udało się otworzyć, ma stan „Brak danych”, a nie awarię. Robot chodzi z Warszawy i ogłasza awarię dopiero po trzech utknięciach z rzędu (około 10 minut). Ostatni przebieg: tabela `meta`, klucz `robot_log`.
- Robot nie wpisuje haseł. Adresów osób zgłaszających nie zapisujemy, tylko skrót kasowany po godzinie.

## Praca lokalna

```bash
pnpm dev    # http://localhost:8787
curl "http://localhost:8787/__scheduled?cron=*+*+*+*+*"    # wymuś pomiar
```
