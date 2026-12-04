import { BudgetsPanel } from "../../finance/BudgetsPanel";
import { tr } from "../../i18n";

export function BudgetsPage() {
  return (
    <div className="stack-lg">
      <section className="greeting">
        <h1 className="page-title">{tr("Budżety", "Budgets")}</h1>
        <p className="muted">{tr("Limity kategorii na wybrany okres, według których liczymy wykorzystanie.", "Category limits for a chosen period, used to measure how much you have spent.")}</p>
      </section>
      <BudgetsPanel />
    </div>
  );
}
