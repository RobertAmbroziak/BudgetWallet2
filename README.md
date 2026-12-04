# BudgetWallet 2

Domowy budżet jako aplikacja PWA: działa na telefonie (instalacja na ekranie głównym) i na komputerze.
Na tym etapie gotowe jest **logowanie i konto użytkownika**. Moduły budżetowe (konta, wydatki, budżety, statystyki) będą dodawane na tym fundamencie.

## Co już działa

- Rejestracja emailem i hasłem, z **potwierdzeniem adresu** (link ważny 24 h).
- Logowanie emailem lub nazwą użytkownika i hasłem; blokada konta po 5 nieudanych próbach.
- **Reset hasła** linkiem z emaila (jednorazowy, po resecie wylogowanie wszystkich sesji).
- **Logowanie przez Google i Facebook** (flow po stronie backendu, bez sekretów w przeglądarce).
- Zmiana nazwy wyświetlanej i zmiana hasła; ustawienie hasła dla kont z logowaniem zewnętrznym.
- Sesja: krótki token dostępu (15 min) w pamięci + rotowany **refresh token w httpOnly cookie**. Wykrywanie ponownego użycia starego tokenu (unieważnia wszystkie sesje użytkownika).
- Ikona konta w prawym górnym rogu (pokazuje zalogowanego użytkownika) z panelem: Aplikacja, Profil, Instrukcja, Wyloguj.
- Instrukcja dostępna z panelu konta.
- PWA: manifest, instalacja, service worker (cache tylko powłoki aplikacji, nigdy odpowiedzi API).
- Asystent AI przez MCP (ChatGPT, Claude, Claude Code): wydatki z rozmowy i paragonów, OAuth i tokeny (sekcja niżej).

## Struktura

```
BudgetWallet2.slnx
src/
  Api/                         ASP.NET Core (.NET 10): endpointy /api/auth, konfiguracja, e-mail
  Data/                        EF Core: DbContext, encje, wybór providera (SQL Server / PostgreSQL)
  Migrations.SqlServer/        migracje EF dla SQL Server
  Migrations.PostgreSql/       migracje EF dla PostgreSQL
  web/                         React + Vite + TypeScript (PWA), bez MUI, własny design system
```

Dwa osobne projekty migracji są celowe: EF Core nie potrafi trzymać migracji dla obu baz w jednym assembly.

## Wymagania

- .NET SDK 10
- Node.js 20+ (testowane na 22)
- SQL Server (LocalDB, Express) **albo** PostgreSQL 14+

## Uruchomienie lokalnie

### 1. Baza i migracje

Ten sam kod działa z obiema bazami. Wybór przez zmienną `Database__Provider`.

```powershell
# SQL Server (LocalDB)
$env:Database__Provider = "SqlServer"
$env:ConnectionStrings__Default = "Server=(localdb)\MSSQLLocalDB;Database=BudgetWallet2Dev;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"

# albo PostgreSQL
$env:Database__Provider = "PostgreSql"
$env:ConnectionStrings__Default = "Host=localhost;Port=5432;Database=budgetwallet2;Username=postgres;Password=TWOJE_HASLO"
```

Migracje zastosuj jednym poleceniem (lub ustaw `Database__ApplyMigrationsOnStartup=true` tylko lokalnie):

```powershell
dotnet ef database update --project src/Migrations.SqlServer --startup-project src/Api
# lub dla PostgreSQL
dotnet ef database update --project src/Migrations.PostgreSql --startup-project src/Api
```

(Narzędzie: `dotnet tool restore` – wersja w `dotnet-tools.json`.)

### 2. API

```powershell
$env:Jwt__Key = "<losowy ciąg, min. 32 znaki>"   # np. python -c "import secrets;print(secrets.token_urlsafe(48))"
$env:ASPNETCORE_ENVIRONMENT = "Development"
dotnet run --project src/Api --urls http://localhost:5228
```

W trybie Development, gdy SMTP nie jest skonfigurowany, wiadomości (w tym linki do potwierdzenia i resetu) zapisują się jako pliki `.eml` w `src/Api/artifacts/mail/`. Otwórz je w dowolnym kliencie poczty. Folder jest w `.gitignore`, a pliki zawierają jednorazowe linki, więc nie udostępniaj ich.

### Lokalne sekrety (poza repozytorium)

Sekrety (Google, Facebook, SMTP, klucz JWT) trzymaj w **user-secrets** .NET. Są zapisane w profilu Windows (`%APPDATA%\Microsoft\UserSecrets\<id>`), poza repozytorium:

```powershell
dotnet user-secrets set "Jwt:Key" "<losowy ciąg, min. 32 znaki>" --project src/Api
dotnet user-secrets set "Authentication:Google:ClientId" "<client-id>" --project src/Api
dotnet user-secrets set "Authentication:Google:ClientSecret" "<client-secret>" --project src/Api
dotnet user-secrets set "Authentication:Facebook:AppId" "<app-id>" --project src/Api
dotnet user-secrets set "Authentication:Facebook:AppSecret" "<app-secret>" --project src/Api
dotnet user-secrets list --project src/Api     # podgląd (lokalnie)
```

Zmiany wymagają restartu API. Lista zmiennych dla hostingu jest poniżej.

### 3. Frontend

```powershell
cd src/web
npm install
npm run dev          # http://localhost:5173, /api przekierowywane na API (proxy)
```

Dev-server przekazuje `/api` do API, więc ciasteczko odświeżania działa tak samo jak na produkcji (ta sama domena).

## Zmienne środowiskowe

Nic wrażliwego nie jest w repozytorium. Na hostingu ustaw te wartości jako zmienne środowiskowe.
W ASP.NET separatorem zagnieżdżenia jest `__` (np. `Jwt__Key`).

### Backend (API)

| Zmienna | Wymagana | Opis |
|---|---|---|
| `ASPNETCORE_ENVIRONMENT` | tak | `Production` na hostingu |
| `Database__Provider` | tak | `SqlServer` lub `PostgreSql` |
| `ConnectionStrings__Default` | tak | Connection string do wybranej bazy |
| `Database__ApplyMigrationsOnStartup` | nie | `false` na produkcji (migracje w pipeline) |
| `Jwt__Key` | tak | Sekret podpisu tokenów, min. 32 znaki. Zmiana wylogowuje wszystkich |
| `Jwt__Issuer` / `Jwt__Audience` | tak | np. `budgetwallet2-api` / `budgetwallet2-web` |
| `Jwt__AccessTokenMinutes` | nie | domyślnie 15 |
| `Jwt__RefreshTokenDays` | nie | domyślnie 30 |
| `App__FrontendUrl` | tak | Publiczny adres SPA, np. `https://app.example.pl` (bez `/` na końcu) |
| `App__PublicApiUrl` | tak | Publiczny adres API, np. `https://api.example.pl` (adresy zwrotne OAuth) |
| `App__AllowedOrigins` | tak | Dozwolone originy CORS, po przecinku, np. `https://app.example.pl` |
| `Auth__SecureCookies` | nie | `true` (domyślnie). `false` tylko dla `http://localhost` |
| `Proxy__Enabled` | nie | `true`, gdy API stoi za reverse proxy (Azure, Nginx, Docker) |
| `Proxy__KnownProxies__0` | nie | IP zaufanego proxy; nagłówki `X-Forwarded-*` od innych są ignorowane |
| `DataProtection__KeysPath` | tak (Docker) | Katalog na trwałym wolumenie na klucze Data Protection (linki z e-maili) |
| `Email__Smtp__Host` | tak (prod) | Serwer SMTP |
| `Email__Smtp__Port` | nie | domyślnie 587 |
| `Email__Smtp__User` / `Email__Smtp__Password` | tak (prod) | Dane logowania do SMTP |
| `Email__Smtp__FromAddress` | tak (prod) | Adres nadawcy |
| `Email__Smtp__FromName` | nie | domyślnie `BudgetWallet` |
| `Email__Smtp__UseStartTls` | nie | domyślnie `true` |
| `Authentication__Google__ClientId` / `…__ClientSecret` | nie | Bez nich przycisk Google się nie pokazuje |
| `Authentication__Facebook__AppId` / `…__AppSecret` | nie | Bez nich przycisk Facebook się nie pokazuje |

### Frontend (budowanie SPA)

Zmienne `VITE_*` są **wpisywane w pliki podczas builda**, więc muszą być ustawione w środowisku budowania (nie w runtime).

| Zmienna | Opis |
|---|---|
| `VITE_API_BASE_URL` | Adres API, np. `https://api.example.pl`. Puste = ta sama domena (proxy). |

### Konfiguracja dostawców logowania

Adresy zwrotne (dodaj w konsolach dostawców):

- Google: `{App__PublicApiUrl}/signin-google`
- Facebook: `{App__PublicApiUrl}/signin-facebook`

Google: włącz zakres `email` i `profile` w ekranie zgody. Facebook: aplikacja musi mieć uprawnienie `email`.

## Asystent AI (MCP)

API wystawia serwer MCP (Streamable HTTP, bezstanowy) pod `/mcp`. Dzięki temu ChatGPT, Claude, Claude Code albo Codex
mogą dodawać wydatki z rozmowy, z dyktowania albo ze zdjęcia paragonu. Mechanizm jest przeniesiony z AfterTab:
OAuth 2.1 z dynamiczną rejestracją klienta i PKCE S256, zgoda w aplikacji, rotowane refresh tokeny, ręczne tokeny
Bearer oraz idempotentne zapisy (`operationId`).

- Włączenie: `Mcp__Enabled=true` (w `appsettings.Development.json` jest włączone lokalnie). Gdy wyłączone, `/mcp`,
  `/oauth/*` i `/.well-known/*` zwracają 404.
- `Mcp__PublicOrigin`: publiczny origin API, np. `https://api.example.pl`. Lokalnie liczony z żądania; HTTP jest
  dozwolone tylko dla localhost. ChatGPT i Claude w przeglądarce potrzebują publicznego HTTPS (wdrożenie albo tunel).
- Zgoda OAuth: `/oauth/authorize` przekierowuje na `App__FrontendUrl/mcp-zgoda?request=…`, czyli stronę za logowaniem.
- Panel użytkownika: menu konta → **Integracje AI**. Są tam adres serwera, instrukcje dla asystenta, połączone
  aplikacje (odłączanie) i tokeny ręczne (sekret pokazywany raz, w bazie tylko SHA-256).
- Reverse proxy musi przekazywać `/mcp`, `/oauth/` i `/.well-known/` do API razem z nagłówkiem `Authorization`,
  bez buforowania odpowiedzi SSE.
- Limity: 120 żądań/min/IP na `/mcp`, 20 rejestracji klientów/h/IP.

Sesja aplikacji (JWT) nie działa na `/mcp`, a tokeny MCP nie działają na `/api`.

Narzędzia (każde to wąska, jawna czynność):

| Narzędzie | Zakres |
| --- | --- |
| `get_current_user`, `get_user_instructions` | Konto, dzisiejsza data, osobiste zasady asystenta |
| `list_accounts`, `list_categories`, `list_budgets`, `get_budget` | Konta z saldami, kategorie, budżety; status kategorii: limit, progi, wydano, plan do dziś, zostało |
| `list_expenses`, `list_transfers` | Wydatki z podziałami (filtry: budżet, daty, kategoria, konto, tekst), wpłaty i przelewy |
| `preview_expense` | Walidacja i podgląd wydatku z wpływem na budżet, bez zapisu |
| `create_expense`, `update_expense`, `delete_expense` | Zapis, zmiana i usunięcie (miękkie) wydatku |
| `create_transfer` | Wpłata (`deposit`) albo przelew między kontami (`internal`) |
| `create_category`, `clone_budget` | Nowa kategoria, następny budżet z limitami i progami |

Zapisy wymagają zakresu `budgetwallet.write` i nowego `operationId` (UUID). Ponowienie z tym samym ID i tymi samymi
danymi zwraca zapisany wynik bez powtórzenia zmiany. Ten sam ID z innymi danymi jest odrzucany. Błąd walidacji
zwalnia ID, więc można poprawić dane i spróbować ponownie.

Claude Code lokalnie: `claude mcp add --transport http budgetwallet http://localhost:5228/mcp`, potem `/mcp` →
Authenticate. Zamiast OAuth można użyć tokena ręcznego z panelu.

## Bezpieczeństwo (co zostało zrobione)

- Hasła: min. 10 znaków, wielka i mała litera, cyfra, znak specjalny, 4 różne znaki (Identity).
- Blokada konta po 5 nieudanych logowaniach na 15 min. Limit żądań na IP dla logowania, rejestracji i resetu (10/min).
- Odpowiedzi na „nie pamiętam hasła” są takie same niezależnie od tego, czy konto istnieje. Rejestracja na zajęty adres zwraca tę samą odpowiedź co udana, a właściciel adresu dostaje powiadomienie (brak wyliczania kont). Wyjątek: słabe hasło zwraca błąd nawet dla zajętego adresu.
- Link resetu hasła przestaje działać po jego użyciu i po każdej zmianie hasła. Link potwierdzenia pozostaje ważny 24 h (ponowne kliknięcie daje ten sam wynik).
- Refresh token: losowy, w bazie tylko jako SHA-256, cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`, rotowany przy każdym użyciu.
- Token dostępu tylko w pamięci (nie w `localStorage`), więc nie przeżywa wycieku przez XSS po przeładowaniu.
- Ochrona CSRF dla endpointów z cookie: wymagany nagłówek `X-BW-Client`.
- Logowanie Google/Facebook: wymiana kodu odbywa się na backendzie. Sekrety i tokeny dostawców nie trafiają do przeglądarki. Przekierowania po logowaniu tylko do ścieżek względnych (brak open redirect).
- Nagłówki bezpieczeństwa (`nosniff`, `X-Frame-Options: DENY`, CSP dla API, HSTS na produkcji).

## Deploy

Produkcja: frontend na Azure Static Web Apps, API + PostgreSQL w Dockerze na VPS (Mikrus) za tunelem Cloudflare.
Merge do `main` wdraża automatycznie (GitHub Actions). Instrukcja krok po kroku: [deploy/README.md](deploy/README.md).

## Znane ograniczenia

- Logowanie Google/Facebook nie zostało przetestowane end-to-end: potrzebne są prawdziwe identyfikatory aplikacji u dostawców.
- Migracje PostgreSQL są wygenerowane, ale nie uruchomiono ich jeszcze na działającym serwerze PostgreSQL (pierwszy raz zrobi to kontener `migrate` przy wdrożeniu). Test na SQL Server (LocalDB) przeszedł.

## Co dalej

Następny etap to moduły budżetowe: konta, kategorie, wydatki z podziałami, budżety z opcjonalnymi progami w kategoriach, statystyki. Fundamenty (użytkownik, sesja, baza, PWA) są gotowe.
