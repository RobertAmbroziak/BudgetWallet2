import { useState } from "react";
import { Button } from "../components/ui/Button";
import { BudgetEditor, type EditorTarget } from "./BudgetEditor";
import { cloneBudget, getBudgetProposal, getBudgets } from "./api";
import { formatRange } from "./format";
import { errorList } from "./helpers";
import { useLoad } from "./useLoad";
import { EmptyState, FormErrors, Loaded } from "./ui";
import { tr } from "../i18n";

/** Configuration tab: list of budgets. Opens the editor, creates a proposal or clones a budget. */
export function BudgetsPanel() {
  const budgets = useLoad(getBudgets, []);
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [busy, setBusy] = useState<number | "proposal" | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  async function openProposal() {
    setErrors([]);
    setNotice(null);
    setBusy("proposal");
    try {
      const request = await getBudgetProposal();
      setTarget({ kind: "request", request });
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(null);
    }
  }

  async function cloneAndOpen(id: number) {
    setErrors([]);
    setNotice(null);
    setBusy(id);
    try {
      const copy = await cloneBudget(id);
      setNotice(tr(`Utworzono budżet „${copy.name}”.`, `Created budget "${copy.name}".`));
      setTarget({ kind: "existing", id: copy.id });
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(null);
    }
  }

  if (target !== null) {
    return (
      <BudgetEditor
        target={target}
        onClose={() => {
          setTarget(null);
          budgets.reload();
        }}
      />
    );
  }

  return (
    <div className="stack-lg">
      <div className="fin-toolbar">
        <p className="muted small">
          {tr(
            "Budżet to limity kategorii na wybrany czas (np. miesiąc albo od 10. do 9. dnia). „Nowy budżet” proponuje kolejny okres po ostatnim budżecie, a „Klonuj” zapisuje następny budżet z tymi samymi limitami i progami.",
            "A budget sets category limits for a chosen period (e.g. a month, or from the 10th to the 9th). \"New budget\" proposes the next period after the latest budget, and \"Clone\" saves the next budget with the same limits and thresholds.",
          )}
        </p>
        <Button className="fin-btn-sm" loading={busy === "proposal"} onClick={() => void openProposal()}>
          {tr("Nowy budżet", "New budget")}
        </Button>
      </div>

      {notice && <p className="fin-notice">{notice}</p>}
      <FormErrors errors={errors} />

      <Loaded load={budgets} label={tr("Ładowanie budżetów…", "Loading budgets…")}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState>{tr("Nie masz jeszcze budżetu. Kliknij „Nowy budżet”, aby zaproponować pierwszy.", "You have no budget yet. Click \"New budget\" to propose the first one.")}</EmptyState>
          ) : (
            <ul className="fin-list">
              {items.map((budget) => (
                <li key={budget.id} className="fin-row">
                  <button
                    type="button"
                    className="fin-row__open"
                    onClick={() => setTarget({ kind: "existing", id: budget.id })}
                  >
                    <strong>{budget.name}</strong>
                    <span className="muted small">{formatRange(budget.validFrom, budget.validTo)}</span>
                  </button>
                  <div className="fin-row__side">
                    {budget.isActive ? <span className="badge badge--ok">{tr("Aktywny", "Active")}</span> : <span className="badge">{tr("Nieaktywny", "Inactive")}</span>}
                    <Button
                      variant="ghost"
                      className="fin-btn-sm"
                      loading={busy === budget.id}
                      onClick={() => void cloneAndOpen(budget.id)}
                    >
                      {tr("Klonuj", "Clone")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </div>
  );
}
