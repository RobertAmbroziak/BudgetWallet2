import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { errorMessage } from "../lib/errors";
import { decideMcpOAuth, getMcpOAuthRequest, type McpOAuthRequest } from "../mcp/api";
import { tr } from "../i18n";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * OAuth consent for an AI assistant (ChatGPT, Claude...). The API redirects here from /oauth/authorize;
 * the page is behind RequireAuth, so the user logs in first when needed and comes back.
 */
export function McpConsentPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const requestId = params.get("request") ?? "";
  const valid = GUID.test(requestId);
  const [request, setRequest] = useState<McpOAuthRequest | null>(null);
  const [error, setError] = useState<string | null>(valid ? null : tr("Nieprawidłowy link prośby o dostęp.", "Invalid access request link."));
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    if (!valid) return;
    let active = true;
    getMcpOAuthRequest(requestId).then(
      (value) => active && setRequest(value),
      () => active && setError(tr("Prośba o dostęp wygasła albo jest nieważna. Rozpocznij łączenie ponownie w aplikacji AI.", "The access request has expired or is invalid. Start connecting again in the AI app.")),
    );
    return () => {
      active = false;
    };
  }, [requestId, valid]);

  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    try {
      const result = await decideMcpOAuth(requestId, approve);
      window.location.assign(result.redirectUrl);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <div className="stack-lg">
      <section className="greeting">
        <p className="eyebrow">{tr("Integracje AI", "AI integrations")}</p>
        <h1 className="page-title">{tr("Połącz BudgetWallet", "Connect BudgetWallet")}</h1>
      </section>

      {error && <Alert tone="error">{error}</Alert>}
      {!request && !error && <p className="muted" role="status">{tr("Sprawdzam prośbę o dostęp…", "Checking the access request…")}</p>}

      {request && (
        <Card title={tr(`${request.clientName} prosi o dostęp`, `${request.clientName} is asking for access`)}>
          <div className="stack">
            <p>
              {tr("Konto", "Account")}: <strong>{user?.displayName}</strong> <span className="muted">({user?.email})</span>
            </p>
            <p className="muted small">{tr("Aplikacja będzie mogła:", "The app will be able to:")}</p>
            <ul className="mcp-scopes">
              {request.scopes.includes("budgetwallet.read") && (
                <li>{tr("odczytywać konta, kategorie, budżety i wydatki,", "read accounts, categories, budgets and expenses,")}</li>
              )}
              {request.scopes.includes("budgetwallet.write") && (
                <li>{tr("dodawać, zmieniać i usuwać wydatki, dodawać wpłaty i przelewy, kategorie oraz klonować budżet.", "add, change and delete expenses, add deposits, transfers and categories, and clone a budget.")}</li>
              )}
            </ul>
            {!request.scopes.includes("budgetwallet.write") && (
              <Alert tone="info">{tr("Ta aplikacja prosi tylko o odczyt. Nie będzie mogła zapisywać wydatków.", "This app asks for read access only. It will not be able to save expenses.")}</Alert>
            )}
            <p className="muted small">
              {tr(
                "Zgoda dotyczy konta zalogowanego w tej przeglądarce. Możesz ją cofnąć w menu konta → Integracje AI. Nie podawaj asystentowi hasła ani tokenów.",
                "The consent applies to the account signed in in this browser. You can revoke it in the account menu → AI integrations. Never give the assistant your password or tokens.",
              )}
            </p>
            <div className="fin-actions">
              <Button loading={busy === "approve"} disabled={busy !== null} onClick={() => void decide(true)}>
                {tr("Zezwól", "Allow")}
              </Button>
              <Button variant="secondary" loading={busy === "deny"} disabled={busy !== null} onClick={() => void decide(false)}>
                {tr("Odmów", "Deny")}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
