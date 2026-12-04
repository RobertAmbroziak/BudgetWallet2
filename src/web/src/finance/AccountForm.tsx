import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { createAccount, updateAccount } from "./api";
import { errorList } from "./helpers";
import { amountToInput, parseAmount } from "./format";
import { CheckboxField, FormErrors } from "./ui";
import type { AccountDto, AccountRequest } from "../lib/types";
import { tr } from "../i18n";

interface AccountFormProps {
  /** null = new account */
  initial: AccountDto | null;
  onSaved: (account: AccountDto) => void;
  onCancel: () => void;
}

export function AccountForm({ initial, onSaved, onCancel }: AccountFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [minValue, setMinValue] = useState(initial ? amountToInput(initial.minValue) : "0.00");
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const min = parseAmount(minValue);
    const problems: string[] = [];
    if (name.trim() === "") problems.push(tr("Podaj nazwę konta.", "Enter an account name."));
    if (min === null) problems.push(tr("Podaj minimalne saldo (0, jeśli konto nie może mieć debetu).", "Enter the minimum balance (0 if the account cannot go overdrawn)."));
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }

    const body: AccountRequest = {
      name: name.trim(),
      description: description.trim() || null,
      minValue: min ?? 0,
      isActive,
    };
    setBusy(true);
    setErrors([]);
    try {
      const saved = initial ? await updateAccount(initial.id, body) : await createAccount(body);
      onSaved(saved);
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack fin-form" onSubmit={submit} noValidate>
      {!initial && <h3 className="fin-form__title">{tr("Nowe konto", "New account")}</h3>}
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
      <Field
        label={tr("Minimalne saldo (zł)", "Minimum balance (PLN)")}
        name="minValue"
        type="number"
        step="0.01"
        inputMode="decimal"
        value={minValue}
        onChange={(e) => setMinValue(e.target.value)}
        hint={tr("Ujemna dla karty debetowej/kredytowej", "Negative for a debit/credit card")}
      />
      <CheckboxField label={tr("Konto aktywne", "Active account")} checked={isActive} onChange={setIsActive} />
      <div className="fin-actions">
        <Button type="submit" loading={busy}>{tr("Zapisz", "Save")}</Button>
        <Button variant="ghost" onClick={onCancel}>{tr("Anuluj", "Cancel")}</Button>
      </div>
    </form>
  );
}
