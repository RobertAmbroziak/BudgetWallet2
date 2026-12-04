import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { authApi } from "../auth/authApi";
import { PasswordChecklist, isPasswordStrong } from "../components/auth/PasswordChecklist";
import { safeNext } from "../components/auth/RequireAuth";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { FullPageSpinner } from "../components/ui/Spinner";
import { errorMessage } from "../lib/errors";
import { PasswordField } from "./LoginPage";
import { tr } from "../i18n";

/** /potwierdz-email?uid=...&token=... */
export function ConfirmEmailPage() {
  const [params] = useSearchParams();
  const uid = params.get("uid") ?? "";
  const token = params.get("token") ?? "";
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const startedFor = useRef<string | null>(null);

  useEffect(() => {
    const key = `${uid}|${token}`;
    // React StrictMode runs effects twice; the one-time token must be spent only once.
    if (startedFor.current === key) return;
    startedFor.current = key;

    if (!uid || !token) {
      setResult({ ok: false, message: tr("Link jest niepełny. Skopiuj go z wiadomości w całości.", "The link is incomplete. Copy the whole link from the email.") });
      return;
    }
    authApi.confirmEmail(uid, token)
      .then((r) => setResult({ ok: true, message: r.message }))
      .catch((err) => setResult({ ok: false, message: errorMessage(err) }));
  }, [uid, token]);

  return (
    <div className="narrow">
      <Card eyebrow={tr("Konto", "Account")} title={tr("Potwierdzenie adresu email", "Email confirmation")}>
        {!result && <FullPageSpinner label={tr("Potwierdzamy adres…", "Confirming your address…")} />}
        {result?.ok && (
          <>
            <Alert tone="success">{result.message}</Alert>
            <Link to="/logowanie" className="btn btn--primary btn--block"><span>{tr("Zaloguj się", "Sign in")}</span></Link>
          </>
        )}
        {result && !result.ok && (
          <>
            <Alert tone="error">{result.message}</Alert>
            <ResendForm />
          </>
        )}
      </Card>
    </div>
  );
}

function ResendForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await authApi.resendConfirmation(email.trim());
      setMessage(r.message);
    } catch (err) {
      setMessage(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack resend" onSubmit={onSubmit}>
      <p className="muted">{tr("Podaj adres email, a wyślemy nowy link.", "Enter your email address and we will send a new link.")}</p>
      <Field label="Email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      {message && <Alert tone="info">{message}</Alert>}
      <Button type="submit" variant="secondary" block loading={busy}>{tr("Wyślij nowy link", "Send a new link")}</Button>
    </form>
  );
}

/** /zapomnialem-hasla */
export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await authApi.forgotPassword(email.trim());
      setSent(r.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="narrow">
      <Card eyebrow={tr("Hasło", "Password")} title={tr("Nie pamiętasz hasła?", "Forgot your password?")}>
        {sent ? (
          <>
            <Alert tone="success">{sent}</Alert>
            <Link to="/logowanie" className="btn btn--ghost btn--block"><span>{tr("Wróć do logowania", "Back to sign in")}</span></Link>
          </>
        ) : (
          <form className="stack" onSubmit={onSubmit} noValidate>
            <p className="muted">{tr("Podaj adres email konta. Wyślemy link do ustawienia nowego hasła.", "Enter your account email. We will send a link to set a new password.")}</p>
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" block loading={busy}>{tr("Wyślij link", "Send link")}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}

/** /reset-hasla?uid=...&token=... */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const uid = params.get("uid") ?? "";
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const linkBroken = !uid || !token;
  const passwordError = touched && !isPasswordStrong(password) ? tr("Hasło nie spełnia wymagań.", "The password does not meet the requirements.") : undefined;
  const confirmError = touched && confirm !== password ? tr("Hasła nie są takie same.", "The passwords do not match.") : undefined;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (passwordError || confirmError) return;
    setBusy(true);
    try {
      const r = await authApi.resetPassword(uid, token, password);
      setDone(r.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="narrow">
      <Card eyebrow={tr("Hasło", "Password")} title={tr("Ustaw nowe hasło", "Set a new password")}>
        {linkBroken ? (
          <>
            <Alert tone="error">{tr("Link jest niepełny. Poproś o nowy.", "The link is incomplete. Request a new one.")}</Alert>
            <Link to="/zapomnialem-hasla" className="btn btn--secondary btn--block"><span>{tr("Wyślij nowy link", "Send a new link")}</span></Link>
          </>
        ) : done ? (
          <>
            <Alert tone="success">{done}</Alert>
            <Link to="/logowanie" className="btn btn--primary btn--block"><span>{tr("Zaloguj się", "Sign in")}</span></Link>
          </>
        ) : (
          <form className="stack" onSubmit={onSubmit} noValidate>
            <PasswordField label={tr("Nowe hasło", "New password")} name="password" autoComplete="new-password" value={password} onChange={setPassword} />
            <PasswordChecklist value={password} />
            {passwordError && <p className="field__error">{passwordError}</p>}
            <Field
              label={tr("Powtórz nowe hasło", "Repeat new password")}
              name="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={confirmError}
            />
            {error && (
              <Alert tone="error">
                {error} <Link to="/zapomnialem-hasla">{tr("Poproś o nowy link.", "Request a new link.")}</Link>
              </Alert>
            )}
            <Button type="submit" block loading={busy} onClick={() => setTouched(true)}>{tr("Zapisz hasło", "Save password")}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}

/** /logowanie/sukces?next=... – landing page after Google / Facebook; the refresh cookie is already set. */
export function ExternalLoginSuccessPage() {
  const { status } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));

  useEffect(() => {
    if (status === "authenticated") navigate(next, { replace: true });
    if (status === "anonymous") navigate("/logowanie?blad=zewnetrzne", { replace: true });
  }, [status, next, navigate]);

  return <FullPageSpinner label={tr("Logujemy Cię…", "Signing you in…")} />;
}
