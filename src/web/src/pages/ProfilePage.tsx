import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { authApi } from "../auth/authApi";
import { PasswordChecklist, isPasswordStrong } from "../components/auth/PasswordChecklist";
import { Alert } from "../components/ui/Alert";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { errorMessage } from "../lib/errors";
import type { AuthResponse, UserDto } from "../lib/types";
import { PasswordField } from "./LoginPage";
import { tr } from "../i18n";

const PROVIDER_NAMES: Record<string, string> = { Google: "Google", Facebook: "Facebook" };

export function ProfilePage() {
  const { user, setUser, applySession, logout } = useAuth();
  if (!user) return null;

  return (
    <div className="stack-lg">
      <header className="page-head">
        <Avatar name={user.displayName} src={user.pictureUrl} size="lg" />
        <div>
          <p className="eyebrow">{tr("Konto", "Account")}</p>
          <h1 className="page-title">{user.displayName}</h1>
          <p className="muted">{user.email}</p>
        </div>
      </header>

      <ProfileForm
        initialName={user.displayName}
        onSaved={setUser}
      />

      <Card eyebrow={tr("Logowanie", "Sign-in")} title={tr("Hasło i metody logowania", "Password and sign-in methods")}>
        <div className="chips">
          <span className="chip chip--ok">
            {tr("Email i hasło", "Email and password")}
            {user.hasPassword ? "" : tr(" (brak hasła)", " (no password)")}
          </span>
          {user.providers.map((p) => (
            <span key={p} className="chip chip--ok">{PROVIDER_NAMES[p] ?? p}</span>
          ))}
        </div>

        {user.hasPassword ? (
          <ChangePasswordForm onChanged={applySession} />
        ) : (
          <div className="stack">
            <p className="muted">
              {tr("To konto założyłeś przez logowanie zewnętrzne. Ustaw hasło, aby logować się również emailem.", "You created this account with an external sign-in. Set a password to also sign in with your email.")}
            </p>
            <Link to={`/zapomnialem-hasla?email=${encodeURIComponent(user.email)}`} className="btn btn--secondary btn--block">
              <span>{tr("Ustaw hasło", "Set password")}</span>
            </Link>
          </div>
        )}
      </Card>

      <Card title={tr("Sesja", "Session")}>
        <Button variant="danger" block onClick={() => void logout()}>{tr("Wyloguj się", "Sign out")}</Button>
      </Card>
    </div>
  );
}

function ProfileForm({ initialName, onSaved }: { initialName: string; onSaved: (user: UserDto) => void }) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const updated = await authApi.updateProfile(name.trim());
      onSaved(updated);
      setMessage({ tone: "success", text: tr("Zapisano.", "Saved.") });
    } catch (err) {
      setMessage({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card eyebrow={tr("Dane", "Details")} title={tr("Nazwa wyświetlana", "Display name")}>
      <form className="stack" onSubmit={onSubmit}>
        <Field label={tr("Jak mamy się do Ciebie zwracać?", "What should we call you?")} name="displayName" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} required />
        {message && <Alert tone={message.tone === "success" ? "success" : "error"}>{message.text}</Alert>}
        <Button type="submit" loading={busy} disabled={name.trim().length === 0 || name.trim() === initialName}>
          {tr("Zapisz", "Save")}
        </Button>
      </form>
    </Card>
  );
}

function ChangePasswordForm({ onChanged }: { onChanged: (session: AuthResponse) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const mismatch = confirm.length > 0 && confirm !== next;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isPasswordStrong(next) || mismatch) return;
    setBusy(true);
    setMessage(null);
    try {
      const session = await authApi.changePassword(current, next);
      onChanged(session);
      setCurrent("");
      setNext("");
      setConfirm("");
      setMessage({ tone: "success", text: tr("Hasło zmienione. Na innych urządzeniach trzeba zalogować się ponownie.", "Password changed. You will need to sign in again on other devices.") });
    } catch (err) {
      setMessage({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      <PasswordField label={tr("Obecne hasło", "Current password")} name="current" autoComplete="current-password" value={current} onChange={setCurrent} />
      <PasswordField label={tr("Nowe hasło", "New password")} name="next" autoComplete="new-password" value={next} onChange={setNext} />
      <PasswordChecklist value={next} />
      <Field
        label={tr("Powtórz nowe hasło", "Repeat new password")}
        name="confirm"
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={mismatch ? tr("Hasła nie są takie same.", "The passwords do not match.") : undefined}
      />
      {message && <Alert tone={message.tone === "success" ? "success" : "error"}>{message.text}</Alert>}
      <Button type="submit" loading={busy} disabled={!current || !isPasswordStrong(next) || mismatch}>
        {tr("Zmień hasło", "Change password")}
      </Button>
    </form>
  );
}
