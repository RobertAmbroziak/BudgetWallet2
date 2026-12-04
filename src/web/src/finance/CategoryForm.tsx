import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { createCategory, updateCategory } from "./api";
import { errorList } from "./helpers";
import { FormErrors, CheckboxField } from "./ui";
import type { CategoryDto, CategoryRequest } from "../lib/types";
import { tr } from "../i18n";

interface CategoryFormProps {
  /** null = new category */
  initial: CategoryDto | null;
  onSaved: (category: CategoryDto) => void;
  onCancel: () => void;
}

export function CategoryForm({ initial, onSaved, onCancel }: CategoryFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (name.trim() === "") {
      setErrors([tr("Podaj nazwę kategorii.", "Enter a category name.")]);
      return;
    }

    const body: CategoryRequest = {
      name: name.trim(),
      description: description.trim() || null,
      isActive,
    };
    setBusy(true);
    setErrors([]);
    try {
      const saved = initial ? await updateCategory(initial.id, body) : await createCategory(body);
      onSaved(saved);
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack fin-form" onSubmit={submit} noValidate>
      {!initial && <h3 className="fin-form__title">{tr("Nowa kategoria", "New category")}</h3>}
      <FormErrors errors={errors} />
      <Field
        label={tr("Nazwa", "Name")}
        name="name"
        value={name}
        maxLength={200}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
      />
      <Field
        label={tr("Opis", "Description")}
        name="description"
        value={description}
        maxLength={1000}
        onChange={(e) => setDescription(e.target.value)}
        autoComplete="off"
      />
      <CheckboxField label={tr("Kategoria aktywna", "Active category")} checked={isActive} onChange={setIsActive} />
      <div className="fin-actions">
        <Button type="submit" loading={busy}>{tr("Zapisz", "Save")}</Button>
        <Button variant="ghost" onClick={onCancel}>{tr("Anuluj", "Cancel")}</Button>
      </div>
    </form>
  );
}
