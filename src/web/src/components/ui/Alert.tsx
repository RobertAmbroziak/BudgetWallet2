import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

type Tone = "error" | "success" | "info";

const ICONS: Record<Tone, string> = { error: "!", success: "✓", info: "i" };

export function Alert({ tone = "info", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("alert", `alert--${tone}`, className)}>
      <span className="alert__icon" aria-hidden="true">{ICONS[tone]}</span>
      <div className="alert__body">{children}</div>
    </div>
  );
}
