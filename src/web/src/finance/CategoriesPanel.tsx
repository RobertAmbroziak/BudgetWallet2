import { useState } from "react";
import { Button } from "../components/ui/Button";
import { CategoryForm } from "./CategoryForm";
import { createCategory, getCategories, getCategoryDefaults, updateCategory } from "./api";
import { errorList } from "./helpers";
import { SuggestionPicker } from "./SuggestionPicker";
import { useLoad } from "./useLoad";
import { EmptyState, FormErrors, Loaded } from "./ui";
import { cx } from "../lib/cx";
import type { CategoryDto } from "../lib/types";
import { tr } from "../i18n";

/** Configuration tab: expense categories (active or all), add/edit, suggestions, activate/deactivate. */
export function CategoriesPanel() {
  const [includeInactive, setIncludeInactive] = useState(false);
  const categories = useLoad(() => getCategories(includeInactive), [includeInactive]);

  const [editing, setEditing] = useState<CategoryDto | "new" | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function toggleActive(category: CategoryDto) {
    setErrors([]);
    setNotice(null);
    setBusyId(category.id);
    try {
      await updateCategory(category.id, {
        name: category.name,
        description: category.description,
        isActive: !category.isActive,
      });
      categories.reload();
    } catch (err) {
      setErrors(errorList(err));
    } finally {
      setBusyId(null);
    }
  }

  function afterSave(saved: CategoryDto) {
    setEditing(null);
    setNotice(tr(`Zapisano kategorię „${saved.name}”.`, `Saved category "${saved.name}".`));
    categories.reload();
  }

  return (
    <div className="stack-lg">
      <div className="fin-toolbar">
        <div className="fin-segment" role="group" aria-label={tr("Które kategorie pokazać", "Which categories to show")}>
          <button
            type="button"
            className="fin-segment__btn"
            aria-pressed={!includeInactive}
            onClick={() => setIncludeInactive(false)}
          >
            {tr("Aktywne", "Active")}
          </button>
          <button
            type="button"
            className="fin-segment__btn"
            aria-pressed={includeInactive}
            onClick={() => setIncludeInactive(true)}
          >
            {tr("Wszystkie", "All")}
          </button>
        </div>
        <div className="fin-actions">
          <Button
            variant="secondary"
            className="fin-btn-sm"
            onClick={() => {
              setSuggesting(true);
              setEditing(null);
            }}
          >
            {tr("Dodaj z podpowiedzi", "Add from suggestions")}
          </Button>
          <Button
            className="fin-btn-sm"
            onClick={() => {
              setEditing("new");
              setSuggesting(false);
              setNotice(null);
            }}
          >
            {tr("Nowa kategoria", "New category")}
          </Button>
        </div>
      </div>

      {notice && <p className="fin-notice">{notice}</p>}
      <FormErrors errors={errors} />

      {suggesting && (
        <SuggestionPicker
          title={tr("Kategorie z podpowiedzi", "Suggested categories")}
          load={getCategoryDefaults}
          label={(item) => item.name}
          save={(item) => createCategory(item)}
          onChanged={() => {
            setNotice(tr("Dodano kategorie.", "Categories added."));
            categories.reload();
          }}
          onClose={() => setSuggesting(false)}
        />
      )}

      {editing === "new" && (
        <section className="card fin-card">
          <CategoryForm key="new" initial={null} onSaved={afterSave} onCancel={() => setEditing(null)} />
        </section>
      )}

      <Loaded load={categories} label={tr("Ładowanie kategorii…", "Loading categories…")}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState>{tr("Brak kategorii. Dodaj kategorię ręcznie albo z podpowiedzi.", "No categories yet. Add one manually or from suggestions.")}</EmptyState>
          ) : (
            <ul className="fin-list">
              {items.map((category) => {
                const isEditing = editing !== null && editing !== "new" && editing.id === category.id;
                return (
                  <li
                    key={category.id}
                    className={cx("fin-row", !category.isActive && !isEditing && "fin-row--inactive", isEditing && "fin-row--editing")}
                  >
                    <div className="fin-row__main">
                      <strong>{category.name}</strong>
                      {category.description && <span className="muted small">{category.description}</span>}
                    </div>
                    <div className="fin-row__side">
                      {!category.isActive && <span className="badge">{tr("Nieaktywna", "Inactive")}</span>}
                      <div className="fin-actions">
                        <Button
                          variant="ghost"
                          className="fin-btn-sm"
                          aria-expanded={isEditing}
                          onClick={() => {
                            setEditing(isEditing ? null : category);
                            setSuggesting(false);
                            setNotice(null);
                          }}
                        >
                          {isEditing ? tr("Zwiń", "Collapse") : tr("Edytuj", "Edit")}
                        </Button>
                        <Button
                          variant="ghost"
                          className="fin-btn-sm"
                          loading={busyId === category.id}
                          onClick={() => void toggleActive(category)}
                        >
                          {category.isActive ? tr("Dezaktywuj", "Deactivate") : tr("Aktywuj", "Activate")}
                        </Button>
                      </div>
                    </div>
                    {isEditing && (
                      <div className="fin-row__editor">
                        <CategoryForm key={category.id} initial={category} onSaved={afterSave} onCancel={() => setEditing(null)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loaded>
    </div>
  );
}
