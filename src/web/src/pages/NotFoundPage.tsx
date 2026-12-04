import { Link } from "react-router-dom";
import { tr } from "../i18n";

export function NotFoundPage() {
  return (
    <div className="narrow">
      <div className="card card--center">
        <p className="eyebrow">404</p>
        <h1 className="page-title">{tr("Nie znaleziono strony", "Page not found")}</h1>
        <p className="muted">{tr("Ta strona nie istnieje albo została przeniesiona.", "This page does not exist or has been moved.")}</p>
        <Link to="/" className="btn btn--primary"><span>{tr("Wróć do aplikacji", "Back to the app")}</span></Link>
      </div>
    </div>
  );
}
