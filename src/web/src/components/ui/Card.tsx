import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

interface CardProps {
  title?: string;
  eyebrow?: string;
  children: ReactNode;
  className?: string;
  footer?: ReactNode;
}

export function Card({ title, eyebrow, children, className, footer }: CardProps) {
  return (
    <section className={cx("card", className)}>
      {(eyebrow || title) && (
        <header className="card__header">
          {eyebrow && <p className="card__eyebrow">{eyebrow}</p>}
          {title && <h2 className="card__title">{title}</h2>}
        </header>
      )}
      <div className="card__body">{children}</div>
      {footer && <footer className="card__footer">{footer}</footer>}
    </section>
  );
}
