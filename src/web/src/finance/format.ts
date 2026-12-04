/** Formatting and date/money helpers for the finance UI. Dates are "yyyy-MM-dd" strings. */

import { getLang, locale } from "../i18n";

/** Formatters for the current language; rebuilt only when the language changes. */
let cached: { lang: string; money: Intl.NumberFormat; amount: Intl.NumberFormat; whole: Intl.NumberFormat; percent: Intl.NumberFormat } | null = null;

function formatters() {
  const lang = getLang();
  if (cached?.lang !== lang) {
    const loc = locale();
    cached = {
      lang,
      money: new Intl.NumberFormat(loc, { style: "currency", currency: "PLN" }),
      amount: new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      whole: new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }),
      percent: new Intl.NumberFormat(loc, { maximumFractionDigits: 1 }),
    };
  }
  return cached;
}

export function formatMoney(value: number): string {
  return formatters().money.format(value);
}

/** Number with two decimals and no currency sign, e.g. "1 234,50". */
export function formatAmount(value: number): string {
  return formatters().amount.format(value);
}

export function formatWhole(value: number): string {
  return formatters().whole.format(value);
}

export function formatPercent(value: number): string {
  return `${formatters().percent.format(value)}%`;
}

/** Value for a money input: always two decimals, dot separator (required by type="number"). */
export function amountToInput(value: number): string {
  return value.toFixed(2);
}

/** Parses the text of a money input. Returns null when empty or not a number. */
export function parseAmount(text: string | undefined): number | null {
  if (text === undefined) return null;
  const normalized = text.trim().replace(",", ".");
  if (normalized === "") return null;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return Math.round(Number((n * 100).toFixed(6))) / 100;
}

/** Money as integer cents, for exact comparisons (the server compares with cents too). */
export function toCents(value: number): number {
  return Math.round(Number((value * 100).toFixed(6)));
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function dateParts(date: string): [number, number, number] {
  const [y = 0, m = 0, d = 0] = date.slice(0, 10).split("-").map(Number);
  return [y, m, d];
}

/** "2026-11-01T00:00:00" -> "01.11.2026" (Polish) or "01/11/2026" (English). */
export function formatDate(date: string): string {
  const [y, m, d] = dateParts(date);
  const sep = getLang() === "en" ? "/" : ".";
  return `${pad(d)}${sep}${pad(m)}${sep}${y}`;
}

/** Date part of an API value, ready for <input type="date">. */
export function toDateInput(date: string): string {
  return date.slice(0, 10);
}

export function todayInput(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Adds days to a "yyyy-MM-dd" string (calendar arithmetic, no time zones). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = dateParts(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Days of [from, to); the end date is exclusive. */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = dateParts(from);
  const [y2, m2, d2] = dateParts(to);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Day of the week, Monday = 0. */
export function weekdayIndex(date: string): number {
  const [y, m, d] = dateParts(date);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Budget range as shown in lists (the end day is included there). */
export function formatRange(from: string, exclusiveTo: string): string {
  return `${formatDate(from)} – ${formatDate(addDays(exclusiveTo, -1))}`;
}

/** Compares two "yyyy-MM-dd" strings (also works for ISO timestamps). */
export function compareDates(a: string, b: string): number {
  const x = a.slice(0, 10);
  const y = b.slice(0, 10);
  return x < y ? -1 : x > y ? 1 : 0;
}
