import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { authApi } from "../auth/authApi";
import { ProviderButtons } from "../components/auth/ProviderButtons";
import { safeNext } from "../components/auth/RequireAuth";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { errorCode, errorMessage } from "../lib/errors";
import { tr } from "../i18n";

function externalErrors(): Record<string, string> {
  return {
    zewnetrzne: tr("Logowanie przez zewnętrzne konto nie powiodło się. Spróbuj ponownie.", "Signing in with an external account failed. Please try again."),
    "brak-email": tr("Dostawca logowania nie przekazał adresu email. Zaloguj się hasłem lub użyj innego konta.", "The sign-in provider did not share an email address. Sign in with your password or use another account."),
    niepotwierdzone:
      tr("Konto z tym adresem email nie jest jeszcze potwierdzone. Kliknij link z wiadomości, a potem zaloguj się przez Google lub Facebook.", "The account with this email address is not confirmed yet. Click the link in the email, then sign in with Google or Facebook."),
  };
}

export function LoginPage() {
  const { status, applySession, providers } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const externalError = params.get("blad");

  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [resent, setResent] = useState<string | null>(null);

  if (status === "authenticated") {
    return <Navigate to={next} replace />;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResent(null);
    try {
      const session = await authApi.login(login.trim(), password);
      applySession(session);
      navigate(next, { replace: true });
    } catch (err) {
      setError({ code: errorCode(err), message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!login.includes("@")) {
      setResent(tr("Podaj adres email w polu logowania, a wyślemy link ponownie.", "Enter your email address in the sign-in field and we will send the link again."));
      return;
    }
    try {
      const res = await authApi.resendConfirmation(login.trim());
      setResent(res.message);
    } catch (err) {
      setResent(errorMessage(err));
    }
  }

  return (
    <div className="narrow">
      <Card eyebrow={tr("Witaj ponownie", "Welcome back")} title={tr("Zaloguj się", "Sign in")}>
        {externalError && externalErrors()[externalError] && (
          <Alert tone="error">{externalErrors()[externalError]}</Alert>
        )}

        <form className="stack" onSubmit={onSubmit} noValidate>
          <Field
            label={tr("Email lub nazwa użytkownika", "Email or username")}
            name="login"
            autoComplete="username"
            autoCapitalize="none"
            inputMode="email"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            required
          />
          <PasswordField
            label={tr("Hasło", "Password")}
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />

          {error && (
            <Alert tone="error">
              <p>{error.message}</p>
              {error.code === "email_not_confirmed" && (
                <Button variant="secondary" onClick={resend} className="alert__action">
                  {tr("Wyślij ponownie link potwierdzający", "Resend confirmation link")}
                </Button>
              )}
            </Alert>
          )}
          {resent && <Alert tone="info">{resent}</Alert>}

          <Button type="submit" block loading={busy}>{tr("Zaloguj się", "Sign in")}</Button>
        </form>

        <div className="links-row">
          <Link to="/zapomnialem-hasla">{tr("Nie pamiętasz hasła?", "Forgot your password?")}</Link>
        </div>

        <ProviderButtons providers={providers} next={next} />
      </Card>

      <p className="switch-line">
        {tr("Nie masz konta?", "No account yet?")} <Link to="/rejestracja">{tr("Załóż je", "Create one")}</Link>
      </p>
    </div>
  );
}

interface PasswordFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}

/** Password input with a show/hide toggle. */
export function PasswordField({ label, name, value, onChange, autoComplete }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      label={label}
      name={name}
      type={visible ? "text" : "password"}
      autoComplete={autoComplete}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required
      trailing={
        <button
          type="button"
          className="field__toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? tr("Ukryj hasło", "Hide password") : tr("Pokaż hasło", "Show password")}
        >
          {visible ? tr("Ukryj", "Hide") : tr("Pokaż", "Show")}
        </button>
      }
    />
  );
}
