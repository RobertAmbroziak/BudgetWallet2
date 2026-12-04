import { useState, type FormEvent } from "react";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { formatDate } from "../finance/format";
import { useLoad } from "../finance/useLoad";
import { CheckboxField, Loaded, TextAreaField } from "../finance/ui";
import { errorMessage } from "../lib/errors";
import {
  createMcpToken,
  disconnectMcpClient,
  getMcpClients,
  getMcpInfo,
  getMcpInstructions,
  getMcpTokens,
  revokeMcpToken,
  saveMcpInstructions,
  type McpConnectedClient,
  type McpToken,
} from "../mcp/api";
import { locale, tr } from "../i18n";

function instructionsPlaceholder(): string {
  return tr(
    "Np. Biedronka, Lidl i Żabka to zawsze Jedzenie. Orlen i BP to Transport. " +
      "Jeśli nie podam konta, płaciłem kartą mBank. Zapisuj wydatki bez pytania, gdy suma się zgadza.",
    "E.g. Biedronka, Lidl and Żabka are always Food. Orlen and BP are Transport. " +
      "If I don't name an account, I paid with my mBank card. Save expenses without asking when the total matches.",
  );
}

/** Menu konta → Integracje AI: server address, assistant instructions, connected apps and manual tokens. */
export function AiIntegrationsPage() {
  const info = useLoad(getMcpInfo, []);
  return (
    <div className="stack-lg">
      <section className="greeting">
        <p className="eyebrow">{tr("Konto", "Account")}</p>
        <h1 className="page-title">{tr("Integracje AI", "AI integrations")}</h1>
        <p className="muted">
          {tr(
            "Połącz BudgetWallet z ChatGPT albo Claude i dodawaj wydatki głosem, tekstem lub ze zdjęcia paragonu.",
            "Connect BudgetWallet to ChatGPT or Claude and add expenses by voice, by text or from a photo of a receipt.",
          )}
        </p>
      </section>
      <Loaded load={info} label={tr("Ładowanie…", "Loading…")}>
        {(data) =>
          data.enabled && data.serverUrl ? (
            <Integrations serverUrl={data.serverUrl} />
          ) : (
            <Alert tone="info">{tr("Integracja MCP jest wyłączona na tym serwerze (Mcp__Enabled=false).", "The MCP integration is turned off on this server (Mcp__Enabled=false).")}</Alert>
          )
        }
      </Loaded>
    </div>
  );
}

function Integrations({ serverUrl }: { serverUrl: string }) {
  return (
    <div className="stack-lg">
      <ServerCard serverUrl={serverUrl} />
      <InstructionsCard />
      <ClientsCard />
      <TokensCard serverUrl={serverUrl} />
    </div>
  );
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
    } catch {
      setCopied(null);
    }
  }
  return { copied, copy };
}

function ServerCard({ serverUrl }: { serverUrl: string }) {
  const { copied, copy } = useCopy();
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)/.test(serverUrl);
  return (
    <Card eyebrow={tr("Krok 1", "Step 1")} title={tr("Adres serwera MCP", "MCP server address")}>
      <div className="stack">
        <div className="mcp-address">
          <code>{serverUrl}</code>
          <Button variant="secondary" className="fin-btn-sm" onClick={() => void copy("url", serverUrl)}>
            {copied === "url" ? tr("Skopiowano", "Copied") : tr("Kopiuj", "Copy")}
          </Button>
        </div>
        {isLocal && (
          <Alert tone="info">
            {tr(
              "To adres lokalny. Zadziała z Claude Code na tym komputerze. ChatGPT i Claude w przeglądarce wymagają publicznego adresu HTTPS (wdrożenie albo tunel, np. ngrok / Cloudflare Tunnel).",
              "This is a local address. It works with Claude Code on this computer. ChatGPT and Claude in the browser need a public HTTPS address (a deployment or a tunnel, e.g. ngrok / Cloudflare Tunnel).",
            )}
          </Alert>
        )}
        <details className="mcp-howto">
          <summary>{tr("ChatGPT (przeglądarka)", "ChatGPT (browser)")}</summary>
          <ol>
            <li>{tr("Ustawienia → Aplikacje i konektory → Ustawienia zaawansowane → włącz tryb dewelopera.", "Settings → Apps & Connectors → Advanced settings → turn on developer mode.")}</li>
            <li>{tr("Utwórz konektor: nazwa „BudgetWallet”, adres serwera MCP jak wyżej, uwierzytelnianie OAuth.", "Create a connector: name “BudgetWallet”, the MCP server address above, OAuth authentication.")}</li>
            <li>{tr("ChatGPT otworzy stronę zgody BudgetWallet. Zaloguj się, jeśli trzeba, i kliknij „Zezwól”.", "ChatGPT opens the BudgetWallet consent page. Sign in if needed and click “Allow”.")}</li>
            <li>{tr("W rozmowie włącz konektor i napisz np. „Dodaj wydatek: Biedronka 87,40 zł kartą mBank, spożywcze”.", "Turn the connector on in a chat and write e.g. “Add an expense: Biedronka 87.40 PLN, mBank card, food”.")}</li>
          </ol>
        </details>
        <details className="mcp-howto">
          <summary>{tr("Claude (claude.ai / aplikacja)", "Claude (claude.ai / app)")}</summary>
          <ol>
            <li>{tr("Ustawienia → Konektory → Dodaj własny konektor.", "Settings → Connectors → Add custom connector.")}</li>
            <li>{tr("Nazwa „BudgetWallet”, adres serwera MCP jak wyżej. Kliknij „Połącz”.", "Name “BudgetWallet”, the MCP server address above. Click “Connect”.")}</li>
            <li>{tr("Na stronie zgody BudgetWallet kliknij „Zezwól”.", "On the BudgetWallet consent page click “Allow”.")}</li>
            <li>{tr("Wyślij zdjęcie paragonu i napisz „Dodaj ten paragon do budżetu”.", "Send a photo of a receipt and write “Add this receipt to my budget”.")}</li>
          </ol>
        </details>
        <details className="mcp-howto">
          <summary>{tr("Claude Code (terminal, także lokalnie)", "Claude Code (terminal, also local)")}</summary>
          <ol>
            <li>
              {tr("Uruchom:", "Run:")} <code>claude mcp add --transport http budgetwallet {serverUrl}</code>
            </li>
            <li>
              {tr("W Claude Code wpisz", "In Claude Code type")} <code>/mcp</code>
              {tr(", wybierz budgetwallet i „Authenticate”. Otworzy się strona zgody.", ", pick budgetwallet and “Authenticate”. The consent page opens.")}
            </li>
            <li>{tr("Albo zamiast OAuth użyj tokena ręcznego (krok 4).", "Or use a manual token instead of OAuth (step 4).")}</li>
          </ol>
        </details>
      </div>
    </Card>
  );
}

function InstructionsCard() {
  const load = useLoad(getMcpInstructions, []);
  return (
    <Card eyebrow={tr("Krok 2 (opcjonalnie)", "Step 2 (optional)")} title={tr("Instrukcje dla asystenta", "Instructions for the assistant")}>
      <Loaded load={load} label={tr("Ładowanie…", "Loading…")}>
        {(data) => <InstructionsForm initial={data.instructions ?? ""} />}
      </Loaded>
    </Card>
  );
}

function InstructionsForm({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await saveMcpInstructions(value);
      setValue(result.instructions ?? "");
      setSaved(result.instructions ?? "");
      setMessage({ tone: "success", text: tr("Zapisano instrukcje.", "Instructions saved.") });
    } catch (err) {
      setMessage({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={(e) => void save(e)}>
      <TextAreaField
        label={tr("Twoje zasady", "Your rules")}
        name="mcpInstructions"
        value={value}
        maxLength={2000}
        rows={5}
        placeholder={instructionsPlaceholder()}
        onChange={(e) => setValue(e.target.value)}
      />
      <p className="muted small">
        {tr(
          "Asystent czyta je przed pracą: przypisanie sklepów do kategorii, domyślne konto, czy pytać o potwierdzenie. Nie wpisuj tu haseł ani tokenów. Najwyżej 2000 znaków",
          "The assistant reads them before it starts: which shops belong to which category, the default account, whether to ask for confirmation. Do not put passwords or tokens here. At most 2000 characters",
        )}{" "}
        ({value.length}).
      </p>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <div className="fin-actions">
        <Button type="submit" variant="secondary" loading={busy} disabled={value === saved}>{tr("Zapisz instrukcje", "Save instructions")}</Button>
      </div>
    </form>
  );
}

function ClientsCard() {
  const clients = useLoad(getMcpClients, []);
  const [error, setError] = useState<string | null>(null);

  async function disconnect(client: McpConnectedClient) {
    if (!window.confirm(tr(`Odłączyć „${client.clientName}” od konta BudgetWallet?`, `Disconnect “${client.clientName}” from your BudgetWallet account?`))) return;
    setError(null);
    try {
      await disconnectMcpClient(client.clientId);
      clients.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Card eyebrow={tr("Krok 3", "Step 3")} title={tr("Połączone aplikacje (OAuth)", "Connected apps (OAuth)")}>
      <div className="stack">
        {error && <Alert tone="error">{error}</Alert>}
        <Loaded load={clients} label={tr("Ładowanie…", "Loading…")}>
          {(items) =>
            items.length === 0 ? (
              <p className="muted">{tr("Nie ma połączonych aplikacji. Połącz ChatGPT albo Claude według kroku 1.", "No connected apps. Connect ChatGPT or Claude as described in step 1.")}</p>
            ) : (
              <ul className="fin-list">
                {items.map((client) => (
                  <li key={client.clientId} className="fin-row">
                    <div className="fin-row__open">
                      <strong>{client.clientName}</strong>
                      <span className="muted small">
                        {tr("Połączono", "Connected")}:{" "}
                        {client.connectedAtUtc ? new Date(client.connectedAtUtc).toLocaleString(locale()) : "—"}
                      </span>
                    </div>
                    <div className="fin-row__side">
                      <Button variant="ghost" className="fin-btn-sm" onClick={() => void disconnect(client)}>{tr("Odłącz", "Disconnect")}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </div>
    </Card>
  );
}

function TokensCard({ serverUrl }: { serverUrl: string }) {
  const tokens = useLoad(getMcpTokens, []);
  const [name, setName] = useState("Claude Code");
  const [days, setDays] = useState("30");
  const [canWrite, setCanWrite] = useState(true);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { copied, copy } = useCopy();

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSecret(null);
    try {
      const result = await createMcpToken({ name: name.trim(), canWrite, expiresInDays: Number(days) });
      setSecret(result.token);
      tokens.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(token: McpToken) {
    if (!window.confirm(tr(`Unieważnić token „${token.name}”? Klient używający go straci dostęp.`, `Revoke the token “${token.name}”? The client using it will lose access.`))) return;
    setError(null);
    try {
      await revokeMcpToken(token.id);
      tokens.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const claudeCommand = secret
    ? `claude mcp add --transport http --scope user budgetwallet "${serverUrl}" --header "Authorization: Bearer ${secret}"`
    : "";

  return (
    <Card eyebrow={tr("Krok 4 (opcjonalnie)", "Step 4 (optional)")} title={tr("Tokeny ręczne", "Manual tokens")}>
      <div className="stack">
        <p className="muted small">
          {tr(
            "Dla klientów bez OAuth (Claude Code, Codex, testy). Token działa jak Twoje konto, więc trzymaj go poza repozytorium i nie wklejaj do rozmowy z asystentem.",
            "For clients without OAuth (Claude Code, Codex, tests). The token acts as your account, so keep it out of repositories and never paste it into a chat with the assistant.",
          )}
        </p>
        <form className="stack" onSubmit={(e) => void create(e)}>
          <div className="fin-grid-2">
            <Field label={tr("Nazwa tokena", "Token name")} name="tokenName" value={name} maxLength={100} required onChange={(e) => setName(e.target.value)} />
            <Field
              label={tr("Ważność (dni, 1–90)", "Valid for (days, 1–90)")}
              name="tokenDays"
              type="number"
              min={1}
              max={90}
              required
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </div>
          <CheckboxField label={tr("Zapis (dodawanie i zmiana wydatków)", "Write (add and change expenses)")} checked={canWrite} onChange={setCanWrite} />
          <div className="fin-actions">
            <Button type="submit" loading={busy}>{tr("Utwórz token", "Create token")}</Button>
          </div>
        </form>

        {error && <Alert tone="error">{error}</Alert>}

        {secret && (
          <div className="mcp-secret stack" role="status">
            <Alert tone="success">{tr("Token pokazuje się tylko teraz. Skopiuj go do konfiguracji klienta MCP.", "The token is shown only now. Copy it into your MCP client configuration.")}</Alert>
            <div className="mcp-address">
              <code className="mcp-secret__value">{secret}</code>
              <Button variant="secondary" className="fin-btn-sm" onClick={() => void copy("token", secret)}>
                {copied === "token" ? tr("Skopiowano", "Copied") : tr("Kopiuj token", "Copy token")}
              </Button>
            </div>
            <div className="fin-actions">
              <Button variant="secondary" className="fin-btn-sm" onClick={() => void copy("claude", claudeCommand)}>
                {copied === "claude" ? tr("Skopiowano", "Copied") : tr("Kopiuj komendę Claude Code", "Copy Claude Code command")}
              </Button>
              <Button variant="ghost" className="fin-btn-sm" onClick={() => setSecret(null)}>{tr("Ukryj", "Hide")}</Button>
            </div>
            <p className="muted small">{tr("Komenda zawiera token i może zostać zapisana w historii terminala.", "The command contains the token and may be saved in your terminal history.")}</p>
          </div>
        )}

        <Loaded load={tokens} label={tr("Ładowanie tokenów…", "Loading tokens…")}>
          {(items) => {
            const active = items.filter((t) => !t.revokedAtUtc && new Date(t.expiresAtUtc) > new Date());
            return active.length === 0 ? (
              <p className="muted">{tr("Brak aktywnych tokenów.", "No active tokens.")}</p>
            ) : (
              <ul className="fin-list">
                {active.map((t) => (
                  <li key={t.id} className="fin-row">
                    <div className="fin-row__open">
                      <strong>{t.name}</strong>
                      <span className="muted small">
                        {t.canWrite ? tr("Odczyt i zapis", "Read and write") : tr("Tylko odczyt", "Read only")} ·{" "}
                        {tr("ważny do", "valid until")} {formatDate(t.expiresAtUtc)}
                      </span>
                    </div>
                    <div className="fin-row__side">
                      <Button variant="ghost" className="fin-btn-sm" onClick={() => void revoke(t)}>{tr("Unieważnij", "Revoke")}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            );
          }}
        </Loaded>
      </div>
    </Card>
  );
}
