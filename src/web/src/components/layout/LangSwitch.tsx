import { setLang, tr, useLang } from "../../i18n";
import { cx } from "../../lib/cx";

/** Small PL/EN slider in the top bar. */
export function LangSwitch() {
  const lang = useLang();
  const next = lang === "pl" ? "en" : "pl";
  return (
    <button
      type="button"
      className={cx("lang-switch", lang === "en" && "lang-switch--en")}
      role="switch"
      aria-checked={lang === "en"}
      aria-label={tr("Język: polski. Przełącz na angielski", "Language: English. Switch to Polish")}
      title={tr("Zmień język", "Change language")}
      onClick={() => setLang(next)}
    >
      <span className="lang-switch__thumb" aria-hidden="true" />
      <span className={cx("lang-switch__opt", lang === "pl" && "lang-switch__opt--on")} aria-hidden="true">PL</span>
      <span className={cx("lang-switch__opt", lang === "en" && "lang-switch__opt--on")} aria-hidden="true">EN</span>
    </button>
  );
}
