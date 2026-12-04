import { useId, type ReactNode } from "react";
import { cx } from "../../lib/cx";
import { useSectionOpen } from "../../lib/useSectionOpen";

interface CollapsibleProps {
  title: ReactNode;
  /** Short text on the right of the header (e.g. a count or a total); useful while collapsed. */
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Remembers the state under this key. Ignored when `open` is given. */
  storageKey?: string;
  defaultOpen?: boolean;
  /** Controlled mode: the page owns the state. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Card with a header button that folds the body away. Collapsed by default. */
export function Collapsible(props: CollapsibleProps) {
  if (props.open !== undefined) return <CollapsibleView {...props} open={props.open} onOpenChange={props.onOpenChange ?? (() => {})} />;
  return <StoredCollapsible {...props} />;
}

function StoredCollapsible(props: CollapsibleProps) {
  const [open, setOpen] = useSectionOpen(props.storageKey ?? "", props.defaultOpen ?? false);
  return <CollapsibleView {...props} open={open} onOpenChange={setOpen} />;
}

function CollapsibleView({
  title,
  meta,
  children,
  className,
  open,
  onOpenChange,
}: CollapsibleProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const bodyId = useId();
  return (
    <section className={cx("card fin-card collapsible", open && "collapsible--open", className)}>
      <h2 className="collapsible__heading">
        <button
          type="button"
          className="collapsible__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => onOpenChange(!open)}
        >
          <span className="collapsible__title">{title}</span>
          {meta !== undefined && meta !== null && <span className="collapsible__meta">{meta}</span>}
          <span className="collapsible__chevron" aria-hidden="true" />
        </button>
      </h2>
      {open && (
        <div id={bodyId} className="collapsible__body">
          {children}
        </div>
      )}
    </section>
  );
}
