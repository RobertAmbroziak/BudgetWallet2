import type { ExpenseRowDto } from "../lib/types";
import { formatDate, formatPercent } from "./format";
import { Money } from "./ui";
import { tr } from "../i18n";

/**
 * Expense rows (one per split). Wide table on desktop; on phones each row is a card (see .fin-table).
 * Clicking a row opens the expense for editing.
 */
export function ExpenseTable({ rows, onOpen }: { rows: ExpenseRowDto[]; onOpen: (transferId: number) => void }) {
  return (
    <div className="fin-table-wrap">
      <table className="fin-table fin-table--expenses">
        <thead>
          <tr>
            <th scope="col">{tr("Data", "Date")}</th>
            <th scope="col">{tr("Wydatek", "Expense")}</th>
            <th scope="col">{tr("Kategoria", "Category")}</th>
            <th scope="col">{tr("Konto", "Account")}</th>
            <th scope="col" className="fin-num">{tr("Kwota podziału", "Split amount")}</th>
            <th scope="col" className="fin-num">{tr("% budżetu", "% of budget")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.splitId}
              className="fin-row-link"
              onClick={() => onOpen(row.transferId)}
              title={tr("Kliknij, aby edytować", "Click to edit")}
            >
              <td data-label={tr("Data", "Date")}>{formatDate(row.transferDate)}</td>
              <td data-label={tr("Wydatek", "Expense")} className="fin-cell--title">
                {/* The click bubbles up to the row, which opens the expense. */}
                <button type="button" className="fin-link">{row.transferName}</button>
                {row.splitName && <span className="muted small"> · {row.splitName}</span>}
              </td>
              <td data-label={tr("Kategoria", "Category")}>{row.categoryName}</td>
              <td data-label={tr("Konto", "Account")}>{row.accountName || "—"}</td>
              <td data-label={tr("Kwota podziału", "Split amount")} className="fin-num">
                <Money value={row.splitValue} />
              </td>
              <td data-label={tr("% budżetu", "% of budget")} className="fin-num">{formatPercent(row.percentOfBudget)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
