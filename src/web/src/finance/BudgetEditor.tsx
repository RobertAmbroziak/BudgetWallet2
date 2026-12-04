import { useState } from "react";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { createBudget, getBudget, getCategories, updateBudget, validateBudget } from "./api";
import {
  addThreshold,
  formFromSource,
  removeThreshold,
  requestFromDto,
  setCategoryLimit,
  setCategorySelected,
  setThreshold,
  sortThresholds,
  toRequest,
  validateForm,
  type BudgetForm,
  type BudgetSource,
} from "./budgetForm";
import { CategoryTable } from "./BudgetTables";
import { errorList } from "./helpers";
import { useLoad } from "./useLoad";
import { CheckboxField, FormErrors, Loaded, TextAreaField } from "./ui";
import type { BudgetRequest } from "../lib/types";
import { tr } from "../i18n";

/** Where the editor starts: a saved budget, or an unsaved request (proposal). */
export type EditorTarget =
  | { kind: "existing"; id: number }
  | { kind: "request"; request: BudgetRequest };

async function loadSource(target: EditorTarget): Promise<BudgetSource> {
  const [request, all] = await Promise.all([
    target.kind === "existing" ? getBudget(target.id).then(requestFromDto) : Promise.resolve(target.request),
    getCategories(true),
  ]);
  const used = new Set(request.categories.map((c) => c.categoryId));
  const categories = all
    .filter((c) => c.isActive || used.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, isActive: c.isActive }))
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));
  return { id: target.kind === "existing" ? target.id : null, request, categories };
}

interface BudgetEditorProps {
  target: EditorTarget;
  onClose: () => void;
}

/** Loads the budget, then shows the form (the form keeps its own state after that). */
export function BudgetEditor({ target, onClose }: BudgetEditorProps) {
  const source = useLoad(() => loadSource(target), [target]);
  return (
    <Loaded load={source} label={tr("Ładowanie budżetu…", "Loading budget…")}>
      {(data) => <BudgetEditorForm source={data} onClose={onClose} />}
    </Loaded>
  );
}

function BudgetEditorForm({ source, onClose }: { source: BudgetSource; onClose: () => void }) {
  const [form, setForm] = useState<BudgetForm>(() => formFromSource(source));
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);

  async function check() {
    setNotice(null);
    const problems = validateForm(form);
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }
    setErrors([]);
    setBusy("check");
    try {
      const result = await validateBudget(toRequest(form));
      setErrors(result.errors);
      if (result.errors.length === 0) setNotice(tr("Budżet jest poprawny i można go zapisać.", "The budget is valid and can be saved."));
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setNotice(null);
    const problems = validateForm(form);
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }
    setErrors([]);
    setBusy("save");
    const isNew = form.id === null;
    try {
      const body = toRequest(form);
      const saved = form.id === null ? await createBudget(body) : await updateBudget(form.id, body);
      setForm(formFromSource({ id: saved.id, request: requestFromDto(saved), categories: source.categories }));
      setNotice(isNew ? tr("Budżet został zapisany.", "The budget has been saved.") : tr("Zmiany zostały zapisane.", "Changes saved."));
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card fin-card">
      <div className="fin-toolbar">
        <h2 className="card__title">{form.id === null ? tr("Nowy budżet", "New budget") : tr("Edycja budżetu", "Edit budget")}</h2>
        <Button variant="ghost" className="fin-btn-sm" onClick={onClose}>{tr("Zamknij", "Close")}</Button>
      </div>

      <div className="stack-lg">
        <FormErrors errors={errors} />
        {notice && <Alert tone="success">{notice}</Alert>}

        <div className="fin-grid-2">
          <Field
            label={tr("Nazwa budżetu", "Budget name")}
            name="budgetName"
            value={form.name}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => {
              const value = e.target.value;
              setForm((prev) => ({ ...prev, name: value }));
            }}
          />
          <CheckboxField
            label={tr("Budżet aktywny", "Active budget")}
            checked={form.isActive}
            onChange={(checked) => setForm((prev) => ({ ...prev, isActive: checked }))}
          />
          <Field
            label={tr("Od", "From")}
            name="validFrom"
            type="date"
            value={form.validFrom}
            onChange={(e) => {
              const value = e.target.value;
              setForm((prev) => ({ ...prev, validFrom: value }));
            }}
          />
          <Field
            label={tr("Do (wyłącznie)", "To (exclusive)")}
            name="validTo"
            type="date"
            value={form.validTo}
            hint={tr(
              "Pierwszy dzień po zakończeniu budżetu, np. od 10.10 do 10.11 to budżet 10.10–09.11.",
              "The first day after the budget ends, e.g. from 10 Oct to 10 Nov is a budget for 10 Oct – 9 Nov.",
            )}
            onChange={(e) => {
              const value = e.target.value;
              setForm((prev) => ({ ...prev, validTo: value }));
            }}
          />
        </div>

        <TextAreaField
          label={tr("Opis", "Description")}
          name="budgetDescription"
          value={form.description}
          maxLength={1000}
          onChange={(e) => {
            const value = e.target.value;
            setForm((prev) => ({ ...prev, description: value }));
          }}
        />

        <section className="stack">
          <h3 className="fin-form__title">{tr("Kategorie i limity", "Categories and limits")}</h3>
          <CategoryTable
            form={form}
            onToggle={(categoryId, selected) => setForm((prev) => setCategorySelected(prev, categoryId, selected))}
            onLimit={(categoryId, value) => setForm((prev) => setCategoryLimit(prev, categoryId, value))}
            onAddThreshold={(categoryId) => setForm((prev) => addThreshold(prev, categoryId))}
            onRemoveThreshold={(categoryId, key) => setForm((prev) => removeThreshold(prev, categoryId, key))}
            onThreshold={(categoryId, key, field, value) =>
              setForm((prev) => setThreshold(prev, categoryId, key, field, value))
            }
            onSortThresholds={(categoryId) => setForm((prev) => sortThresholds(prev, categoryId))}
          />
          <p className="muted small">
            {tr(
              "Opcjonalne progi rozkładają limit w czasie, np. opłaty: do 5. dnia 1800 zł, do 20. dnia 2300 zł. Wykres wydatków pokaże wtedy plan łamany zamiast prostej linii.",
              "Optional thresholds spread the limit over time, e.g. bills: PLN 1800 by day 5, PLN 2300 by day 20. The spending chart then shows a stepped plan instead of a straight line.",
            )}
          </p>
        </section>

        <div className="fin-actions">
          <Button variant="secondary" loading={busy === "check"} onClick={() => void check()}>{tr("Sprawdź", "Check")}</Button>
          <Button loading={busy === "save"} onClick={() => void save()}>{tr("Zapisz", "Save")}</Button>
        </div>
      </div>
    </section>
  );
}
