import { NavLink, Outlet } from "react-router-dom";
import { RequireAuth } from "../auth/RequireAuth";
import { tr } from "../../i18n";

function sections() {
  return [
    { to: "/wydatki", label: tr("Wydatki", "Expenses") },
    { to: "/konta", label: tr("Konta", "Accounts") },
    { to: "/kategorie", label: tr("Kategorie", "Categories") },
    { to: "/budzety", label: tr("Budżety", "Budgets") },
  ];
}

/** The "Aplikacja" area: a slim section bar above the finance pages. Signed-in users only. */
export function AppLayout() {
  return (
    <RequireAuth>
      <div className="stack-lg">
        <nav className="app-nav" aria-label={tr("Moduły aplikacji", "App sections")}>
          {sections().map((s) => (
            <NavLink key={s.to} to={s.to} className="app-nav__link">
              {s.label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </div>
    </RequireAuth>
  );
}
