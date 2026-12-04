import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Collapsible } from "../../components/ui/Collapsible";
import { Field } from "../../components/ui/Field";
import { getAccounts, getBudget, getBudgets, getCurrentBudget, getExpenses } from "../../finance/api";
import { ExpenseChart } from "../../finance/ExpenseChart";
import { ExpenseEditor } from "../../finance/ExpenseForm";
import { ExpenseSummary } from "../../finance/ExpenseSummary";
import { ExpenseTable } from "../../finance/ExpenseTable";
import { addDays, compareDates, formatMoney, formatPercent, todayInput, toDateInput, weekdayIndex } from "../../finance/format";
import { toId } from "../../finance/helpers";
import { useLoad } from "../../finance/useLoad";
import { EmptyState, Loaded, SelectField } from "../../finance/ui";
import type { AccountDto, BudgetSummaryDto } from "../../lib/types";
import { tr } from "../../i18n";

/** Range filter of the statistics. "custom" uses the two date inputs (both days included). */
type RangeKind = "all" | "toToday" | "week" | "last7" | "custom";

/** Range names in the current language (called at render time). */
function rangeLabels(): Record<RangeKind, string> {
  return {
    all: tr("Cały budżet", "Whole budget"),
    toToday: tr("Od początku do dziś", "From the start to today"),
    week: tr("Bieżący tydzień", "This week"),
    last7: tr("Ostatnie 7 dni", "Last 7 days"),
    custom: tr("Własny zakres", "Custom range"),
  };
}

interface Range {
  /** "yyyy-MM-dd", inclusive. */
  from: string;
  /** "yyyy-MM-dd", exclusive. */
  to: string;
}

/** Range of the filter inside the budget [budgetFrom, budgetTo). Null = the whole budget (or nothing to show). */
function resolveRange(
  kind: RangeKind,
  budgetFrom: string,
  budgetTo: string,
  custom: { from: string; to: string },
): Range | null {
  const today = todayInput();
  const clamp = (r: Range): Range | null => {
    const from = compareDates(r.from, budgetFrom) < 0 ? budgetFrom : r.from;
    const to = compareDates(r.to, budgetTo) > 0 ? budgetTo : r.to;
    return compareDates(from, to) < 0 ? { from, to } : null;
  };
  switch (kind) {
    case "all":
      return null;
    case "toToday":
      return clamp({ from: budgetFrom, to: addDays(today, 1) });
    case "week": {
      const monday = addDays(today, -weekdayIndex(today));
      return clamp({ from: monday, to: addDays(monday, 7) });
    }
    case "last7":
      return clamp({ from: addDays(today, -6), to: addDays(today, 1) });
    case "custom":
      if (!custom.from || !custom.to) return null;
      return clamp({ from: custom.from, to: addDays(custom.to, 1) });
  }
}

interface SetupData {
  budgets: BudgetSummaryDto[];
  currentBudgetId: number | null;
  accounts: AccountDto[];
}

async function loadSetup(): Promise<SetupData> {
  const [budgets, current, accounts] = await Promise.all([getBudgets(), getCurrentBudget(), getAccounts(true)]);
  return { budgets, currentBudgetId: current?.id ?? null, accounts };
}

/** Statistics view: budget, date range, category and account filters, summary, chart and expense table. */
export function ExpensesPage() {
  const setup = useLoad(loadSetup, []);
  return (
    <div className="stack-lg">
      <section className="greeting">
        <h1 className="page-title">{tr("Wydatki", "Expenses")}</h1>
        <p className="muted">
          {tr(
            "Wydatki porównane z planem budżetu: w całości, w wybranym zakresie dat, w kategorii lub na koncie.",
            "Spending compared with the budget plan: overall, in a date range, per category or per account.",
          )}
        </p>
      </section>
      <Loaded load={setup} label={tr("Ładowanie wydatków…", "Loading expenses…")}>
        {(data) => <ExpensesView setup={data} />}
      </Loaded>
    </div>
  );
}

function ExpensesView({ setup }: { setup: SetupData }) {
  // Explicit choices. null means "the default" (current budget, or the first one) or "all".
  const [pickedBudgetId, setPickedBudgetId] = useState<number | null>(null);
  const [rangeKind, setRangeKind] = useState<RangeKind>("all");
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [editor, setEditor] = useState<{ expenseId: number | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const defaultBudgetId = setup.currentBudgetId ?? setup.budgets[0]?.id ?? null;
  const budgetId = pickedBudgetId ?? defaultBudgetId;

  const detail = useLoad(budgetId !== null ? () => getBudget(budgetId) : null, [budgetId]);
  const budgetDetail = detail.data && detail.data.id === budgetId ? detail.data : null;

  const budgetFrom = budgetDetail ? toDateInput(budgetDetail.validFrom) : null;
  const budgetTo = budgetDetail ? toDateInput(budgetDetail.validTo) : null;
  const range = budgetFrom && budgetTo ? resolveRange(rangeKind, budgetFrom, budgetTo, customRange) : null;
  const rangeOutside = rangeKind !== "all" && budgetFrom !== null && range === null
    && (rangeKind !== "custom" || (customRange.from !== "" && customRange.to !== ""));

  const expenses = useLoad(
    budgetId !== null && !rangeOutside
      ? () => getExpenses({ budgetId, from: range?.from, to: range?.to, categoryId, accountId })
      : null,
    [budgetId, range?.from, range?.to, rangeOutside, categoryId, accountId],
  );

  // Scroll the form into view: on a phone it opens above the list, out of sight otherwise.
  useEffect(() => {
    if (editor) editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [editor]);

  if (budgetId === null || setup.budgets.length === 0) {
    return (
      <Card title={tr("Nie masz jeszcze budżetu", "You have no budget yet")}>
        <p className="muted">
          {tr(
            "Budżet określa limity kategorii. Dodaj go w zakładce Budżety, a potem wróć tutaj.",
            "A budget sets category limits. Add one in the Budgets tab, then come back here.",
          )}
        </p>
        <div>
          <Link to="/budzety" className="btn btn--primary"><span>{tr("Otwórz budżety", "Open budgets")}</span></Link>
        </div>
      </Card>
    );
  }

  function pickBudget(id: number | null) {
    setPickedBudgetId(id);
    setRangeKind("all");
    setCustomRange({ from: "", to: "" });
    setCategoryId(null);
  }

  const rangeNames = rangeLabels();
  const pickedBudget = setup.budgets.find((b) => b.id === budgetId);
  const filterMeta = [
    pickedBudget?.name,
    rangeKind !== "all" ? rangeNames[rangeKind] : null,
    categoryId !== null ? budgetDetail?.categories.find((c) => c.categoryId === categoryId)?.categoryName : null,
    accountId !== null ? setup.accounts.find((a) => a.id === accountId)?.name : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="stack">
      <div className="fin-toolbar fin-toolbar--end">
        <Button
          className="fin-btn-sm"
          onClick={() => {
            setNotice(null);
            setEditor({ expenseId: null });
          }}
        >
          {tr("Nowy wydatek", "New expense")}
        </Button>
      </div>

      <Collapsible title={tr("Filtr", "Filter")} meta={filterMeta} storageKey="expenses.filter">
        {detail.error !== null && <Alert tone="error">{detail.error}</Alert>}
        <div className="fin-filters">
          <SelectField label={tr("Budżet", "Budget")} value={budgetId} onChange={(e) => pickBudget(toId(e.target.value))}>
            {setup.budgets.map((b) => (
              <option key={b.id} value={b.id}>{b.isActive ? b.name : tr(`${b.name} (nieaktywny)`, `${b.name} (inactive)`)}</option>
            ))}
          </SelectField>

          <SelectField
            label={tr("Zakres", "Range")}
            value={rangeKind}
            disabled={!budgetDetail}
            onChange={(e) => {
              const kind = e.target.value as RangeKind;
              if (kind === "custom" && budgetFrom && budgetTo && customRange.from === "") {
                setCustomRange({ from: budgetFrom, to: addDays(budgetTo, -1) });
              }
              setRangeKind(kind);
            }}
          >
            {(Object.keys(rangeNames) as RangeKind[]).map((kind) => (
              <option key={kind} value={kind}>{rangeNames[kind]}</option>
            ))}
          </SelectField>

          {rangeKind === "custom" && (
            <>
              <Field
                label={tr("Od dnia", "From")}
                name="rangeFrom"
                type="date"
                value={customRange.from}
                min={budgetFrom ?? undefined}
                max={budgetTo ? addDays(budgetTo, -1) : undefined}
                onChange={(e) => {
                  const value = e.target.value;
                  setCustomRange((prev) => ({ ...prev, from: value }));
                }}
              />
              <Field
                label={tr("Do dnia (włącznie)", "To (inclusive)")}
                name="rangeTo"
                type="date"
                value={customRange.to}
                min={budgetFrom ?? undefined}
                max={budgetTo ? addDays(budgetTo, -1) : undefined}
                onChange={(e) => {
                  const value = e.target.value;
                  setCustomRange((prev) => ({ ...prev, to: value }));
                }}
              />
            </>
          )}

          <SelectField
            label={tr("Kategoria", "Category")}
            value={categoryId ?? ""}
            disabled={!budgetDetail}
            onChange={(e) => setCategoryId(toId(e.target.value))}
          >
            <option value="">{tr("Wszystkie", "All")}</option>
            {(budgetDetail?.categories ?? []).map((c) => (
              <option key={c.categoryId} value={c.categoryId}>{c.categoryName}</option>
            ))}
          </SelectField>

          <SelectField label={tr("Konto", "Account")} value={accountId ?? ""} onChange={(e) => setAccountId(toId(e.target.value))}>
            <option value="">{tr("Wszystkie", "All")}</option>
            {setup.accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.isActive ? a.name : tr(`${a.name} (nieaktywne)`, `${a.name} (inactive)`)}</option>
            ))}
          </SelectField>
        </div>

        <div className="fin-actions">
          <Button variant="secondary" className="fin-btn-sm" loading={expenses.loading} onClick={expenses.reload}>
            {tr("Pokaż", "Show")}
          </Button>
        </div>
      </Collapsible>

      {notice && <p className="fin-notice">{notice}</p>}
      {rangeOutside && <Alert tone="info">
          {tr(
            "Wybrany zakres jest pusty albo leży poza datami tego budżetu.",
            "The selected range is empty or outside the dates of this budget.",
          )}
        </Alert>}

      {editor !== null && (
        <div ref={editorRef}>
          <section className="card fin-card">
            <ExpenseEditor
              key={editor.expenseId ?? "new"}
              expenseId={editor.expenseId}
              budgets={setup.budgets}
              accounts={setup.accounts}
              defaultBudgetId={budgetId}
              onSaved={(saved) => {
                setEditor(null);
                setNotice(tr(`Zapisano wydatek „${saved.name}”.`, `Saved expense "${saved.name}".`));
                expenses.reload();
              }}
              onDeleted={() => {
                setEditor(null);
                setNotice(tr("Usunięto wydatek.", "Expense deleted."));
                expenses.reload();
              }}
              onCancel={() => setEditor(null)}
            />
          </section>
        </div>
      )}

      {!rangeOutside && (
        <Loaded load={expenses} label={tr("Ładowanie wydatków…", "Loading expenses…")}>
          {(data) => (
            <div className="stack">
              <Collapsible
                title={tr("Podsumowanie", "Summary")}
                meta={
                  data.summary.budgetValue > 0
                    ? `${formatMoney(data.summary.splitsValue)} · ${formatPercent(data.summary.percentage)}`
                    : formatMoney(data.summary.splitsValue)
                }
                storageKey="expenses.summary"
              >
                <ExpenseSummary summary={data.summary} />
              </Collapsible>

              {data.chart && (
                <Collapsible title={tr("Wykres", "Chart")} meta={tr("wydatki narastająco", "cumulative spending")} storageKey="expenses.chart">
                  <ExpenseChart chart={data.chart} />
                </Collapsible>
              )}

              <Collapsible title={tr("Tabela", "Table")} meta={tr(`${data.rows.length} poz.`, `${data.rows.length} items`)} storageKey="expenses.table">
                {data.rows.length === 0 ? (
                  <EmptyState>{tr("Brak wydatków dla wybranych filtrów.", "No expenses match the selected filters.")}</EmptyState>
                ) : (
                  <ExpenseTable
                    rows={data.rows}
                    onOpen={(transferId) => {
                      setNotice(null);
                      setEditor({ expenseId: transferId });
                    }}
                  />
                )}
              </Collapsible>
            </div>
          )}
        </Loaded>
      )}
    </div>
  );
}
