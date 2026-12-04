import { Outlet } from "react-router-dom";
import { Header } from "./Header";
import { getLang, tr } from "../../i18n";

export function AppShell() {
  return (
    <div className="app">
      <Header />
      <main className="main">
        <div className="container">
          <Outlet />
        </div>
      </main>
      <footer className="footer">
        <nav className="footer__links" aria-label={tr("Informacje prawne", "Legal information")}>
          {/* Plain links: these are static pages outside the SPA. */}
          <a href={`/privacy.html?lang=${getLang()}`}>{tr("Polityka prywatności", "Privacy")}</a>
          <a href={`/data-deletion.html?lang=${getLang()}`}>{tr("Usuwanie danych", "Data deletion")}</a>
          <a href={`/terms.html?lang=${getLang()}`}>{tr("Regulamin", "Terms")}</a>
        </nav>
        <span>© {new Date().getFullYear()} BudgetWallet</span>
      </footer>
    </div>
  );
}
