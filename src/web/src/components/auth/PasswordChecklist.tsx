import { cx } from "../../lib/cx";
import { tr } from "../../i18n";

export interface PasswordRule {
  id: string;
  label: string;
  test: (value: string) => boolean;
}

/** Password rules; labels follow the current language, so this is a function. */
export function passwordRules(): PasswordRule[] {
  return [
  { id: "length", label: tr("Co najmniej 10 znaków", "At least 10 characters"), test: (v) => v.length >= 10 },
  { id: "upper", label: tr("Wielka litera", "An uppercase letter"), test: (v) => /[A-ZĄĆĘŁŃÓŚŹŻ]/.test(v) },
  { id: "lower", label: tr("Mała litera", "A lowercase letter"), test: (v) => /[a-ząćęłńóśźż]/.test(v) },
  { id: "digit", label: tr("Cyfra", "A digit"), test: (v) => /\d/.test(v) },
  { id: "special", label: tr("Znak specjalny (np. ! ? # %)", "A special character (e.g. ! ? # %)"), test: (v) => /[^A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż]/.test(v) },
  { id: "unique", label: tr("Co najmniej 4 różne znaki", "At least 4 different characters"), test: (v) => new Set(v).size >= 4 },
  ];
}

export function isPasswordStrong(value: string): boolean {
  return passwordRules().every((rule) => rule.test(value));
}

export function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul className="checklist" aria-label={tr("Wymagania hasła", "Password requirements")}>
      {passwordRules().map((rule) => {
        const ok = value.length > 0 && rule.test(value);
        return (
          <li key={rule.id} className={cx("checklist__item", ok && "checklist__item--ok")}>
            <span aria-hidden="true">{ok ? "✓" : "○"}</span>
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
