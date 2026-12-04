import { CategoriesPanel } from "../../finance/CategoriesPanel";
import { tr } from "../../i18n";

export function CategoriesPage() {
  return (
    <div className="stack-lg">
      <section className="greeting">
        <h1 className="page-title">{tr("Kategorie", "Categories")}</h1>
        <p className="muted">{tr("Grupy wydatków, np. Opłaty, Jedzenie, Transport. Budżet ustala dla nich limity.", "Groups of expenses, e.g. Bills, Food, Transport. A budget sets their limits.")}</p>
      </section>
      <CategoriesPanel />
    </div>
  );
}
