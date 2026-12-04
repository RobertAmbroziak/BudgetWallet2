import type { ReactNode } from "react";
import { getLang, tr } from "../i18n";

interface Section {
  id: string;
  title: string;
  ready: boolean;
  body: ReactNode;
}

/** Sections in the current language. A function, so the texts follow the language switch. */
function sections(): Section[] {
  return getLang() === "en" ? sectionsEn() : sectionsPl();
}

function sectionsPl(): Section[] {
  return [
    {
      id: "nawigacja",
      title: "Jak poruszać się po aplikacji",
      ready: true,
      body: (
        <>
          <p>Na górnym pasku są dwie pozycje: <strong>Aplikacja</strong> i <strong>Instrukcja</strong>. Na telefonie widać je jako dwie ikonki. Obok jest mały przełącznik <strong>PL / EN</strong>, który zmienia język całej aplikacji.</p>
          <p>Po wejściu w <strong>Aplikację</strong> pod paskiem widzisz wąski pasek modułów: <strong>Wydatki</strong>, <strong>Konta</strong>, <strong>Kategorie</strong> i <strong>Budżety</strong>.</p>
          <p>Ikona konta w prawym górnym rogu otwiera menu: <strong>Profil i hasło</strong>, <strong>Integracje AI</strong> i przycisk <strong>Wyloguj się</strong>.</p>
        </>
      ),
    },
    {
      id: "logowanie",
      title: "Logowanie",
      ready: true,
      body: (
        <>
          <p>Zaloguj się przyciskiem <strong>Zaloguj się</strong> na stronie głównej albo w menu konta (ikona w prawym górnym rogu).</p>
          <p>Możesz użyć: emaila lub nazwy użytkownika i hasła, konta <strong>Google</strong> albo konta <strong>Facebook</strong>. Przy logowaniu przez Google lub Facebook konto powstaje automatycznie, jeśli jeszcze go nie masz.</p>
          <p>Konto założone hasłem, konto Google i konto Facebook to jedno konto, jeśli adres email jest ten sam. Gdy się różnią, to są różne konta.</p>
          <p>Zapamiętujemy sesję na tym urządzeniu. Po wylogowaniu lub zmianie hasła sesja jest zamykana.</p>
        </>
      ),
    },
    {
      id: "rejestracja",
      title: "Rejestracja i potwierdzenie email",
      ready: true,
      body: (
        <>
          <p>Wybierz <strong>Załóż konto</strong>. Podaj nazwę użytkownika (3–32 znaki), email i hasło.</p>
          <p>Hasło musi mieć co najmniej 10 znaków, wielką i małą literę, cyfrę, znak specjalny i co najmniej 4 różne znaki. Lista wymagań pokazuje się na bieżąco.</p>
          <p>Po rejestracji wysyłamy link potwierdzający na Twój email. Dopóki go nie klikniesz, logowanie hasłem nie jest możliwe. Link jest ważny 24 godziny. Na wypadek braku wiadomości jest przycisk <strong>Wyślij ponownie link</strong>.</p>
        </>
      ),
    },
    {
      id: "haslo",
      title: "Zapomniane hasło",
      ready: true,
      body: (
        <>
          <p>Na stronie logowania kliknij <strong>Nie pamiętasz hasła?</strong>, podaj email konta i wyślij link.</p>
          <p>Link prowadzi do formularza nowego hasła i jest ważny 24 godziny. Po zmianie hasła wszystkie sesje na innych urządzeniach zostają zakończone.</p>
          <p>Jeśli konto zakładałeś przez Google lub Facebook, w profilu możesz ustawić hasło, żeby logować się również emailem.</p>
        </>
      ),
    },
    {
      id: "profil",
      title: "Profil i zmiana hasła",
      ready: true,
      body: (
        <>
          <p>W menu konta wybierz <strong>Profil i hasło</strong>. Możesz zmienić nazwę wyświetlaną i hasło. Zmiana hasła wymaga podania obecnego hasła.</p>
          <p>Po zmianie hasła pozostajesz zalogowany na tym urządzeniu, a na pozostałych trzeba zalogować się ponownie.</p>
        </>
      ),
    },
    {
      id: "konta",
      title: "Konta",
      ready: true,
      body: (
        <>
          <p>Konta to źródła Twoich pieniędzy: karty, konta bankowe, gotówka, portfele mobilne. Każde konto ma nazwę, opcjonalny opis i saldo minimalne (np. limit karty kredytowej jako wartość ujemną).</p>
          <p>W <strong>Aplikacja → Konta</strong> są trzy zwijane sekcje: <strong>Lista kont</strong> z aktualnym saldem, formularz <strong>Wpłata / przelew</strong> i tabela <strong>Operacje</strong>.</p>
          <p><strong>Edytuj</strong> przy koncie rozwija ten rekord i pokazuje formularz bezpośrednio pod nim. <strong>Zwiń</strong> zamyka go bez zapisu.</p>
          <p><strong>Dodaj z podpowiedzi</strong> proponuje gotowy zestaw kont (Revolut, konto osobiste, konto firmowe, portfel, karta kredytowa). Nazwy dodają się w języku wybranym przełącznikiem PL / EN.</p>
        </>
      ),
    },
    {
      id: "kategorie",
      title: "Kategorie",
      ready: true,
      body: (
        <>
          <p>Kategorie to grupy wydatków, np. Opłaty, Jedzenie, Transport. Znajdziesz je w <strong>Aplikacja → Kategorie</strong>.</p>
          <p>Dodasz je ręcznie albo przyciskiem <strong>Dodaj z podpowiedzi</strong> (opłaty, raty, jedzenie, transport, dom, chemia, imprezy, odzież). Podpowiedzi dodają się w aktualnym języku.</p>
          <p>Edycja działa tak samo jak przy kontach: kategoria rozwija się i formularz pojawia się w jej wierszu.</p>
        </>
      ),
    },
    {
      id: "budzety",
      title: "Budżety",
      ready: true,
      body: (
        <>
          <p>Budżety znajdziesz w <strong>Aplikacja → Budżety</strong>.</p>
          <p>Budżet obejmuje dowolny zakres dat, np. miesiąc kalendarzowy albo od 10. dnia miesiąca do 9. dnia następnego. Dla każdej kategorii podajesz jeden limit na cały budżet.</p>
          <p>Plan wydatków domyślnie rośnie równomiernie od zera do limitu. Jeśli część kosztów przypada na konkretne dni, dodaj w kategorii <strong>progi</strong>: np. Opłaty 3000 zł, do 5. dnia 1800 zł, do 20. dnia 2300 zł, do 25. dnia 2800 zł. Wykres i „plan do dziś” pójdą wtedy za tymi progami.</p>
          <p><strong>Nowy budżet</strong> proponuje kolejny zakres po ostatnim budżecie z jego limitami i progami. <strong>Klonuj</strong> od razu zapisuje następny budżet z tymi samymi ustaleniami.</p>
        </>
      ),
    },
    {
      id: "wydatki",
      title: "Wydatki i podziały",
      ready: true,
      body: (
        <>
          <p>Wydatek to transfer z konta na określoną kwotę i datę (np. paragon z hipermarketu). Może być rozbity na podziały, każdy z własną kategorią. Suma podziałów musi być równa kwocie wydatku.</p>
          <p>W <strong>Aplikacja → Wydatki</strong> sekcje <strong>Filtr</strong>, <strong>Podsumowanie</strong>, <strong>Wykres</strong> i <strong>Tabela</strong> pokazują, ile z budżetu już wykorzystano. Każdą sekcję rozwiniesz albo zwiniesz kliknięciem nagłówka; aplikacja zapamiętuje ten układ.</p>
          <p>Na wykresie przesuń kursor (albo palec) nad dniem, aby zobaczyć, ile wydano i jaki był plan. Klawiatura: strzałki w lewo i w prawo.</p>
        </>
      ),
    },
    {
      id: "ai",
      title: "Asystent AI (ChatGPT, Claude)",
      ready: true,
      body: (
        <>
          <p>W menu konta → <strong>Integracje AI</strong> znajdziesz adres serwera MCP. Dodaj go w ChatGPT lub Claude jako własny konektor i zatwierdź dostęp na stronie zgody BudgetWallet.</p>
          <p>Potem możesz pisać lub mówić „Dodaj 120 zł paliwa na Orlenie kartą mBank” albo wysłać zdjęcie paragonu. Asystent rozbije paragon na kategorie, pokaże podgląd z wpływem na budżet i zapisze wydatek po Twoim potwierdzeniu.</p>
          <p>W tym samym miejscu zapiszesz własne zasady dla asystenta (np. które sklepy to Jedzenie), odłączysz aplikację albo utworzysz token dla Claude Code.</p>
        </>
      ),
    },
    {
      id: "telefon",
      title: "Aplikacja na telefonie",
      ready: true,
      body: (
        <>
          <p><strong>Android (Chrome):</strong> otwórz menu ⋮ i wybierz <em>Zainstaluj aplikację</em> (albo ikonę instalacji w pasku adresu).</p>
          <p><strong>iPhone (Safari):</strong> kliknij przycisk udostępniania i wybierz <em>Dodaj do ekranu początkowego</em>.</p>
          <p>Zainstalowana aplikacja uruchamia się jak zwykła aplikacja, bez paska przeglądarki.</p>
        </>
      ),
    },
  ];
}

function sectionsEn(): Section[] {
  return [
    {
      id: "nawigacja",
      title: "Finding your way around",
      ready: true,
      body: (
        <>
          <p>The top bar has two items: <strong>Application</strong> and <strong>Guide</strong>. On a phone they show as two icons. Next to them is a small <strong>PL / EN</strong> switch that changes the language of the whole app.</p>
          <p>Inside the <strong>Application</strong> a slim bar shows the modules: <strong>Expenses</strong>, <strong>Accounts</strong>, <strong>Categories</strong> and <strong>Budgets</strong>.</p>
          <p>The account icon in the top right corner opens a menu: <strong>Profile and password</strong>, <strong>AI integrations</strong> and the <strong>Sign out</strong> button.</p>
        </>
      ),
    },
    {
      id: "logowanie",
      title: "Signing in",
      ready: true,
      body: (
        <>
          <p>Sign in with the <strong>Sign in</strong> button on the home page or in the account menu (the icon in the top right corner).</p>
          <p>You can use your email or username and password, a <strong>Google</strong> account or a <strong>Facebook</strong> account. When you sign in with Google or Facebook, an account is created automatically if you don't have one yet.</p>
          <p>A password account, a Google account and a Facebook account are one account when the email address is the same. When the addresses differ, they are separate accounts.</p>
          <p>We remember your session on this device. Signing out or changing your password ends the session.</p>
        </>
      ),
    },
    {
      id: "rejestracja",
      title: "Sign-up and email confirmation",
      ready: true,
      body: (
        <>
          <p>Choose <strong>Create account</strong>. Enter a username (3–32 characters), your email and a password.</p>
          <p>The password needs at least 10 characters, an uppercase and a lowercase letter, a digit, a special character and at least 4 different characters. The list of requirements updates as you type.</p>
          <p>After signing up we send a confirmation link to your email. Until you click it, you cannot sign in with your password. The link is valid for 24 hours. If the email doesn't arrive, use the <strong>Resend confirmation link</strong> button.</p>
        </>
      ),
    },
    {
      id: "haslo",
      title: "Forgotten password",
      ready: true,
      body: (
        <>
          <p>On the sign-in page click <strong>Forgot your password?</strong>, enter your account email and send the link.</p>
          <p>The link opens a form for a new password and is valid for 24 hours. After the change, all sessions on other devices are ended.</p>
          <p>If you created your account with Google or Facebook, you can set a password in your profile to also sign in with your email.</p>
        </>
      ),
    },
    {
      id: "profil",
      title: "Profile and password change",
      ready: true,
      body: (
        <>
          <p>In the account menu choose <strong>Profile and password</strong>. You can change your display name and password. Changing the password requires your current password.</p>
          <p>After the change you stay signed in on this device; on other devices you need to sign in again.</p>
        </>
      ),
    },
    {
      id: "konta",
      title: "Accounts",
      ready: true,
      body: (
        <>
          <p>Accounts are where your money is: cards, bank accounts, cash, mobile wallets. Each account has a name, an optional description and a minimum balance (e.g. a credit card limit as a negative value).</p>
          <p><strong>Application → Accounts</strong> has three collapsible sections: the account list with current balances, the deposit / transfer form and the table of transactions.</p>
          <p><strong>Edit</strong> next to an account expands that row and shows the form right below it. <strong>Collapse</strong> closes it without saving.</p>
          <p><strong>Add from suggestions</strong> offers a ready set of accounts (Revolut, personal account, business account, wallet, credit card). The names are added in the language chosen with the PL / EN switch.</p>
        </>
      ),
    },
    {
      id: "kategorie",
      title: "Categories",
      ready: true,
      body: (
        <>
          <p>Categories group your expenses, e.g. bills, food, transport. You will find them in <strong>Application → Categories</strong>.</p>
          <p>Add them by hand or with <strong>Add from suggestions</strong> (bills, instalments, food, transport, home, household supplies, parties, clothing). Suggestions are added in the current language.</p>
          <p>Editing works as for accounts: the category expands and the form appears in its row.</p>
        </>
      ),
    },
    {
      id: "budzety",
      title: "Budgets",
      ready: true,
      body: (
        <>
          <p>You will find budgets in <strong>Application → Budgets</strong>.</p>
          <p>A budget covers any date range, e.g. a calendar month or from the 10th of one month to the 9th of the next. For each category you set one limit for the whole budget.</p>
          <p>By default the spending plan grows evenly from zero to the limit. If some costs fall on specific days, add <strong>thresholds</strong> to the category: e.g. bills 3000 PLN, by day 5 1800 PLN, by day 20 2300 PLN, by day 25 2800 PLN. The chart and the “plan to date” then follow those thresholds.</p>
          <p><strong>New budget</strong> proposes the next range after the latest budget, with its limits and thresholds. <strong>Clone</strong> saves the next budget right away with the same settings.</p>
        </>
      ),
    },
    {
      id: "wydatki",
      title: "Expenses and splits",
      ready: true,
      body: (
        <>
          <p>An expense is a transfer from an account for a given amount and date (e.g. a supermarket receipt). It can be split into parts, each with its own category. The splits must add up to the expense amount.</p>
          <p>In <strong>Application → Expenses</strong> the filter, summary, chart and table sections show how much of the budget you have used. Click a section header to expand or collapse it; the app remembers your layout.</p>
          <p>On the chart, move the pointer (or your finger) over a day to see how much was spent and what the plan was. Keyboard: left and right arrows.</p>
        </>
      ),
    },
    {
      id: "ai",
      title: "AI assistant (ChatGPT, Claude)",
      ready: true,
      body: (
        <>
          <p>In the account menu → <strong>AI integrations</strong> you will find the MCP server address. Add it in ChatGPT or Claude as a custom connector and approve access on the BudgetWallet consent page.</p>
          <p>Then you can write or say “Add 120 PLN of fuel at Orlen with my mBank card” or send a photo of a receipt. The assistant splits the receipt into categories, shows a preview with the budget impact and saves the expense once you confirm.</p>
          <p>In the same place you can save your own rules for the assistant (e.g. which shops count as food), disconnect an app or create a token for Claude Code.</p>
        </>
      ),
    },
    {
      id: "telefon",
      title: "The app on your phone",
      ready: true,
      body: (
        <>
          <p><strong>Android (Chrome):</strong> open the ⋮ menu and choose <em>Install app</em> (or the install icon in the address bar).</p>
          <p><strong>iPhone (Safari):</strong> tap the share button and choose <em>Add to Home Screen</em>.</p>
          <p>The installed app starts like a regular app, without the browser bar.</p>
        </>
      ),
    },
  ];
}

export function InstructionsPage() {
  return (
    <div className="stack-lg">
      <header className="page-head page-head--plain">
        <div>
          <p className="eyebrow">{tr("Pomoc", "Help")}</p>
          <h1 className="page-title">{tr("Instrukcja", "Guide")}</h1>
          <p className="muted">{tr("Krótko o tym, co już działa i jak z tego korzystać.", "A short overview of what works and how to use it.")}</p>
        </div>
      </header>

      <div className="accordion">
        {sections().map((section, index) => (
          <details key={section.id} className="accordion__item" id={section.id} open={index === 0}>
            <summary className="accordion__summary">
              <span className="accordion__title">{section.title}</span>
              <span className={section.ready ? "badge badge--ok" : "badge"}>
                {section.ready ? tr("gotowe", "ready") : tr("w przygotowaniu", "coming soon")}
              </span>
              <span className="accordion__chevron" aria-hidden="true" />
            </summary>
            <div className="accordion__content">{section.body}</div>
          </details>
        ))}
      </div>
    </div>
  );
}
