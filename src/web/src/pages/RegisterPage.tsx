import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { authApi } from "../auth/authApi";
import { PasswordChecklist, isPasswordStrong } from "../components/auth/PasswordChecklist";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { errorMessage } from "../lib/errors";
import { PasswordField } from "./LoginPage";
import { getLang, tr } from "../i18n";

const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterPage() {
  const { status } = useAuth();
  const [userName, setUserName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  if (status === "authenticated") return <Navigate to="/" replace />;

  const userNameError = touched && !USERNAME_PATTERN.test(userName)
    ? tr("Od 3 do 32 znaków: litery, cyfry, kropka, myślnik lub podkreślenie.", "3 to 32 characters: letters, digits, dot, hyphen or underscore.")
    : undefined;
  const emailError = touched && !EMAIL_PATTERN.test(email.trim()) ? tr("Podaj poprawny adres email.", "Enter a valid email address.") : undefined;
  const passwordError = touched && !isPasswordStrong(password) ? tr("Hasło nie spełnia wymagań.", "The password does not meet the requirements.") : undefined;
  const confirmError = touched && confirm !== password ? tr("Hasła nie są takie same.", "The passwords do not match.") : undefined;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (userNameError || emailError || passwordError || confirmError) return;

    setBusy(true);
    try {
      await authApi.register(userName.trim(), email.trim(), password);
      setSentTo(email.trim());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <div className="narrow">
        <Card eyebrow={tr("Prawie gotowe", "Almost done")} title={tr("Sprawdź skrzynkę", "Check your inbox")}>
          <Alert tone="success">
            {tr("Wysłaliśmy link potwierdzający na adres", "We sent a confirmation link to")} <strong>{sentTo}</strong>.{" "}
            {tr("Kliknij go, aby aktywować konto.", "Click it to activate your account.")}
          </Alert>
          <p className="muted">{tr("Nie widzisz wiadomości? Sprawdź folder spam. Link jest ważny 24 godziny.", "Can't see the email? Check your spam folder. The link is valid for 24 hours.")}</p>
          <div className="stack">
            <Link to="/logowanie" className="btn btn--primary btn--block"><span>{tr("Przejdź do logowania", "Go to sign in")}</span></Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="narrow">
      <Card eyebrow={tr("Nowe konto", "New account")} title={tr("Załóż konto", "Create account")}>
        <form className="stack" onSubmit={onSubmit} noValidate>
          <Field
            label={tr("Nazwa użytkownika", "Username")}
            name="userName"
            autoComplete="username"
            autoCapitalize="none"
            value={userName}
            onChange={(e) => setUserName(e.target.value)}
            error={userNameError}
          />
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={emailError}
          />
          <PasswordField
            label={tr("Hasło", "Password")}
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
          <PasswordChecklist value={password} />
          {passwordError && <p className="field__error">{passwordError}</p>}
          <Field
            label={tr("Powtórz hasło", "Repeat password")}
            name="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={confirmError}
          />

          {error && <Alert tone="error">{error}</Alert>}

          <Button type="submit" block loading={busy} onClick={() => setTouched(true)}>
            {tr("Załóż konto", "Create account")}
          </Button>

          <p className="muted legal-note">
            {tr("Zakładając konto akceptujesz ", "By creating an account you accept the ")}
            <a href={`/terms.html?lang=${getLang()}`}>{tr("Regulamin", "Terms of use")}</a>
            {tr(" i ", " and the ")}
            <a href={`/privacy.html?lang=${getLang()}`}>{tr("Politykę prywatności", "Privacy policy")}</a>.
          </p>
        </form>
      </Card>

      <p className="switch-line">
        {tr("Masz już konto?", "Already have an account?")} <Link to="/logowanie">{tr("Zaloguj się", "Sign in")}</Link>
      </p>
    </div>
  );
}
