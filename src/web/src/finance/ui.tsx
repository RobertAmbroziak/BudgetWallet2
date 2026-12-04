import type { ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { useId } from "react";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { cx } from "../lib/cx";
import { formatMoney } from "./format";
import type { Load } from "./useLoad";
import { tr } from "../i18n";

/** Shared finance UI pieces: fields that are not plain inputs, load states, money and progress. */

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

export function SelectField({ label, hint, error, id, className, children, ...rest }: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  return (
    <div className={cx("field", error && "field--invalid", className)}>
      <label className="field__label" htmlFor={selectId}>{label}</label>
      <div className="field__control">
        <select
          id={selectId}
          className="field__input field__select"
          aria-invalid={error ? true : undefined}
          {...rest}
        >
          {children}
        </select>
      </div>
      {error ? <p className="field__error">{error}</p> : hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: ReactNode;
}

export function TextAreaField({ label, hint, id, className, ...rest }: TextAreaFieldProps) {
  const generatedId = useId();
  const areaId = id ?? generatedId;
  return (
    <div className={cx("field", className)}>
      <label className="field__label" htmlFor={areaId}>{label}</label>
      <div className="field__control">
        <textarea id={areaId} className="field__input field__textarea" rows={3} {...rest} />
      </div>
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

interface CheckboxFieldProps {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function CheckboxField({ label, checked, onChange, disabled }: CheckboxFieldProps) {
  return (
    <label className={cx("check", disabled && "check--disabled")}>
      <input
        type="checkbox"
        className="check__box"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

/** Lists every validation message of a form. Renders nothing when there are none. */
export function FormErrors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <Alert tone="error">
      {errors.length === 1 ? (
        <p>{errors[0]}</p>
      ) : (
        <ul className="fin-errors">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
}

export function InlineLoader({ label = tr("Ładowanie…", "Loading…") }: { label?: string }) {
  return (
    <div className="fin-loading" role="status" aria-live="polite">
      <span className="spinner spinner--lg" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/**
 * Renders a load: error with retry, spinner before the first result, then the children.
 * While a reload runs, the previous data stays visible (dimmed).
 */
export function Loaded<T>({
  load,
  children,
  label,
}: {
  load: Load<T>;
  children: (data: T) => ReactNode;
  label?: string;
}) {
  if (load.error !== null) {
    return (
      <div className="stack">
        <Alert tone="error">{load.error}</Alert>
        <div>
          <Button variant="secondary" onClick={load.reload}>{tr("Spróbuj ponownie", "Try again")}</Button>
        </div>
      </div>
    );
  }
  if (load.data === undefined) return <InlineLoader label={label} />;
  return (
    <div className={cx(load.loading && "is-busy")} aria-busy={load.loading || undefined}>
      {children(load.data)}
    </div>
  );
}

/** Money value. With `signed`, negatives are red and positives green. */
export function Money({ value, signed = false, className }: { value: number; signed?: boolean; className?: string }) {
  return (
    <span
      className={cx(
        "money",
        signed && value < 0 && "money--neg",
        signed && value > 0 && "money--pos",
        className,
      )}
    >
      {formatMoney(value)}
    </span>
  );
}

/** Horizontal bar; orange up to 100%, red above. */
export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const clamped = Math.max(0, Math.min(percent, 100));
  return (
    <div
      className={cx("progress", percent > 100 && "progress--over")}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <div className="progress__bar" style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="fin-empty muted">{children}</p>;
}
