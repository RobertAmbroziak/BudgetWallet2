import { Fragment, useState } from "react";
import { Button } from "../components/ui/Button";
import { cx } from "../lib/cx";
import {
  MAX_THRESHOLDS,
  budgetDays,
  dateOfDay,
  parsedThresholds,
  plannedAt,
  thresholdErrors,
  type BudgetForm,
  type CategoryLine,
} from "./budgetForm";
import { formatDate, formatPercent, formatWhole, parseAmount } from "./format";
import { EmptyState, Money } from "./ui";
import { tr } from "../i18n";

/**
 * Category table of the budget editor. Each selected category can open its thresholds: points of the
 * planned spending curve ("by day 5 up to 1800"). On phones each row becomes a card (see .fin-table in index.css).
 */

interface CategoryTableProps {
  form: BudgetForm;
  onToggle: (categoryId: number, selected: boolean) => void;
  onLimit: (categoryId: number, value: string) => void;
  onAddThreshold: (categoryId: number) => void;
  onRemoveThreshold: (categoryId: number, key: string) => void;
  onThreshold: (categoryId: number, key: string, field: "day" | "value", value: string) => void;
  onSortThresholds: (categoryId: number) => void;
}

export function CategoryTable(props: CategoryTableProps) {
  const { form, onToggle, onLimit } = props;
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const days = budgetDays(form);
  const total = form.categories
    .filter((c) => c.selected)
    .reduce((sum, c) => sum + (parseAmount(c.maxValue) ?? 0), 0);

  if (form.categories.length === 0) {
    return <EmptyState>{tr("Brak kategorii. Dodaj kategorię w zakładce „Kategorie”.", "No categories. Add one in the \"Categories\" tab.")}</EmptyState>;
  }

  function toggleOpen(categoryId: number) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  return (
    <div className="fin-table-wrap">
      <table className="fin-table">
        <thead>
          <tr>
            <th scope="col">{tr("W budżecie", "In budget")}</th>
            <th scope="col">{tr("Kategoria", "Category")}</th>
            <th scope="col">{tr("Limit (zł)", "Limit (PLN)")}</th>
            <th scope="col">{tr("Plan w czasie", "Plan over time")}</th>
          </tr>
        </thead>
        <tbody>
          {form.categories.map((c) => {
            const limit = parseAmount(c.maxValue);
            const problems = c.selected && days >= 1 ? thresholdErrors(c, limit, days) : [];
            const isOpen = c.selected && open.has(c.categoryId);
            return (
              <Fragment key={c.categoryId}>
                <tr className={cx(!c.isActive && "fin-table__row--warn")}>
                  <td data-label={tr("W budżecie", "In budget")}>
                    <input
                      type="checkbox"
                      className="check__box"
                      aria-label={tr(`Uwzględnij kategorię ${c.name}`, `Include category ${c.name}`)}
                      checked={c.selected}
                      onChange={(e) => onToggle(c.categoryId, e.target.checked)}
                    />
                  </td>
                  <td data-label={tr("Kategoria", "Category")} className="fin-cell--title">
                    {c.name}
                    {!c.isActive && <span className="badge fin-badge-inline">nieaktywna</span>}
                  </td>
                  <td data-label={tr("Limit (zł)", "Limit (PLN)")}>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      className="field__input fin-input"
                      aria-label={tr(`Limit budżetu dla ${c.name}`, `Budget limit for ${c.name}`)}
                      value={c.maxValue}
                      disabled={!c.selected}
                      onChange={(e) => onLimit(c.categoryId, e.target.value)}
                    />
                  </td>
                  <td data-label={tr("Plan w czasie", "Plan over time")} className={cx(problems.length > 0 && "fin-cell--warn")}>
                    {c.selected ? (
                      <Button
                        variant="ghost"
                        className="fin-btn-sm"
                        aria-expanded={isOpen}
                        onClick={() => toggleOpen(c.categoryId)}
                      >
                        {c.thresholds.length === 0
                          ? tr("Liniowo", "Linear")
                          : tr(`Progi (${c.thresholds.length})`, `Thresholds (${c.thresholds.length})`)}
                        {problems.length > 0 && " ⚠"}
                      </Button>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
                {isOpen && (
                  <tr className="fin-thresholds-row">
                    <td colSpan={4}>
                      <ThresholdEditor {...props} line={c} limit={limit} days={days} problems={problems} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <p className="fin-table__footnote muted small">
        {tr("Suma limitów:", "Total of limits:")} <Money value={total} />
        {days > 0 && (
          <>
            {" · "}
            {tr(`budżet trwa ${days} ${days === 1 ? "dzień" : "dni"}`, `the budget lasts ${days} ${days === 1 ? "day" : "days"}`)}
          </>
        )}
      </p>
    </div>
  );
}

interface ThresholdEditorProps extends CategoryTableProps {
  line: CategoryLine;
  limit: number | null;
  days: number;
  problems: string[];
}

function ThresholdEditor({
  form,
  line,
  limit,
  days,
  problems,
  onAddThreshold,
  onRemoveThreshold,
  onThreshold,
  onSortThresholds,
}: ThresholdEditorProps) {
  const id = line.categoryId;
  const lastDate = dateOfDay(form, days);

  return (
    <div className="fin-thresholds">
      <p className="muted small">
        {tr(
          "Próg to kwota, którą łącznie można wydać do końca danego dnia budżetu. Między progami plan rośnie równomiernie. Bez progów plan jest liniowy od zera do limitu.",
          "A threshold is the total you can spend by the end of a given budget day. Between thresholds the plan grows evenly. Without thresholds the plan is linear from zero to the limit.",
        )}
      </p>

      {days >= 2 && limit !== null && limit > 0 && <CurvePreview line={line} limit={limit} days={days} />}

      {line.thresholds.length > 0 && (
        <ol className="fin-thresholds__list">
          {line.thresholds.map((t, index) => {
            const day = Number(t.day);
            const date = dateOfDay(form, day);
            const value = parseAmount(t.value);
            return (
              <li key={t.key} className="fin-thresholds__item">
                <label className="fin-thresholds__field">
                  <span className="fin-thresholds__label">{tr("Do dnia", "By day")}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={Math.max(1, days - 1)}
                    step={1}
                    className="field__input fin-input fin-input--day"
                    aria-label={tr(`${line.name}: dzień progu ${index + 1}`, `${line.name}: threshold ${index + 1} day`)}
                    value={t.day}
                    onChange={(e) => onThreshold(id, t.key, "day", e.target.value)}
                    onBlur={() => onSortThresholds(id)}
                  />
                  <span className="muted small">{date && day >= 1 && day < days ? formatDate(date) : "—"}</span>
                </label>
                <label className="fin-thresholds__field">
                  <span className="fin-thresholds__label">{tr("Łącznie do (zł)", "Total up to (PLN)")}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className="field__input fin-input"
                    aria-label={tr(`${line.name}: kwota progu ${index + 1}`, `${line.name}: threshold ${index + 1} amount`)}
                    value={t.value}
                    onChange={(e) => onThreshold(id, t.key, "value", e.target.value)}
                  />
                  <span className="muted small">
                    {value !== null && limit ? formatPercent((value / limit) * 100) : "—"}
                  </span>
                </label>
                <Button
                  variant="ghost"
                  className="fin-btn-sm"
                  aria-label={tr(`Usuń próg ${index + 1} kategorii ${line.name}`, `Remove threshold ${index + 1} of ${line.name}`)}
                  onClick={() => onRemoveThreshold(id, t.key)}
                >
                  {tr("Usuń", "Remove")}
                </Button>
              </li>
            );
          })}
          <li className="fin-thresholds__item fin-thresholds__item--end">
            <span>
              {tr("Dzień", "Day")} {days || "—"}
              {lastDate && <span className="muted small"> ({formatDate(lastDate)})</span>}
            </span>
            <span>
              {tr("pełny limit", "full limit")} {limit !== null ? <Money value={limit} /> : "—"}
            </span>
          </li>
        </ol>
      )}

      {problems.length > 0 && (
        <ul className="fin-thresholds__errors">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <div className="fin-actions">
        <Button
          variant="secondary"
          className="fin-btn-sm"
          disabled={days < 2 || line.thresholds.length >= MAX_THRESHOLDS}
          onClick={() => onAddThreshold(id)}
        >
          {tr("Dodaj próg", "Add threshold")}
        </Button>
      </div>
    </div>
  );
}

const PW = 320;
const PH = 120;
const PAD = { left: 44, right: 8, top: 8, bottom: 20 };

/** Small preview of the planned curve against the straight line. */
function CurvePreview({ line, limit, days }: { line: CategoryLine; limit: number; days: number }) {
  const thresholds = parsedThresholds(line);
  const w = PW - PAD.left - PAD.right;
  const h = PH - PAD.top - PAD.bottom;
  const x = (day: number) => PAD.left + (day / days) * w;
  const y = (value: number) => PAD.top + h - (Math.min(Math.max(value, 0), limit) / limit) * h;

  const corners = [0, ...thresholds.map((t) => t.day).filter((d) => d > 0 && d < days), days];
  const curve = corners
    .map((d) => `${x(d).toFixed(1)},${y(plannedAt(limit, thresholds, days, d)).toFixed(1)}`)
    .join(" ");

  return (
    <svg className="chart fin-thresholds__chart" viewBox={`0 0 ${PW} ${PH}`} role="img" aria-label={tr(`Plan wydatków kategorii ${line.name}`, `Spending plan for ${line.name}`)}>
      <line className="chart__grid" x1={PAD.left} x2={PW - PAD.right} y1={y(0)} y2={y(0)} />
      <line className="chart__grid" x1={PAD.left} x2={PW - PAD.right} y1={y(limit)} y2={y(limit)} />
      <text className="chart__tick chart__tick--sm" x={PAD.left - 6} y={y(limit) + 4} textAnchor="end">{formatWhole(limit)}</text>
      <text className="chart__tick chart__tick--sm" x={PAD.left - 6} y={y(0) + 4} textAnchor="end">0</text>
      <text className="chart__tick chart__tick--sm" x={x(0)} y={PH - 4} textAnchor="start">{tr("dzień 1", "day 1")}</text>
      <text className="chart__tick chart__tick--sm" x={x(days)} y={PH - 4} textAnchor="end">{tr(`dzień ${days}`, `day ${days}`)}</text>
      <line className="chart__line chart__line--linear" x1={x(0)} y1={y(0)} x2={x(days)} y2={y(limit)} />
      <polyline className="chart__line chart__line--budget-solid" points={curve} />
      {thresholds
        .filter((t) => t.day > 0 && t.day < days)
        .map((t) => (
          <circle key={t.day} className="chart__dot chart__dot--sm" cx={x(t.day)} cy={y(t.value)} r={3.5} />
        ))}
    </svg>
  );
}
