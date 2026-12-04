# Wdrożenie BudgetWallet2

Układ taki sam jak w AfterTab:

```
przeglądarka ──► https://budgetwallet.ambrodev.pl       Azure Static Web Apps (frontend, React)
            └──► https://budgetwallet-api.ambrodev.pl   Cloudflare ─tunel─► Mikrus (Docker):
                                                          nginx edge → API (.NET 10) → PostgreSQL 17
```

- Merge do `main` → GitHub Actions wdraża to, co się zmieniło: `src/web/**` → Azure, backend → Mikrus.
- Na Mikrusie nie otwieramy żadnych portów. Kontener `cloudflared` łączy się z Cloudflare na zewnątrz.
- Sekrety są tylko w: GitHub (Settings → Secrets), pliku `deploy/vps/.env` na Mikrusie (poza repo) i u Ciebie lokalnie w `dotnet user-secrets`.

## Dlaczego obie domeny muszą być pod ambrodev.pl

Sesja trzyma refresh token w ciasteczku `SameSite=Strict`. Przeglądarka wyśle je do API tylko wtedy, gdy frontend
i API są w tej samej domenie nadrzędnej (`*.ambrodev.pl`). Na adresie `*.azurestaticapps.net` logowanie nie
przetrwa odświeżenia strony. Dlatego frontend dostaje własną domenę w Azure.

Używamy subdomen pierwszego poziomu (`budgetwallet-api.ambrodev.pl`, nie `api.budgetwallet.ambrodev.pl`), bo darmowy
certyfikat Cloudflare obejmuje tylko `*.ambrodev.pl`.

---

## Krok 1. Repozytorium na GitHubie

1. Na github.com utwórz **puste** publiczne repo `RobertAmbroziak/BudgetWallet2` (bez README, bez .gitignore).
2. Lokalnie (ten folder):
   ```powershell
   git remote add origin https://github.com/RobertAmbroziak/BudgetWallet2.git
   git push -u origin main
   ```
3. Settings → Branches: opcjonalnie ochrona `main` (wymagane PR i zielone CI).

## Krok 2. Cloudflare: tunel dla API

Warunek: strefa DNS `ambrodev.pl` jest w Cloudflare (tak jak dla AfterTab).

1. Cloudflare → Zero Trust → Networks → **Tunnels** → Create tunnel → Cloudflared → nazwa `budgetwallet2-api`.
2. Skopiuj **token** konektora (długi ciąg po `--token`). Trafi do `.env` na Mikrusie.
3. Public Hostname: subdomena `budgetwallet-api`, domena `ambrodev.pl`, Service: `HTTP` → `api-edge:8080`.

To osobny tunel od AfterTab (kontener z AfterTab nie widzi sieci BudgetWallet2).

## Krok 3. Mikrus: pierwszy start backendu

Zaloguj się po SSH na Mikrusa:

```sh
cd ~                                   # albo katalog, w którym trzymasz AfterTab
git clone https://github.com/RobertAmbroziak/BudgetWallet2.git budgetwallet2
cd budgetwallet2/deploy/vps
cp .env.example .env
openssl rand -hex 32                   # uruchom 3 razy: DB_OWNER_PASSWORD, DB_APP_PASSWORD, JWT_KEY
nano .env                              # wpisz hasła, token tunelu, SMTP, Google/Facebook
chmod 600 .env

docker compose config --quiet
docker compose up -d --build           # pierwszy build .NET trwa kilka minut
docker compose ps -a
docker compose logs --tail=100 migrate api
```

Sprawdź: `https://budgetwallet-api.ambrodev.pl/api/health` → `{"status":"ok"}`.

Uwagi:
- `migrate` powinien skończyć się kodem 0 i wypisać `Migrations applied.`. To pierwsze uruchomienie migracji
  PostgreSQL na prawdziwej bazie. Gdyby się wywaliły, wklej mi log.
- Pamięć: stos BudgetWallet2 zajmuje ok. 250–350 MB (Postgres + .NET). Sprawdź `free -m`, czy Mikrus to zmieści
  obok AfterTab.
- Nigdy nie rób `docker compose down -v`: `-v` kasuje bazę i klucze Data Protection.

### Poczta (kontakt@ambrodev.pl)

W `.env`: `SMTP_HOST`, `SMTP_PORT` (587 z STARTTLS albo 465 z SSL → wtedy `SMTP_STARTTLS=false`),
`SMTP_USER` (zwykle pełny adres), `SMTP_PASSWORD`, `SMTP_FROM=kontakt@ambrodev.pl`. Dane serwera SMTP znajdziesz
w panelu poczty Mikrusa. Jeśli AfterTab już wysyła maile, możesz użyć tych samych wartości co w jego `.env`.

## Krok 4. Azure: Static Web App dla frontendu

1. Azure Portal → Create → **Static Web App**: plan **Free**, nazwa `budgetwallet2`, region Europe,
   Deployment source: **Other** (wdrażamy z naszego workflow, nie z kreatora).
2. Po utworzeniu: Overview → **Manage deployment token** → skopiuj.
3. Custom domains → Add → `budgetwallet.ambrodev.pl` → Azure poda rekord CNAME.
   W Cloudflare DNS dodaj `CNAME budgetwallet → <nazwa>.azurestaticapps.net` z **szarą chmurką (DNS only)**,
   inaczej walidacja domeny w Azure się nie uda.

## Krok 5. GitHub: sekrety i zmienne

Repo → Settings → Secrets and variables → Actions.

**Secrets**

| Nazwa | Wartość |
|---|---|
| `AZURE_STATIC_WEB_APPS_API_TOKEN` | token z kroku 4 (nowy, nie ten z AfterTab) |
| `VPS_SSH_PRIVATE_KEY` | ten sam klucz prywatny co w AfterTab (albo nowy, dopisany do `~/.ssh/authorized_keys` na Mikrusie) |
| `VPS_SSH_KNOWN_HOSTS` | ta sama wartość co w AfterTab (`ssh-keyscan -p <port> <host>`) |

Sekretów z repo AfterTab nie da się odczytać ani skopiować. Trzeba je wkleić jeszcze raz z własnych notatek
albo wygenerować nowe.

**Variables**

| Nazwa | Wartość |
|---|---|
| `VITE_API_BASE_URL` | `https://budgetwallet-api.ambrodev.pl` |
| `VITE_OPERATOR_NAME` | administrator danych na stronach prawnych (ta sama wartość co w zmiennych repo AfterTab) |
| `VITE_CONTACT_EMAIL` | adres kontaktowy, np. `kontakt@ambrodev.pl` (jak w AfterTab) |
| `VPS_SSH_HOST`, `VPS_SSH_PORT`, `VPS_SSH_USER` | jak w AfterTab |
| `VPS_APP_PATH` | ścieżka klonu z kroku 3, np. `/root/budgetwallet2` |

Potem Actions → *Deploy frontend…* → Run workflow → wpisz `deploy` (pierwsze wdrożenie ręcznie).

## Krok 6. Google i Facebook

Strony prawne (wymagane przez Google i Meta do publikacji aplikacji):

- polityka prywatności: `https://budgetwallet.ambrodev.pl/privacy.html`
- regulamin: `https://budgetwallet.ambrodev.pl/terms.html`
- usuwanie danych: `https://budgetwallet.ambrodev.pl/data-deletion.html`

**Google Cloud Console**

1. Credentials → klient OAuth → Authorized redirect URIs: `https://budgetwallet-api.ambrodev.pl/signin-google`.
2. Google Auth Platform → **Branding**: strona główna `https://budgetwallet.ambrodev.pl`, polityka prywatności i regulamin
   (adresy wyżej), autoryzowana domena `ambrodev.pl`, e-mail pomocy i kontaktowy dewelopera.
3. **Odbiorcy (Audience)** → Opublikuj aplikację.

**Meta for Developers (Facebook)**

1. Facebook Login → Settings → Valid OAuth Redirect URIs: `https://budgetwallet-api.ambrodev.pl/signin-facebook`.
2. App settings → Basic: App domains `ambrodev.pl`, Privacy Policy URL i Terms of Service URL (adresy wyżej),
   **User data deletion** → *Data deletion instructions URL*: `https://budgetwallet.ambrodev.pl/data-deletion.html`.
3. Przełącz aplikację w tryb **Live**.

Identyfikatory i sekrety wpisz do `.env` na Mikrusie (`GOOGLE_*`, `FACEBOOK_*`) i zrestartuj: `docker compose up -d`.

## Kolejne wdrożenia

Pracujesz na gałęzi → PR (CI buduje API i frontend) → merge do `main` → automatyczny deploy.
Backend: workflow loguje się po SSH, robi `git pull` i `docker compose up -d --build`. Migracje uruchamiają się
same przed startem API.

## Kopie zapasowe

Codzienna kopia bazy o 3:30 z 14-dniową rotacją (polityka prywatności opisuje właśnie ten okres). Raz na Mikrusie:

```sh
cd /opt/budgetwallet2/deploy/vps
chmod +x backup.sh && ./backup.sh && ls -l /opt/budgetwallet2-backups
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/budgetwallet2/deploy/vps/backup.sh") | crontab -
```

Kopie leżą na tym samym serwerze. Od czasu do czasu pobierz najnowszą na własny dysk
(`scp -P 10173 root@larry173.mikrus.xyz:/opt/budgetwallet2-backups/bw2-RRRR-MM-DD.sql.gz .`).
