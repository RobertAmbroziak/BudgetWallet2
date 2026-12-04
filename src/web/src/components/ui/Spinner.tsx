import { tr } from "../../i18n";

export function FullPageSpinner({ label }: { label?: string }) {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <span className="spinner spinner--lg" aria-hidden="true" />
      <span>{label ?? tr("Ładowanie…", "Loading…")}</span>
    </div>
  );
}
