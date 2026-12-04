import { useMemo, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Collapsible } from "../../components/ui/Collapsible";
import { useSectionOpen } from "../../lib/useSectionOpen";
import { AccountsPanel } from "../../finance/AccountsPanel";
import { deleteTransfer, getAccountStates, getAccounts, getTransfers } from "../../finance/api";
import { formatDate, formatMoney } from "../../finance/format";
import { errorList } from "../../finance/helpers";
import { TransferForm } from "../../finance/TransferForm";
import { useLoad } from "../../finance/useLoad";
import { EmptyState, FormErrors, Loaded } from "../../finance/ui";
import { cx } from "../../lib/cx";
import type { AccountStateDto, InternalDto } from "../../lib/types";
import { tr } from "../../i18n";

/** Accounts with balances, deposits and internal transfers. Each part folds away. */
export function AccountStatesPage() {
  const states = useLoad(getAccountStates, []);
  const accounts = useLoad(() => getAccounts(false), []);
  const transfers = useLoad(getTransfers, []);

  const [formOpen, setFormOpen] = useSectionOpen("accounts.transfer");
  const [editing, setEditing] = useState<InternalDto | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const balances = useMemo(
    () => new Map<number, AccountStateDto>((states.data ?? []).map((s) => [s.accountId, s])),
    [states.data],
  );
  const total = (states.data ?? []).filter((s) => s.isActive).reduce((sum, s) => sum + s.currentState, 0);
  const activeTransfers = (transfers.data ?? []).filter((t) => t.isActive);

  function openForm(transfer: InternalDto | null) {
    setEditing(transfer);
    setFormKey((k) => k + 1);
    setNotice(null);
    setErrors([]);
  }

  function refreshAll() {
    states.reload();
    transfers.reload();
  }

  async function remove(transfer: InternalDto) {
    if (
      !window.confirm(
        tr(
          `Usunąć operację „${transfer.name}” z dnia ${formatDate(transfer.transferDate)}?`,
          `Delete the transaction "${transfer.name}" from ${formatDate(transfer.transferDate)}?`,
        ),
      )
    )
      return;
    setErrors([]);
    setNotice(null);
    setDeletingId(transfer.id);
    try {
      await deleteTransfer(transfer.id);
      if (editing?.id === transfer.id) openForm(null);
      setNotice(tr("Usunięto operację.", "Transaction deleted."));
      refreshAll();
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="stack-lg">
      <section className="greeting">
        <h1 className="page-title">{tr("Konta", "Accounts")}</h1>
        <p className="muted">{tr("Saldo liczone z operacji: wpłat, przelewów i wydatków.", "Balances are calculated from transactions: deposits, transfers and expenses.")}</p>
      </section>

      <div className="stack">
        <Collapsible
          title={tr("Lista kont", "Account list")}
          meta={states.data ? tr(`razem ${formatMoney(total)}`, `total ${formatMoney(total)}`) : undefined}
          storageKey="accounts.list"
        >
          <AccountsPanel
            balances={balances}
            onChanged={() => {
              states.reload();
              accounts.reload();
            }}
          />
        </Collapsible>

        {(notice || errors.length > 0) && (
          <div className="stack">
            {notice && <Alert tone="success">{notice}</Alert>}
            <FormErrors errors={errors} />
          </div>
        )}

        <Collapsible
          title={editing ? tr("Edycja operacji", "Edit transaction") : tr("Wpłata / przelew", "Deposit / transfer")}
          open={formOpen}
          onOpenChange={setFormOpen}
        >
          <Loaded load={accounts} label={tr("Ładowanie kont…", "Loading accounts…")}>
            {(list) => (
              <TransferForm
                key={formKey}
                accounts={list}
                initial={editing}
                onSaved={(saved) => {
                  const message = editing
                    ? tr(`Zapisano operację „${saved.name}”.`, `Saved transaction "${saved.name}".`)
                    : tr(`Dodano operację „${saved.name}”.`, `Added transaction "${saved.name}".`);
                  openForm(null); // clears the notice, so the message is set after it
                  setNotice(message);
                  refreshAll();
                }}
                onCancel={() => openForm(null)}
              />
            )}
          </Loaded>
        </Collapsible>

        <Collapsible
          title={tr("Operacje", "Transactions")}
          meta={transfers.data ? tr(`${activeTransfers.length} poz.`, `${activeTransfers.length} items`) : undefined}
          storageKey="accounts.transfers"
        >
          <Loaded load={transfers} label={tr("Ładowanie operacji…", "Loading transactions…")}>
            {() =>
              activeTransfers.length === 0 ? (
                <EmptyState>{tr("Nie ma jeszcze żadnych wpłat ani przelewów.", "No deposits or transfers yet.")}</EmptyState>
              ) : (
                <TransferTable
                  rows={activeTransfers}
                  selectedId={editing?.id ?? null}
                  deletingId={deletingId}
                  onEdit={(t) => {
                    openForm(t);
                    setFormOpen(true);
                  }}
                  onDelete={(t) => void remove(t)}
                />
              )
            }
          </Loaded>
        </Collapsible>
      </div>
    </div>
  );
}

function TransferTable({
  rows,
  selectedId,
  deletingId,
  onEdit,
  onDelete,
}: {
  rows: InternalDto[];
  selectedId: number | null;
  deletingId: number | null;
  onEdit: (t: InternalDto) => void;
  onDelete: (t: InternalDto) => void;
}) {
  return (
    <div className="fin-table-wrap">
      <table className="fin-table fin-table--transfers">
        <thead>
          <tr>
            <th scope="col">{tr("Data", "Date")}</th>
            <th scope="col">{tr("Operacja", "Transaction")}</th>
            <th scope="col">{tr("Rodzaj", "Type")}</th>
            <th scope="col">{tr("Konta", "Accounts")}</th>
            <th scope="col" className="fin-num">{tr("Kwota", "Amount")}</th>
            <th scope="col"><span className="sr-only">{tr("Akcje", "Actions")}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className={cx(selectedId === t.id && "fin-table__row--selected")}>
              <td data-label={tr("Data", "Date")}>{formatDate(t.transferDate)}</td>
              <td data-label={tr("Operacja", "Transaction")} className="fin-cell--title">
                <strong>{t.name}</strong>
                {t.description && <span className="muted small"> · {t.description}</span>}
              </td>
              <td data-label={tr("Rodzaj", "Type")}>{t.type === "deposit" ? tr("Wpłata", "Deposit") : tr("Przelew", "Transfer")}</td>
              <td data-label={tr("Konta", "Accounts")}>
                {t.type === "deposit"
                  ? `→ ${t.destinationAccountName ?? "—"}`
                  : `${t.sourceAccountName ?? "—"} → ${t.destinationAccountName ?? "—"}`}
              </td>
              <td
                data-label={tr("Kwota", "Amount")}
                className={cx(
                  "fin-num",
                  t.type === "deposit" && t.value > 0 && "money--pos",
                  t.type === "deposit" && t.value < 0 && "money--neg",
                )}
              >
                {formatMoney(t.value)}
              </td>
              <td data-label="" className="fin-cell--actions">
                <div className="fin-actions">
                  <Button variant="ghost" className="fin-btn-sm" onClick={() => onEdit(t)}>
                    {tr("Edytuj", "Edit")}
                  </Button>
                  <Button
                    variant="danger"
                    className="fin-btn-sm"
                    loading={deletingId === t.id}
                    onClick={() => onDelete(t)}
                  >
                    {tr("Usuń", "Delete")}
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
