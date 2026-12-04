import { useState } from "react";
import { Button } from "../components/ui/Button";
import { errorList } from "./helpers";
import { useLoad } from "./useLoad";
import { CheckboxField, EmptyState, FormErrors, Loaded } from "./ui";
import { tr } from "../i18n";

interface SuggestionPickerProps<T> {
  title: string;
  /** Suggestions from the server (nothing is created until the user picks and saves). */
  load: () => Promise<T[]>;
  label: (item: T) => string;
  detail?: (item: T) => string | null;
  /** Creates one suggestion. */
  save: (item: T) => Promise<unknown>;
  /** Called after each successful save, so the list behind can refresh. */
  onChanged: () => void;
  /** Called when every selected suggestion was saved. */
  onClose: () => void;
}

/** Checkbox list of suggestions; the picked ones are saved one by one. */
export function SuggestionPicker<T>({
  title,
  load,
  label,
  detail,
  save,
  onChanged,
  onClose,
}: SuggestionPickerProps<T>) {
  const suggestions = useLoad(load, []);
  const [picked, setPicked] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  function toggle(index: number, checked: boolean) {
    setPicked((prev) => (checked ? [...prev, index] : prev.filter((i) => i !== index)));
  }

  async function addPicked(items: T[]) {
    setBusy(true);
    setErrors([]);
    const failures: string[] = [];
    let saved = 0;
    for (const index of picked) {
      const item = items[index];
      if (item === undefined) continue;
      try {
        await save(item);
        saved += 1;
      } catch (err) {
        failures.push(...errorList(err));
      }
    }
    setBusy(false);
    if (saved > 0) onChanged();
    if (failures.length === 0) {
      onClose();
      return;
    }
    setErrors(failures);
    setPicked([]);
    suggestions.reload();
  }

  return (
    <section className="fin-subpanel stack">
      <div className="fin-toolbar">
        <h3 className="fin-form__title">{title}</h3>
        <Button variant="ghost" className="fin-btn-sm" onClick={onClose}>{tr("Zamknij", "Close")}</Button>
      </div>
      <FormErrors errors={errors} />
      <Loaded load={suggestions}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState>{tr("Nie ma nowych podpowiedzi. Wszystkie są już dodane.", "No new suggestions. All of them are already added.")}</EmptyState>
          ) : (
            <>
              <ul className="fin-checklist">
                {items.map((item, index) => {
                  const extra = detail ? detail(item) : null;
                  return (
                    <li key={index}>
                      <CheckboxField
                        label={
                          <span>
                            <strong>{label(item)}</strong>
                            {extra ? <span className="muted small"> · {extra}</span> : null}
                          </span>
                        }
                        checked={picked.includes(index)}
                        onChange={(checked) => toggle(index, checked)}
                        disabled={busy}
                      />
                    </li>
                  );
                })}
              </ul>
              <div className="fin-actions">
                <Button
                  loading={busy}
                  disabled={picked.length === 0}
                  onClick={() => void addPicked(items)}
                >
                  {tr("Dodaj zaznaczone", "Add selected")} ({picked.length})
                </Button>
              </div>
            </>
          )
        }
      </Loaded>
    </section>
  );
}
