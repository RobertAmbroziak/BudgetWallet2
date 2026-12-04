import type { BudgetDto, BudgetRequest, BudgetThreshold } from "../lib/types";
import { addDays, amountToInput, daysBetween, formatAmount, parseAmount, toCents, toDateInput } from "./format";
import { tr } from "../i18n";

/**
 * Editor state for a budget and the rules that mirror Api/Finance/BudgetRules.cs (the server checks
 * them again). Money values and days are kept as typed strings until the request is built.
 *
 * A budget has one limit per category. Optional thresholds ("by day 5 up to 1800") bend the planned
 * spending curve: it grows linearly between (day 0, 0), each threshold and (last day, limit).
 */

export interface ThresholdLine {
  /** Stable React key. */
  key: string;
  /** Day of the budget, from 1, as typed. */
  day: string;
  /** Cumulative amount by the end of that day, as typed. */
  value: string;
}

export interface CategoryLine {
  categoryId: number;
  name: string;
  isActive: boolean;
  selected: boolean;
  /** Budget limit as typed. */
  maxValue: string;
  thresholds: ThresholdLine[];
}

export interface BudgetForm {
  id: number | null;
  name: string;
  description: string;
  validFrom: string;
  /** Exclusive: the first day after the budget. */
  validTo: string;
  isActive: boolean;
  categories: CategoryLine[];
}

/** Categories offered by the editor: the active ones plus any the budget still uses. */
export interface OfferedCategory {
  id: number;
  name: string;
  isActive: boolean;
}

export interface BudgetSource {
  id: number | null;
  request: BudgetRequest;
  categories: OfferedCategory[];
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_THRESHOLDS = 60;

let keySeq = 0;
function nextKey(): string {
  keySeq += 1;
  return `threshold-${keySeq}`;
}

export function requestFromDto(dto: BudgetDto): BudgetRequest {
  return {
    name: dto.name,
    description: dto.description,
    validFrom: toDateInput(dto.validFrom),
    validTo: toDateInput(dto.validTo),
    isActive: dto.isActive,
    categories: dto.categories.map((c) => ({
      categoryId: c.categoryId,
      maxValue: c.maxValue,
      thresholds: c.thresholds.map((t) => ({ day: t.day, value: t.value })),
    })),
  };
}

export function formFromSource(source: BudgetSource): BudgetForm {
  const req = source.request;
  const categories: CategoryLine[] = source.categories.map((c) => {
    const budgetCategory = req.categories.find((bc) => bc.categoryId === c.id);
    return {
      categoryId: c.id,
      name: c.name,
      isActive: c.isActive,
      selected: budgetCategory !== undefined,
      maxValue: budgetCategory ? amountToInput(budgetCategory.maxValue) : "",
      thresholds: [...(budgetCategory?.thresholds ?? [])]
        .sort((a, b) => a.day - b.day)
        .map((t) => ({ key: nextKey(), day: String(t.day), value: amountToInput(t.value) })),
    };
  });

  return {
    id: source.id,
    name: req.name,
    description: req.description ?? "",
    validFrom: toDateInput(req.validFrom),
    validTo: toDateInput(req.validTo),
    isActive: req.isActive,
    categories,
  };
}

export function selectedCategories(form: BudgetForm): CategoryLine[] {
  return form.categories.filter((c) => c.selected);
}

/** Number of days of the budget, or 0 while the dates are incomplete or reversed. */
export function budgetDays(form: BudgetForm): number {
  if (!DATE_PATTERN.test(form.validFrom) || !DATE_PATTERN.test(form.validTo)) return 0;
  return Math.max(0, daysBetween(form.validFrom, form.validTo));
}

/** Calendar date of a budget day (day 1 = the first day of the budget). */
export function dateOfDay(form: BudgetForm, day: number): string | null {
  if (!DATE_PATTERN.test(form.validFrom) || !Number.isInteger(day) || day < 1) return null;
  return addDays(form.validFrom, day - 1);
}

function parseDay(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(n) ? n : null;
}

/** Thresholds that parse, sorted by day. */
export function parsedThresholds(line: CategoryLine): BudgetThreshold[] {
  return line.thresholds
    .map((t) => ({ day: parseDay(t.day), value: parseAmount(t.value) }))
    .filter((t): t is BudgetThreshold => t.day !== null && t.value !== null)
    .sort((a, b) => a.day - b.day);
}

/**
 * Planned cumulative spending after `elapsedDays` full days (mirror of BudgetRules.PlannedAt):
 * linear between (0, 0), the thresholds and (totalDays, limit).
 */
export function plannedAt(limit: number, thresholds: BudgetThreshold[], totalDays: number, elapsedDays: number): number {
  if (totalDays <= 0) return limit;
  if (elapsedDays <= 0) return 0;
  if (elapsedDays >= totalDays) return limit;
  let prevDay = 0;
  let prevValue = 0;
  for (const t of [...thresholds].filter((x) => x.day > 0 && x.day < totalDays).sort((a, b) => a.day - b.day)) {
    if (elapsedDays <= t.day) return lerp(prevDay, prevValue, t.day, t.value, elapsedDays);
    prevDay = t.day;
    prevValue = t.value;
  }
  return lerp(prevDay, prevValue, totalDays, limit, elapsedDays);
}

function lerp(fromDay: number, fromValue: number, toDay: number, toValue: number, day: number): number {
  return toDay === fromDay ? toValue : fromValue + ((toValue - fromValue) * (day - fromDay)) / (toDay - fromDay);
}

/** Builds the request body. Does not validate: blank values become zero, unparseable thresholds are dropped. */
export function toRequest(form: BudgetForm): BudgetRequest {
  const description = form.description.trim();
  return {
    name: form.name.trim(),
    description: description === "" ? null : description,
    validFrom: form.validFrom,
    validTo: form.validTo,
    isActive: form.isActive,
    categories: selectedCategories(form).map((c) => ({
      categoryId: c.categoryId,
      maxValue: parseAmount(c.maxValue) ?? 0,
      thresholds: parsedThresholds(c),
    })),
  };
}

/** Client-side checks with the same messages as the server (BudgetRules.ValidateBudget). */
export function validateForm(form: BudgetForm): string[] {
  const errors: string[] = [];
  const name = form.name.trim();
  if (name === "") errors.push(tr("Podaj nazwę budżetu.", "Enter a budget name."));
  else if (name.length > 100) errors.push(tr("Nazwa budżetu może mieć najwyżej 100 znaków.", "The budget name can have at most 100 characters."));
  if (form.description.trim().length > 1000) errors.push(tr("Opis może mieć najwyżej 1000 znaków.", "The description can have at most 1000 characters."));

  const days = budgetDays(form);
  if (!DATE_PATTERN.test(form.validFrom) || !DATE_PATTERN.test(form.validTo)) {
    errors.push(tr("Podaj daty początku i końca budżetu.", "Enter the start and end dates of the budget."));
  } else if (days < 1) {
    errors.push(tr("Budżet musi trwać co najmniej jeden dzień.", "A budget must last at least one day."));
  } else if (days > 366) {
    errors.push(tr("Budżet może trwać najwyżej rok.", "A budget can last at most one year."));
  }

  const selected = selectedCategories(form);
  if (selected.length === 0) errors.push(tr("Budżet musi mieć co najmniej jedną kategorię.", "A budget must have at least one category."));

  for (const c of selected) {
    if (!c.isActive) errors.push(tr(`Kategoria „${c.name}” jest nieaktywna. Odznacz ją, aby zapisać budżet.`, `The category "${c.name}" is inactive. Untick it to save the budget.`));
    const limit = parseAmount(c.maxValue);
    if (limit === null) errors.push(`Podaj limit dla kategorii „${c.name}”.`);
    else if (limit <= 0) errors.push(tr("Limit każdej kategorii musi być większy od zera.", "Every category limit must be greater than zero."));
    if (days >= 1) errors.push(...thresholdErrors(c, limit, days));
  }

  return [...new Set(errors)];
}

/** Problems of the thresholds of one category (also shown next to the category in the editor). */
export function thresholdErrors(c: CategoryLine, limit: number | null, days: number): string[] {
  const errors: string[] = [];
  if (c.thresholds.length === 0) return errors;
  if (c.thresholds.length > MAX_THRESHOLDS) errors.push(tr(`Kategoria może mieć najwyżej ${MAX_THRESHOLDS} progów.`, `A category can have at most ${MAX_THRESHOLDS} thresholds.`));

  const parsed: BudgetThreshold[] = [];
  for (const t of c.thresholds) {
    const day = parseDay(t.day);
    const value = parseAmount(t.value);
    if (day === null || value === null) {
      errors.push(tr(`Uzupełnij dzień i kwotę każdego progu w kategorii „${c.name}”.`, `Fill in the day and amount of every threshold in "${c.name}".`));
      continue;
    }
    if (day < 1 || day >= days) {
      errors.push(
        tr(
          `Dzień progu musi być między 1 a ${days - 1} (ostatni dzień budżetu to zawsze pełny limit).`,
          `A threshold day must be between 1 and ${days - 1} (the last day of the budget is always the full limit).`,
        ),
      );
    }
    if (value < 0) errors.push(tr("Kwota progu nie może być ujemna.", "A threshold amount cannot be negative."));
    if (limit !== null && toCents(value) > toCents(limit)) {
      errors.push(
        tr(
          `Kwota progu w kategorii „${c.name}” (${formatAmount(value)} zł) jest większa niż limit.`,
          `A threshold amount in "${c.name}" (PLN ${formatAmount(value)}) is greater than the limit.`,
        ),
      );
    }
    parsed.push({ day, value });
  }

  if (new Set(parsed.map((t) => t.day)).size !== parsed.length) {
    errors.push(tr("Dzień progu nie może się powtarzać w jednej kategorii.", "A threshold day cannot repeat within one category."));
  }
  const ordered = [...parsed].sort((a, b) => a.day - b.day);
  if (ordered.some((t, i) => i > 0 && t.value < ordered[i - 1].value)) {
    errors.push(tr("Kwoty progów muszą rosnąć (lub być równe) wraz z kolejnymi dniami.", "Threshold amounts must rise (or stay equal) with later days."));
  }
  return errors;
}

export function setCategorySelected(form: BudgetForm, categoryId: number, selected: boolean): BudgetForm {
  return updateCategory(form, categoryId, (c) => ({ ...c, selected }));
}

export function setCategoryLimit(form: BudgetForm, categoryId: number, value: string): BudgetForm {
  return updateCategory(form, categoryId, (c) => ({ ...c, maxValue: value }));
}

/**
 * Adds a threshold halfway between the last threshold (or the start) and the end of the budget, with the
 * amount the current curve already plans for that day, so adding it does not change the plan.
 */
export function addThreshold(form: BudgetForm, categoryId: number): BudgetForm {
  const days = budgetDays(form);
  return updateCategory(form, categoryId, (c) => {
    const parsed = parsedThresholds(c);
    const lastDay = parsed.length > 0 ? parsed[parsed.length - 1].day : 0;
    const day = days >= 2 ? Math.min(days - 1, Math.max(1, Math.round((lastDay + days) / 2))) : 1;
    const limit = parseAmount(c.maxValue) ?? 0;
    const value = Math.round(plannedAt(limit, parsed, days, day) * 100) / 100;
    return { ...c, thresholds: [...c.thresholds, { key: nextKey(), day: String(day), value: amountToInput(value) }] };
  });
}

export function removeThreshold(form: BudgetForm, categoryId: number, key: string): BudgetForm {
  return updateCategory(form, categoryId, (c) => ({ ...c, thresholds: c.thresholds.filter((t) => t.key !== key) }));
}

export function setThreshold(
  form: BudgetForm,
  categoryId: number,
  key: string,
  field: "day" | "value",
  value: string,
): BudgetForm {
  return updateCategory(form, categoryId, (c) => ({
    ...c,
    thresholds: c.thresholds.map((t) => (t.key === key ? { ...t, [field]: value } : t)),
  }));
}

/** Orders the thresholds by day (done when a day input loses focus, so typing is not interrupted). */
export function sortThresholds(form: BudgetForm, categoryId: number): BudgetForm {
  return updateCategory(form, categoryId, (c) => ({
    ...c,
    thresholds: [...c.thresholds].sort((a, b) => (parseDay(a.day) ?? Infinity) - (parseDay(b.day) ?? Infinity)),
  }));
}

function updateCategory(form: BudgetForm, categoryId: number, change: (c: CategoryLine) => CategoryLine): BudgetForm {
  return { ...form, categories: form.categories.map((c) => (c.categoryId === categoryId ? change(c) : c)) };
}
