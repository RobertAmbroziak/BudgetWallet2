import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { FullPageSpinner } from "../components/ui/Spinner";
import { tr } from "../i18n";

/** Main view. Signed-in users go straight to the application (Wydatki); visitors get a short welcome. */
export function AppHomePage() {
  const { status, user } = useAuth();

  if (status === "loading") return <FullPageSpinner />;

  if (status === "authenticated" && user) return <Navigate to="/wydatki" replace />;

  return (
    <div className="hero-card">
      <p className="eyebrow">{tr("Domowy budżet", "Home budget")}</p>
      <h1 className="hero-title">{tr("Wydatki pod kontrolą, bez zbędnej złożoności.", "Spending under control, without needless complexity.")}</h1>
      <p className="muted hero-text">
        {tr(
          "Zaloguj się, aby zarządzać kontami, wydatkami i budżetami. Nowe konto założysz w minutę – wystarczy email i hasło, albo konto Google lub Facebook.",
          "Sign in to manage your accounts, expenses and budgets. Creating an account takes a minute – all you need is an email and a password, or a Google or Facebook account.",
        )}
      </p>
      <div className="hero-actions">
        <Link to="/logowanie" className="btn btn--primary"><span>{tr("Zaloguj się", "Sign in")}</span></Link>
        <Link to="/rejestracja" className="btn btn--secondary"><span>{tr("Załóż konto", "Create account")}</span></Link>
      </div>
    </div>
  );
}
