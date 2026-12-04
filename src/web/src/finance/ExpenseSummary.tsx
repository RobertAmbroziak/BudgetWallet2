import type { SplitSummaryDto } from "../lib/types";
import { formatMoney, formatPercent } from "./format";
import { ProgressBar } from "./ui";
import { cx } from "../lib/cx";
import { tr } from "../i18n";

/**
 * Totals of the selected range: sum of splits, budget value, the share used and, when today is in the range,
 * the plan up to today (it follows the category thresholds, so it is not simply a fraction of the days).
 */
export function ExpenseSummary({ summary }: { summary: SplitSummaryDto }) {
  const hasBudget = summary.budgetValue > 0;
  const over = hasBudget && summary.percentage > 100;
  const difference = Math.abs(summary.budgetValue - summary.splitsValue);
  const planned = summary.plannedToDate;
  const aheadOfPlan = planned !== null && summary.splitsValue > planned;

  return (
    <div className="fin-summary">
      <div className="fin-stats">
        <Stat label={tr("Wydatki (podziały)", "Spent (splits)")} value={formatMoney(summary.splitsValue)} />
        <Stat label={tr("Wartość budżetu", "Budget value")} value={hasBudget ? formatMoney(summary.budgetValue) : "—"} />
        {planned !== null && hasBudget && (
          <Stat label={tr("Plan do dziś", "Plan to date")} value={formatMoney(planned)} tone={aheadOfPlan ? "danger" : undefined} />
        )}
        <Stat
          label={tr("Wykorzystanie", "Used")}
          value={hasBudget ? formatPercent(summary.percentage) : "—"}
          tone={over ? "danger" : undefined}
        />
      </div>

      {hasBudget ? (
        <>
          <ProgressBar percent={summary.percentage} label={tr("Wykorzystanie budżetu", "Budget used")} />
          <p className={cx("small", over ? "fin-summary__text--danger" : "muted")}>
            {over
              ? tr(`Przekroczono budżet o ${formatMoney(difference)}.`, `Budget exceeded by ${formatMoney(difference)}.`)
              : tr(`Pozostało ${formatMoney(difference)} z budżetu.`, `${formatMoney(difference)} of the budget left.`)}
            {planned !== null &&
              (aheadOfPlan
                ? tr(` Na dziś wydano o ${formatMoney(summary.splitsValue - planned)} więcej niż zakłada plan.`, ` So far you have spent ${formatMoney(summary.splitsValue - planned)} more than planned.`)
                : tr(` Na dziś jesteś ${formatMoney(planned - summary.splitsValue)} poniżej planu.`, ` So far you are ${formatMoney(planned - summary.splitsValue)} under plan.`))}
          </p>
        </>
      ) : (
        <p className="muted small">{tr("Dla tego filtra nie ma wartości budżetu do porównania.", "There is no budget value to compare with for this filter.")}</p>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "danger" }) {
  return (
    <div className="fin-stat">
      <span className="fin-stat__label">{label}</span>
      <span className={cx("fin-stat__value", tone === "danger" && "fin-stat__value--danger")}>{value}</span>
    </div>
  );
}
