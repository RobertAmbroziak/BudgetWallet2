import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { cx } from "../../lib/cx";
import { LangSwitch } from "./LangSwitch";
import { tr } from "../../i18n";

const APP_PATHS = ["/", "/wydatki", "/konta", "/kategorie", "/budzety"];

export function Header() {
  const { status, user } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  // Close the panel whenever the route changes.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const authenticated = status === "authenticated" && user !== null;
  const appActive = APP_PATHS.includes(location.pathname);

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Link to="/" className="brand" aria-label={tr("BudgetWallet – strona główna", "BudgetWallet – home")}>
          <img className="brand__mark" src="/icons/icon-192.png" alt="" width="32" height="32" />
          <span className="brand__name">BudgetWallet</span>
        </Link>

        <nav className="topbar__nav" aria-label={tr("Główna nawigacja", "Main navigation")}>
          <Link
            to="/"
            className={cx("topbar__link", appActive && "active")}
            aria-current={appActive ? "page" : undefined}
          >
            <AppGlyph />
            <span className="topbar__label">{tr("Aplikacja", "Application")}</span>
          </Link>
          <NavLink to="/instrukcja" className="topbar__link">
            <HelpGlyph />
            <span className="topbar__label">{tr("Instrukcja", "Guide")}</span>
          </NavLink>
        </nav>

        <div className="topbar__end">
        <LangSwitch />
        <div className="account" ref={wrapRef}>
          <button
            type="button"
            className="account__trigger"
            aria-label={authenticated ? `${tr("Konto", "Account")}: ${user?.displayName}` : tr("Konto – zaloguj się", "Account – sign in")}
            aria-expanded={open}
            aria-controls="account-panel"
            onClick={() => setOpen((v) => !v)}
          >
            {authenticated && user ? (
              <Avatar name={user.displayName} src={user.pictureUrl} size="md" />
            ) : (
              <span className="account__guest" aria-hidden="true"><UserGlyph /></span>
            )}
          </button>

          {open && <AccountPanel />}
        </div>
        </div>
      </div>
    </header>
  );
}

function AccountPanel() {
  const { status, user, logout } = useAuth();
  const authenticated = status === "authenticated" && user !== null;

  return (
    <div id="account-panel" className="account__panel" role="region" aria-label={tr("Panel konta", "Account panel")}>
      {authenticated && user ? (
        <>
          <div className="account__profile">
            <Avatar name={user.displayName} src={user.pictureUrl} size="lg" />
            <div className="account__who">
              <strong>{user.displayName}</strong>
              <span>{user.email}</span>
            </div>
          </div>
          <ul className="account__links">
            <li><Link to="/profil" className="account__item">{tr("Profil i hasło", "Profile and password")}</Link></li>
          </ul>
          <hr className="account__divider" />
          <ul className="account__links">
            <li><Link to="/integracje-ai" className="account__item">{tr("Integracje AI", "AI integrations")}</Link></li>
          </ul>
          <div className="account__footer">
            <Button variant="ghost" block onClick={() => void logout()}>{tr("Wyloguj się", "Sign out")}</Button>
          </div>
        </>
      ) : (
        <>
          <div className="account__guest-text">
            <strong>{tr("Nie jesteś zalogowany", "You are not signed in")}</strong>
            <span>{tr("Zaloguj się, aby korzystać z budżetu.", "Sign in to use your budget.")}</span>
          </div>
          <ul className="account__links">
            <li><Link to="/logowanie" className="account__item">{tr("Zaloguj się", "Sign in")}</Link></li>
            <li><Link to="/rejestracja" className="account__item">{tr("Załóż konto", "Create account")}</Link></li>
          </ul>
        </>
      )}
    </div>
  );
}

function AppGlyph() {
  return (
    <svg className="topbar__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </svg>
  );
}

function HelpGlyph() {
  return (
    <svg className="topbar__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.3-2.5 3.9" />
      <circle cx="12" cy="17.2" r="0.6" fill="currentColor" />
    </svg>
  );
}

function UserGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  );
}
