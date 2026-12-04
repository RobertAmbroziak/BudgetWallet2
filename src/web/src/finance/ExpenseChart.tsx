import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ChartDto } from "../lib/types";
import { cx } from "../lib/cx";
import { formatMoney, formatWhole } from "./format";
import { EmptyState } from "./ui";
import { locale, tr } from "../i18n";

/**
 * Hand-made SVG line chart: cumulative spending (solid line over a soft gradient) against the cumulative
 * budget plan (dashed). A crosshair follows the pointer (or arrow keys) and the readout above the plot
 * shows both values for that day; with no pointer it shows the last day. Scales with its container.
 */

const WIDTH = 640;
const HEIGHT = 280;
const LEFT = 56;
const RIGHT = 12;
const TOP = 14;
const BOTTOM = 30;
const X_LABELS = 7;
const Y_STEPS = 4;

/** Rounds a step up to 1, 2, 2.5 or 5 times a power of ten, so the gridlines land on round numbers. */
function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / magnitude;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return step * magnitude;
}

/** Indexes of the x labels: all of them when there are few, otherwise about seven spread evenly. */
function labelIndexes(count: number): number[] {
  if (count <= X_LABELS) return Array.from({ length: count }, (_, i) => i);
  const indexes = new Set<number>();
  for (let k = 0; k < X_LABELS; k += 1) {
    indexes.add(Math.round((k * (count - 1)) / (X_LABELS - 1)));
  }
  return [...indexes];
}

/** Axis label: whole złoty, thousands shortened ("12,5 tys." / "12.5k"). */
function axisLabel(value: number): string {
  const thousands = tr(" tys.", "k");
  if (Math.abs(value) >= 10000) return `${formatWhole(value / 1000)}${thousands}`;
  if (Math.abs(value) >= 1000) return `${(value / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 })}${thousands}`;
  return formatWhole(value);
}

export function ExpenseChart({ chart }: { chart: ChartDto }) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);

  const count = chart.labels.length;
  if (count === 0) return <EmptyState>{tr("Brak dni w wybranym zakresie.", "No days in the selected range.")}</EmptyState>;

  const step = niceStep(Math.max(0, ...chart.budget, ...chart.spent) / Y_STEPS);
  const max = step * Y_STEPS;
  const plotWidth = WIDTH - LEFT - RIGHT;
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const last = count - 1;

  const x = (i: number) => (count === 1 ? LEFT + plotWidth / 2 : LEFT + (i * plotWidth) / last);
  const y = (value: number) => TOP + plotHeight - (value / max) * plotHeight;
  const path = (series: number[]) =>
    series.map((value, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(value).toFixed(1)}`).join(" ");

  const spentPath = path(chart.spent);
  const areaPath = `${spentPath} L${x(last).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const yTicks = Array.from({ length: Y_STEPS + 1 }, (_, k) => k * step);

  const active = hover ?? last;
  const spent = chart.spent[active] ?? 0;
  const planned = chart.budget[active] ?? 0;
  const over = spent > planned;

  function indexFromPointer(e: PointerEvent<SVGSVGElement>): number {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    if (count === 1) return 0;
    const i = Math.round(((svgX - LEFT) / plotWidth) * last);
    return Math.max(0, Math.min(last, i));
  }

  function onKeyDown(e: KeyboardEvent<SVGSVGElement>) {
    const current = hover ?? last;
    let next: number | null = null;
    if (e.key === "ArrowLeft") next = Math.max(0, current - 1);
    else if (e.key === "ArrowRight") next = Math.min(last, current + 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Escape") {
      setHover(null);
      return;
    }
    if (next !== null) {
      e.preventDefault();
      setHover(next);
    }
  }

  return (
    <figure className="chart-wrap">
      <div className="chart-readout" aria-live="polite">
        <span className="chart-readout__date">{chart.labels[active]}</span>
        <span className="chart-readout__item">
          <span className="chart-key chart-key--spent" aria-hidden="true" />
          <strong className={cx(over && "money--neg")}>{formatMoney(spent)}</strong>
          <span className="muted">{tr("wydano", "spent")}</span>
        </span>
        <span className="chart-readout__item">
          <span className="chart-key chart-key--budget" aria-hidden="true" />
          <strong>{formatMoney(planned)}</strong>
          <span className="muted">{tr("plan", "plan")}</span>
        </span>
        <span className={cx("chart-readout__diff", over ? "money--neg" : "money--pos")}>
          {over
            ? tr(`+${formatMoney(spent - planned)} ponad plan`, `+${formatMoney(spent - planned)} over plan`)
            : tr(`${formatMoney(planned - spent)} poniżej planu`, `${formatMoney(planned - spent)} under plan`)}
        </span>
      </div>

      <svg
        className="chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        tabIndex={0}
        aria-label={tr(
          "Wykres wydatków narastająco względem planu budżetu. Strzałki w lewo i w prawo zmieniają dzień.",
          "Cumulative spending against the budget plan. Left and right arrow keys change the day.",
        )}
        onPointerMove={(e) => setHover(indexFromPointer(e))}
        onPointerDown={(e) => setHover(indexFromPointer(e))}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setHover(null);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8641f" stopOpacity="0.32" />
            <stop offset="1" stopColor="#e8641f" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((value) => (
          <g key={value}>
            <line
              className={cx("chart__grid", value === 0 && "chart__grid--base")}
              x1={LEFT}
              x2={WIDTH - RIGHT}
              y1={y(value)}
              y2={y(value)}
            />
            <text className="chart__tick" x={LEFT - 10} y={y(value) + 4} textAnchor="end">
              {axisLabel(value)}
            </text>
          </g>
        ))}

        {labelIndexes(count).map((i) => (
          <text
            key={i}
            className="chart__tick"
            x={x(i)}
            y={HEIGHT - 8}
            textAnchor={count > 1 && i === 0 ? "start" : count > 1 && i === last ? "end" : "middle"}
          >
            {chart.labels[i]}
          </text>
        ))}

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path className="chart__line chart__line--budget" d={path(chart.budget)} />
        <path className="chart__line chart__line--spent" d={spentPath} />

        {hover !== null && (
          <line className="chart__crosshair" x1={x(active)} x2={x(active)} y1={TOP} y2={TOP + plotHeight} />
        )}
        <circle className="chart__dot chart__dot--budget" cx={x(active)} cy={y(planned)} r={4.5} />
        <circle className="chart__dot chart__dot--spent" cx={x(active)} cy={y(spent)} r={5} />
      </svg>

      <figcaption className="fin-legend">
        <span className="fin-legend__item">
          <span className="chart-key chart-key--spent" aria-hidden="true" />
          {tr("Wydatki (narastająco)", "Spending (cumulative)")}
        </span>
        <span className="fin-legend__item">
          <span className="chart-key chart-key--budget" aria-hidden="true" />
          {tr("Plan budżetu (narastająco, z progami)", "Budget plan (cumulative, with thresholds)")}
        </span>
      </figcaption>
    </figure>
  );
}
