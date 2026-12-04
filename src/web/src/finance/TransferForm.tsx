import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { createTransfer, updateTransfer } from "./api";
import { accountOptions, errorList, toId } from "./helpers";
import { amountToInput, parseAmount, todayInput, toDateInput } from "./format";
import { FormErrors, SelectField, TextAreaField } from "./ui";
import type { AccountDto, InternalDto, InternalRequest, TransferType } from "../lib/types";
import { tr } from "../i18n";

interface TransferFormProps {
  accounts: AccountDto[];
  /** null = new operation */
  initial: InternalDto | null;
  onSaved: (saved: InternalDto) => void;
  onCancel: () => void;
}

function typeLabels(): Record<TransferType, string> {
  return {
    deposit: tr("Wpłata z zewnątrz", "Deposit from outside"),
    internal: tr("Przelew między kontami", "Transfer between accounts"),
  };
}

/** Deposit (money from outside) or internal transfer between two of the user's accounts. */
export function TransferForm({ accounts, initial, onSaved, onCancel }: TransferFormProps) {
  const [type, setType] = useState<TransferType>(initial?.type ?? "deposit");
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [transferDate, setTransferDate] = useState(initial ? toDateInput(initial.transferDate) : todayInput());
  const [value, setValue] = useState(initial ? amountToInput(initial.value) : "");
  const [sourceId, setSourceId] = useState(initial?.sourceAccountId != null ? String(initial.sourceAccountId) : "");
  const [destinationId, setDestinationId] = useState(
    initial?.destinationAccountId != null ? String(initial.destinationAccountId) : "",
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const isInternal = type === "internal";
  const options = accountOptions(accounts, initial?.sourceAccountId, initial?.destinationAccountId);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const amount = parseAmount(value);
    const source = isInternal ? toId(sourceId) : null;
    const destination = toId(destinationId);

    const problems: string[] = [];
    if (name.trim() === "") problems.push(tr("Podaj nazwę operacji.", "Enter a transaction name."));
    if (transferDate === "") problems.push(tr("Podaj datę operacji.", "Enter the transaction date."));
    if (type === "deposit") {
      if (destination === null) problems.push(tr("Wybierz konto, na które wpływają pieniądze.", "Choose the account that receives the money."));
      if (amount === null || amount === 0) problems.push(tr("Podaj kwotę różną od zera.", "Enter an amount other than zero."));
    } else {
      if (source === null) problems.push(tr("Wybierz konto źródłowe.", "Choose the source account."));
      if (destination === null) problems.push(tr("Wybierz konto docelowe.", "Choose the destination account."));
      if (source !== null && source === destination) problems.push(tr("Konto źródłowe i docelowe muszą być różne.", "The source and destination accounts must be different."));
      if (amount === null || amount <= 0) problems.push(tr("Kwota przelewu musi być większa od zera.", "The transfer amount must be greater than zero."));
    }
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }

    const body: InternalRequest = {
      name: name.trim(),
      description: description.trim() || null,
      type,
      sourceAccountId: source,
      destinationAccountId: destination,
      transferDate,
      value: amount ?? 0,
    };
    setBusy(true);
    setErrors([]);
    try {
      const saved = initial ? await updateTransfer(initial.id, body) : await createTransfer(body);
      onSaved(saved);
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack fin-form" onSubmit={(e) => void submit(e)} noValidate>
      <h3 className="fin-form__title">{initial ? tr("Edycja operacji", "Edit transaction") : tr("Nowa operacja", "New transaction")}</h3>
      <FormErrors errors={errors} />

      <div className="fin-grid-2">
        <SelectField
          label={tr("Rodzaj", "Type")}
          value={type}
          onChange={(e) => setType(e.target.value === "internal" ? "internal" : "deposit")}
        >
          <option value="deposit">{typeLabels().deposit}</option>
          <option value="internal">{typeLabels().internal}</option>
        </SelectField>
        <Field
          label={tr("Nazwa", "Name")}
          name="transferName"
          value={name}
          maxLength={200}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label={tr("Data", "Date")}
          name="transferDate"
          type="date"
          value={transferDate}
          onChange={(e) => setTransferDate(e.target.value)}
        />
        <Field
          label={tr("Kwota (zł)", "Amount (PLN)")}
          name="transferValue"
          type="number"
          step="0.01"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          hint={isInternal ? tr("Kwota dodatnia.", "A positive amount.") : tr("Może być ujemna, np. korekta salda.", "Can be negative, e.g. a balance correction.")}
        />
        {isInternal && (
          <SelectField label={tr("Z konta", "From account")} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">{tr("— wybierz —", "— choose —")}</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>{a.isActive ? a.name : tr(`${a.name} (nieaktywne)`, `${a.name} (inactive)`)}</option>
            ))}
          </SelectField>
        )}
        <SelectField
          label={tr("Na konto", "To account")}
          value={destinationId}
          onChange={(e) => setDestinationId(e.target.value)}
        >
          <option value="">{tr("— wybierz —", "— choose —")}</option>
          {options.map((a) => (
            <option key={a.id} value={a.id}>{a.isActive ? a.name : tr(`${a.name} (nieaktywne)`, `${a.name} (inactive)`)}</option>
          ))}
        </SelectField>
      </div>

      <TextAreaField
        label={tr("Opis (opcjonalnie)", "Description (optional)")}
        name="transferDescription"
        value={description}
        maxLength={1000}
        onChange={(e) => setDescription(e.target.value)}
      />

      <div className="fin-actions">
        <Button type="submit" loading={busy}>{tr("Zapisz", "Save")}</Button>
        <Button variant="ghost" onClick={onCancel}>{tr("Anuluj", "Cancel")}</Button>
      </div>
    </form>
  );
}
