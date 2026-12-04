import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { createExpense, deleteExpense, getBudget, getExpense, updateExpense } from "./api";
import { accountOptions, errorList, toId } from "./helpers";
import { amountToInput, formatAmount, parseAmount, toCents, toDateInput, todayInput } from "./format";
import { useLoad } from "./useLoad";
import { EmptyState, FormErrors, InlineLoader, Loaded, SelectField, TextAreaField } from "./ui";
import type {
  AccountDto,
  BudgetCategoryDto,
  BudgetSummaryDto,
  ExpenseDto,
  ExpenseRequest,
  SplitDto,
} from "../lib/types";
import { tr } from "../i18n";

/** One split row in the form. Money is kept as typed. */
interface SplitLine {
  key: string;
  categoryId: number | null;
  name: string;
  /** Not edited here, but kept so that saving does not drop it. */
  description: string | null;
  value: string;
}

let splitSeq = 0;

function newSplit(value: string): SplitLine {
  splitSeq += 1;
  return { key: `split-${splitSeq}`, categoryId: null, name: "", description: null, value };
}

function splitFrom(split: SplitDto): SplitLine {
  return { ...newSplit(""), categoryId: split.categoryId, name: split.name ?? "", description: split.description, value: amountToInput(split.value) };
}

export interface ExpenseFormProps {
  budgets: BudgetSummaryDto[];
  accounts: AccountDto[];
  /** null = new expense */
  initial: ExpenseDto | null;
  defaultBudgetId: number | null;
  onSaved: (saved: ExpenseDto) => void;
  onDeleted: (id: number) => void;
  onCancel: () => void;
}

/**
 * Expense with its splits. The sum of the splits must equal the total (checked live and again on save).
 * While there is one split, its value follows the total.
 */
export function ExpenseForm({
  budgets,
  accounts,
  initial,
  defaultBudgetId,
  onSaved,
  onDeleted,
  onCancel,
}: ExpenseFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [budgetId, setBudgetId] = useState<number | null>(initial?.budgetId ?? defaultBudgetId);
  const [sourceId, setSourceId] = useState<number | null>(initial?.sourceAccountId ?? null);
  const [transferDate, setTransferDate] = useState(initial ? toDateInput(initial.transferDate) : todayInput());
  const [total, setTotal] = useState(initial ? amountToInput(initial.value) : "");
  const [splits, setSplits] = useState<SplitLine[]>(() =>
    initial && initial.splits.length > 0 ? initial.splits.map(splitFrom) : [newSplit("")],
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);

  // Categories come from the chosen budget. Ignore data of a budget that is no longer selected.
  const detail = useLoad(budgetId !== null ? () => getBudget(budgetId) : null, [budgetId]);
  const categories: BudgetCategoryDto[] | null =
    budgetId !== null && detail.data && detail.data.id === budgetId ? detail.data.categories : null;

  // A split whose category is not in the budget any more is cleared.
  useEffect(() => {
    if (categories === null) return;
    const allowed = new Set(categories.map((c) => c.categoryId));
    setSplits((prev) =>
      prev.some((s) => s.categoryId !== null && !allowed.has(s.categoryId))
        ? prev.map((s) => (s.categoryId !== null && !allowed.has(s.categoryId) ? { ...s, categoryId: null } : s))
        : prev,
    );
  }, [categories]);

  const totalValue = parseAmount(total);
  const splitCents = splits.reduce((sum, s) => sum + toCents(parseAmount(s.value) ?? 0), 0);
  const sumMismatch = totalValue !== null && splits.length > 0 && splitCents !== toCents(totalValue);

  function changeTotal(value: string) {
    setTotal(value);
    setSplits((prev) => (prev.length === 1 ? [{ ...prev[0], value }] : prev));
  }

  function addSplit() {
    const remainingCents = totalValue === null ? 0 : toCents(totalValue) - splitCents;
    const value = remainingCents > 0 ? amountToInput(remainingCents / 100) : "";
    setSplits((prev) => [...prev, newSplit(value)]);
  }

  function removeSplit(key: string) {
    setSplits((prev) => {
      const next = prev.filter((s) => s.key !== key);
      return next.length === 1 ? [{ ...next[0], value: total }] : next;
    });
  }

  function updateSplit(key: string, patch: Partial<SplitLine>) {
    setSplits((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  function collectProblems(): string[] {
    const problems: string[] = [];
    if (name.trim() === "") problems.push(tr("Podaj nazwę wydatku.", "Enter an expense name."));
    if (name.trim().length > 200) problems.push(tr("Nazwa wydatku może mieć najwyżej 200 znaków.", "The expense name can have at most 200 characters."));
    if (description.trim().length > 1000) problems.push(tr("Opis może mieć najwyżej 1000 znaków.", "The description can have at most 1000 characters."));
    if (totalValue === null || totalValue <= 0) problems.push(tr("Kwota wydatku musi być większa od zera.", "The expense amount must be greater than zero."));
    if (budgetId === null) problems.push(tr("Wybierz budżet.", "Choose a budget."));
    else if (categories === null) problems.push(tr("Poczekaj, aż załadują się kategorie budżetu.", "Wait until the budget categories have loaded."));
    if (sourceId === null) problems.push(tr("Wybierz konto, z którego zapłacono.", "Choose the account you paid from."));
    if (transferDate === "") problems.push(tr("Podaj datę wydatku.", "Enter the expense date."));
    if (splits.length === 0) problems.push(tr("Dodaj co najmniej jeden podział.", "Add at least one split."));

    const allowed = categories ? new Set(categories.map((c) => c.categoryId)) : null;
    for (const s of splits) {
      if (s.categoryId === null) problems.push(tr("Wybierz kategorię dla każdego podziału.", "Choose a category for every split."));
      else if (allowed && !allowed.has(s.categoryId)) {
        problems.push(tr("Podział zawiera kategorię, która nie należy do wybranego budżetu.", "A split uses a category that is not in the selected budget."));
      }
      const value = parseAmount(s.value);
      if (value === null || value <= 0) problems.push(tr("Każdy podział musi mieć kwotę większą od zera.", "Every split must have an amount greater than zero."));
    }
    if (sumMismatch) problems.push(tr("Suma podziałów musi być równa kwocie wydatku.", "The splits must add up to the expense amount."));

    return [...new Set(problems)];
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problems = collectProblems();
    if (problems.length > 0 || budgetId === null || sourceId === null || totalValue === null) {
      setErrors(problems);
      return;
    }

    const trimmedDescription = description.trim();
    const body: ExpenseRequest = {
      name: name.trim(),
      description: trimmedDescription === "" ? null : trimmedDescription,
      budgetId,
      sourceAccountId: sourceId,
      transferDate,
      value: totalValue,
      splits: splits.map((s) => ({
        categoryId: s.categoryId ?? 0,
        name: s.name.trim() === "" ? null : s.name.trim(),
        description: s.description,
        value: parseAmount(s.value) ?? 0,
      })),
    };

    setBusy("save");
    setErrors([]);
    try {
      const saved = initial ? await updateExpense(initial.id, body) : await createExpense(body);
      onSaved(saved);
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!initial) return;
    if (
      !window.confirm(
        tr(
          `Usunąć wydatek „${initial.name}”? Zniknie z zestawień i sum.`,
          `Delete the expense "${initial.name}"? It will disappear from reports and totals.`,
        ),
      )
    )
      return;
    setBusy("delete");
    setErrors([]);
    try {
      await deleteExpense(initial.id);
      onDeleted(initial.id);
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(null);
    }
  }

  const budgetChoices = budgets.filter((b) => b.isActive || b.id === budgetId);
  const accountChoices = accountOptions(accounts, initial?.sourceAccountId, sourceId);

  return (
    <form className="stack fin-form" onSubmit={(e) => void submit(e)} noValidate>
      <h3 className="fin-form__title">{initial ? tr("Edycja wydatku", "Edit expense") : tr("Nowy wydatek", "New expense")}</h3>
      <FormErrors errors={errors} />

      <div className="fin-grid-2">
        <Field
          label={tr("Nazwa wydatku", "Expense name")}
          name="expenseName"
          value={name}
          maxLength={200}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label={tr("Data", "Date")}
          name="expenseDate"
          type="date"
          value={transferDate}
          onChange={(e) => setTransferDate(e.target.value)}
        />
        <SelectField
          label={tr("Budżet", "Budget")}
          value={budgetId ?? ""}
          onChange={(e) => setBudgetId(toId(e.target.value))}
        >
          <option value="">{tr("— wybierz —", "— choose —")}</option>
          {budgetChoices.map((b) => (
            <option key={b.id} value={b.id}>{b.isActive ? b.name : tr(`${b.name} (nieaktywny)`, `${b.name} (inactive)`)}</option>
          ))}
        </SelectField>
        <SelectField
          label={tr("Konto, z którego zapłacono", "Paid from account")}
          value={sourceId ?? ""}
          onChange={(e) => setSourceId(toId(e.target.value))}
        >
          <option value="">{tr("— wybierz —", "— choose —")}</option>
          {accountChoices.map((a) => (
            <option key={a.id} value={a.id}>{a.isActive ? a.name : tr(`${a.name} (nieaktywne)`, `${a.name} (inactive)`)}</option>
          ))}
        </SelectField>
        <Field
          label={tr("Kwota całkowita (zł)", "Total amount (PLN)")}
          name="expenseTotal"
          type="number"
          step="0.01"
          inputMode="decimal"
          value={total}
          onChange={(e) => changeTotal(e.target.value)}
        />
      </div>

      <TextAreaField
        label={tr("Opis (opcjonalnie)", "Description (optional)")}
        name="expenseDescription"
        value={description}
        maxLength={1000}
        onChange={(e) => setDescription(e.target.value)}
      />

      <section className="stack">
        <h4 className="fin-subtitle">{tr("Podziały na kategorie", "Category splits")}</h4>
        {budgetId === null ? (
          <EmptyState>{tr("Wybierz budżet, aby zobaczyć jego kategorie.", "Choose a budget to see its categories.")}</EmptyState>
        ) : detail.error !== null ? (
          <Alert tone="error">{detail.error}</Alert>
        ) : categories === null ? (
          <InlineLoader label={tr("Ładowanie kategorii budżetu…", "Loading budget categories…")} />
        ) : categories.length === 0 ? (
          <EmptyState>{tr("Ten budżet nie ma kategorii.", "This budget has no categories.")}</EmptyState>
        ) : (
          splits.map((s, index) => (
            <div key={s.key} className="split-card">
              <SelectField
                label={tr(`Kategoria ${index + 1}`, `Category ${index + 1}`)}
                value={s.categoryId ?? ""}
                onChange={(e) => updateSplit(s.key, { categoryId: toId(e.target.value) })}
              >
                <option value="">{tr("— wybierz —", "— choose —")}</option>
                {categories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>{c.categoryName}</option>
                ))}
              </SelectField>
              <Field
                label={tr("Kwota podziału (zł)", "Split amount (PLN)")}
                type="number"
                step="0.01"
                inputMode="decimal"
                value={s.value}
                onChange={(e) => updateSplit(s.key, { value: e.target.value })}
              />
              <Field
                label={tr("Nazwa podziału (opcjonalnie)", "Split name (optional)")}
                value={s.name}
                maxLength={200}
                autoComplete="off"
                onChange={(e) => updateSplit(s.key, { name: e.target.value })}
              />
              <div>
                <Button
                  variant="ghost"
                  className="fin-btn-sm"
                  disabled={splits.length <= 1}
                  onClick={() => removeSplit(s.key)}
                >
                  {tr("Usuń podział", "Remove split")}
                </Button>
              </div>
            </div>
          ))
        )}
        <div>
          <Button
            variant="secondary"
            className="fin-btn-sm"
            disabled={categories === null || categories.length === 0}
            onClick={addSplit}
          >
            {tr("Dodaj podział", "Add split")}
          </Button>
        </div>
      </section>

      <div className="fin-split-check" aria-live="polite">
        <span>
          {tr("Suma podziałów:", "Splits total:")} <strong>{formatAmount(splitCents / 100)}</strong> {tr("z", "of")}{" "}
          <strong>{formatAmount(totalValue ?? 0)}</strong> {tr("zł", "PLN")}
        </span>
        {sumMismatch && <p className="field__error">{tr("Suma podziałów musi być równa kwocie wydatku.", "The splits must add up to the expense amount.")}</p>}
      </div>

      <div className="fin-actions">
        <Button type="submit" loading={busy === "save"}>{tr("Zapisz", "Save")}</Button>
        <Button variant="ghost" onClick={onCancel}>{tr("Anuluj", "Cancel")}</Button>
        {initial && (
          <Button variant="danger" loading={busy === "delete"} onClick={() => void remove()}>
            {tr("Usuń wydatek", "Delete expense")}
          </Button>
        )}
      </div>
    </form>
  );
}

export type ExpenseEditorProps = Omit<ExpenseFormProps, "initial"> & {
  /** null = new expense; otherwise the expense is loaded first. */
  expenseId: number | null;
};

export function ExpenseEditor({ expenseId, ...rest }: ExpenseEditorProps) {
  if (expenseId === null) return <ExpenseForm initial={null} {...rest} />;
  return <ExpenseLoader expenseId={expenseId} {...rest} />;
}

function ExpenseLoader({ expenseId, ...rest }: Omit<ExpenseFormProps, "initial"> & { expenseId: number }) {
  const load = useLoad(() => getExpense(expenseId), [expenseId]);
  return (
    <Loaded load={load} label={tr("Ładowanie wydatku…", "Loading expense…")}>
      {(dto) => <ExpenseForm initial={dto} {...rest} />}
    </Loaded>
  );
}
