/**
 * The three lists of the library (custom foods, recipes, saved meals): a search box, an archived toggle, a New
 * button and one `FoodRow` per item. A row opens the editor; its `+` logs the item to the diary's current section in
 * one tap (one write, one Undo). Archived items are listed only when asked for and cannot be logged.
 */
import { useRef, useState } from 'react';
import {
  buildSnapshot,
  customLoggable,
  defaultServing,
  recipeLoggable,
  type LoggableFood,
} from '@castiron/core/nutrition';
import type { CustomFood, EnergyUnit, Recipe, SavedMeal } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { Switch } from '@/ui/Switch';
import { SearchInput } from '@/ui/TextField';
import { totalsLine } from '../components/MacroSummary';
import { FoodRow, foodDetail, logLabel } from '../components/FoodRow';
import {
  logEntries,
  sectionAt,
  sectionName,
  type DiarySection,
  type EntryPlacement,
} from '../data';
import { foodCount, summarize } from '../format';
import { LIBRARY_COPY } from './copy';
import { logMealNow } from './data';
import { effectiveHint } from './meals/mealForm';
import type { LibraryTab } from './routes';
import { listItems, useLibraryRecords } from './useLibrary';

export interface LibraryListProps {
  readonly tab: LibraryTab;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly showArchived: boolean;
  readonly onShowArchivedChange: (show: boolean) => void;
  readonly sections: readonly DiarySection[];
  readonly timeline: boolean;
  readonly today: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly selectedId?: string | null;
  /** True when a desktop split-pane editor is open beside the list (Q3-2-15). */
  readonly isEditing?: boolean;
  readonly onOpen: (id: string) => void;
  readonly onNew: () => void;
}

const COPY_BY_TAB = {
  foods: {
    search: LIBRARY_COPY.searchFoods,
    newLabel: LIBRARY_COPY.newFood,
    emptyTitle: LIBRARY_COPY.emptyFoodsTitle,
    empty: LIBRARY_COPY.emptyFoods,
    list: LIBRARY_COPY.tabFoods,
  },
  recipes: {
    search: LIBRARY_COPY.searchRecipes,
    newLabel: LIBRARY_COPY.newRecipe,
    emptyTitle: LIBRARY_COPY.emptyRecipesTitle,
    empty: LIBRARY_COPY.emptyRecipes,
    list: LIBRARY_COPY.tabRecipes,
  },
  meals: {
    search: LIBRARY_COPY.searchMeals,
    newLabel: LIBRARY_COPY.newMeal,
    emptyTitle: LIBRARY_COPY.emptyMealsTitle,
    empty: LIBRARY_COPY.emptyMeals,
    list: LIBRARY_COPY.tabMeals,
  },
} as const;

function ArchivedBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-[var(--radius-full)] border border-line-subtle px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-fg-muted">
      {LIBRARY_COPY.archivedBadge}
    </span>
  );
}

interface RowContext {
  readonly sections: readonly DiarySection[];
  readonly timeline: boolean;
  readonly sectionNow: string | null;
  readonly today: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly disabled: boolean;
  readonly selectedId: string | null;
  readonly run: (work: () => Promise<unknown>) => void;
  readonly onOpen: (id: string) => void;
}

function placementFor(context: RowContext, sectionId: string | null): EntryPlacement {
  return { day: context.today, sectionId, loggedAt: Date.now() };
}

function LoggableItemRow({
  record,
  food,
  source,
  context,
}: {
  readonly record: CustomFood | Recipe;
  readonly food: LoggableFood | null;
  readonly source: 'custom' | 'recipe';
  readonly context: RowContext;
}) {
  const sectionId = context.timeline ? null : context.sectionNow;
  const where = sectionName(context.sections, sectionId);
  const snapshot = food ? buildSnapshot(food, defaultServing(food)) : null;
  return (
    <FoodRow
      name={record.name}
      brand={source === 'custom' ? ((record as CustomFood).brand ?? null) : null}
      source={source}
      detail={snapshot ? foodDetail(snapshot, context.energyUnit, context.numbersLight) : ''}
      logLabel={snapshot ? logLabel(snapshot, where) : `Log ${record.name} to ${where}`}
      badges={record.archived ? <ArchivedBadge /> : undefined}
      isSelected={context.selectedId === record.id}
      onOpen={() => {
        context.onOpen(record.id);
      }}
      isLogDisabled={context.disabled || record.archived || snapshot === null}
      onLog={() => {
        if (!snapshot) return;
        context.run(() =>
          logEntries([{ snapshot, placement: placementFor(context, sectionId) }], where),
        );
      }}
    />
  );
}

function MealItemRow({
  meal,
  context,
}: {
  readonly meal: SavedMeal;
  readonly context: RowContext;
}) {
  const sectionId = context.timeline
    ? null
    : (effectiveHint(meal.sectionHint, context.sections) ?? context.sectionNow);
  const where = sectionName(context.sections, sectionId);
  const totals = totalsLine(summarize(meal.items), context.energyUnit, context.numbersLight);
  return (
    <FoodRow
      name={meal.name}
      source="meal"
      detail={`${foodCount(meal.items.length)} · ${totals}`}
      logLabel={`Log ${meal.name} to ${where}`}
      badges={meal.archived ? <ArchivedBadge /> : undefined}
      isSelected={context.selectedId === meal.id}
      onOpen={() => {
        context.onOpen(meal.id);
      }}
      isLogDisabled={context.disabled || meal.archived || meal.items.length === 0}
      onLog={() => {
        context.run(() =>
          logMealNow({ name: meal.name, items: meal.items }, placementFor(context, sectionId)),
        );
      }}
    />
  );
}

function ItemRows({
  tab,
  query,
  showArchived,
  context,
  onNew,
}: {
  readonly tab: LibraryTab;
  readonly query: string;
  readonly showArchived: boolean;
  readonly context: RowContext;
  readonly onNew: () => void;
}) {
  // One hook per table, all called every render (hooks cannot be conditional); only the open tab's result is shown.
  const foods = useLibraryRecords('customFoods');
  const recipes = useLibraryRecords('recipes');
  const meals = useLibraryRecords('savedMeals');
  const copy = COPY_BY_TAB[tab];
  const records = tab === 'foods' ? foods : tab === 'recipes' ? recipes : meals;
  if (records === undefined)
    return <LoadingSkeleton lines={4} label={LIBRARY_COPY.pickerSearching} />;
  const any = records.some((record) => showArchived || !record.archived);
  if (!any) {
    return (
      <EmptyState
        title={copy.emptyTitle}
        description={copy.empty}
        action={
          <Button variant="primary" onPress={onNew}>
            {copy.newLabel}
          </Button>
        }
      />
    );
  }
  const shown =
    tab === 'foods'
      ? listItems(foods ?? [], query, showArchived)
      : tab === 'recipes'
        ? listItems(recipes ?? [], query, showArchived)
        : listItems(meals ?? [], query, showArchived);
  if (shown.length === 0) return <EmptyState title={LIBRARY_COPY.noMatches} />;
  return (
    <ul aria-label={copy.list} className="m-0 flex list-none flex-col gap-1 p-0">
      {shown.map((record) => (
        <li key={record.id}>
          {tab === 'foods' ? (
            <LoggableItemRow
              record={record as CustomFood}
              food={customLoggable(record as CustomFood)}
              source="custom"
              context={context}
            />
          ) : tab === 'recipes' ? (
            <LoggableItemRow
              record={record as Recipe}
              food={recipeLoggable(record as Recipe)}
              source="recipe"
              context={context}
            />
          ) : (
            <MealItemRow meal={record as SavedMeal} context={context} />
          )}
        </li>
      ))}
    </ul>
  );
}

export function LibraryList({
  tab,
  query,
  onQueryChange,
  showArchived,
  onShowArchivedChange,
  sections,
  timeline,
  today,
  energyUnit,
  numbersLight,
  selectedId = null,
  isEditing = false,
  onOpen,
  onNew,
}: LibraryListProps) {
  const copy = COPY_BY_TAB[tab];
  const foods = useLibraryRecords('customFoods');
  const recipes = useLibraryRecords('recipes');
  const meals = useLibraryRecords('savedMeals');
  const records = tab === 'foods' ? foods : tab === 'recipes' ? recipes : meals;
  const hasVisibleRecords =
    records !== undefined && records.some((record) => showArchived || !record.archived);
  const [sectionNow] = useState<string | null>(() => sectionAt(sections, Date.now()));
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  // One log at a time: a second press while a write is in flight does nothing (one write per user action).
  const run = (work: () => Promise<unknown>): void => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    void work().finally(() => {
      busy.current = false;
      setPending(false);
    });
  };
  const context: RowContext = {
    sections,
    timeline,
    sectionNow,
    today,
    energyUnit,
    numbersLight,
    disabled: pending,
    selectedId,
    run,
    onOpen,
  };
  return (
    <div className="flex flex-col gap-3">
      {hasVisibleRecords ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={isEditing ? 'secondary' : 'primary'} onPress={onNew}>
            {copy.newLabel}
          </Button>
        </div>
      ) : null}
      <SearchInput label={copy.search} value={query} onChange={onQueryChange} />
      <Switch isSelected={showArchived} onChange={onShowArchivedChange}>
        {LIBRARY_COPY.showArchived}
      </Switch>
      <ItemRows
        tab={tab}
        query={query}
        showArchived={showArchived}
        context={context}
        onNew={onNew}
      />
    </div>
  );
}
