import { useState } from "react";
import { Button } from "../components/ui/Button";
import { AccountForm } from "./AccountForm";
import { createAccount, getAccountDefaults, getAccounts, updateAccount } from "./api";
import { errorList } from "./helpers";
import { formatMoney } from "./format";
import { SuggestionPicker } from "./SuggestionPicker";
import { useLoad } from "./useLoad";
import { EmptyState, FormErrors, Loaded, Money } from "./ui";
import { cx } from "../lib/cx";
import type { AccountDto, AccountStateDto } from "../lib/types";
import { tr } from "../i18n";

interface AccountsPanelProps {
  /** Current balances by account id; shown next to each account when given. */
  balances?: Map<number, AccountStateDto>;
  /** Called after an account was added or changed, so balances can be reloaded. */
  onChanged?: () => void;
}

/** Accounts (active or all) with balances, add/edit, suggestions, activate/deactivate. */
export function AccountsPanel({ balances, onChanged }: AccountsPanelProps) {
  const [includeInactive, setIncludeInactive] = useState(false);
  const accounts = useLoad(() => getAccounts(includeInactive), [includeInactive]);

  const [editing, setEditing] = useState<AccountDto | "new" | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function toggleActive(account: AccountDto) {
    setErrors([]);
    setNotice(null);
    setBusyId(account.id);
    try {
      await updateAccount(account.id, {
        name: account.name,
        description: account.description,
        minValue: account.minValue,
        isActive: !account.isActive,
      });
      accounts.reload();
      onChanged?.();
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusyId(null);
    }
  }

  function afterSave(saved: AccountDto) {
    setEditing(null);
    setNotice(tr(`Zapisano konto „${saved.name}”.`, `Saved account "${saved.name}".`));
    accounts.reload();
    onChanged?.();
  }

  return (
    <div className="stack-lg">
      <div className="fin-toolbar">
        <div className="fin-segment" role="group" aria-label={tr("Które konta pokazać", "Which accounts to show")}>
          <button
            type="button"
            className="fin-segment__btn"
            aria-pressed={!includeInactive}
            onClick={() => setIncludeInactive(false)}
          >
            {tr("Aktywne", "Active")}
          </button>
          <button
            type="button"
            className="fin-segment__btn"
            aria-pressed={includeInactive}
            onClick={() => setIncludeInactive(true)}
          >
            {tr("Wszystkie", "All")}
          </button>
        </div>
        <div className="fin-actions">
          <Button
            variant="secondary"
            className="fin-btn-sm"
            onClick={() => {
              setSuggesting(true);
              setEditing(null);
            }}
          >
            {tr("Dodaj z podpowiedzi", "Add from suggestions")}
          </Button>
          <Button
            className="fin-btn-sm"
            onClick={() => {
              setEditing("new");
              setSuggesting(false);
              setNotice(null);
            }}
          >
            {tr("Nowe konto", "New account")}
          </Button>
        </div>
      </div>

      {notice && <p className="fin-notice">{notice}</p>}
      <FormErrors errors={errors} />

      {suggesting && (
        <SuggestionPicker
          title={tr("Konta z podpowiedzi", "Suggested accounts")}
          load={getAccountDefaults}
          label={(item) => item.name}
          detail={(item) => tr(`minimalne saldo ${formatMoney(item.minValue)}`, `minimum balance ${formatMoney(item.minValue)}`)}
          save={(item) => createAccount(item)}
          onChanged={() => {
            setNotice(tr("Dodano konta.", "Accounts added."));
            accounts.reload();
            onChanged?.();
          }}
          onClose={() => setSuggesting(false)}
        />
      )}

      {editing === "new" && (
        <section className="fin-subpanel">
          <AccountForm key="new" initial={null} onSaved={afterSave} onCancel={() => setEditing(null)} />
        </section>
      )}

      <Loaded load={accounts} label={tr("Ładowanie kont…", "Loading accounts…")}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState>{tr("Brak kont. Dodaj konto ręcznie albo z podpowiedzi.", "No accounts yet. Add one manually or from suggestions.")}</EmptyState>
          ) : (
            <ul className="fin-list">
              {items.map((account) => {
                const state = balances?.get(account.id);
                const negative = state !== undefined && state.currentState < 0;
                const belowMin = state !== undefined && state.currentState < state.minValue;
                const isEditing = editing !== null && editing !== "new" && editing.id === account.id;
                return (
                  <li
                    key={account.id}
                    className={cx("fin-row", !account.isActive && !isEditing && "fin-row--inactive", isEditing && "fin-row--editing")}
                  >
                    <div className="fin-row__main">
                      <strong>{account.name}</strong>
                      {account.description && <span className="muted small">{account.description}</span>}
                      <span className="muted small">
                        {tr("Minimalne saldo:", "Minimum balance:")} <Money value={account.minValue} />
                      </span>
                    </div>
                    <div className="fin-row__side">
                      {state !== undefined && (
                        <span className={cx("fin-amount", negative && "money--neg")}>{formatMoney(state.currentState)}</span>
                      )}
                      {negative && <span className="badge badge--danger">{tr("Saldo ujemne", "Negative balance")}</span>}
                      {belowMin && <span className="badge badge--warn">{tr("Poniżej minimum", "Below minimum")}</span>}
                      {!account.isActive && <span className="badge">{tr("Nieaktywne", "Inactive")}</span>}
                      <div className="fin-actions">
                        <Button
                          variant="ghost"
                          className="fin-btn-sm"
                          aria-expanded={isEditing}
                          onClick={() => {
                            setEditing(isEditing ? null : account);
                            setSuggesting(false);
                            setNotice(null);
                          }}
                        >
                          {isEditing ? tr("Zwiń", "Collapse") : tr("Edytuj", "Edit")}
                        </Button>
                        <Button
                          variant="ghost"
                          className="fin-btn-sm"
                          loading={busyId === account.id}
                          onClick={() => void toggleActive(account)}
                        >
                          {account.isActive ? tr("Dezaktywuj", "Deactivate") : tr("Aktywuj", "Activate")}
                        </Button>
                      </div>
                    </div>
                    {isEditing && (
                      <div className="fin-row__editor">
                        <AccountForm key={account.id} initial={account} onSaved={afterSave} onCancel={() => setEditing(null)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loaded>
    </div>
  );
}
