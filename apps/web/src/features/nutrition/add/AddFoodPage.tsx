/**
 * Add Food (`/food/$day/add`): Search, Recent, Frequent, Mine and Quick. Everything is local and offline: search runs
 * on the search worker, Recent and Frequent come from the derived usage, Mine from the device's records.
 *
 * A row's `+` logs the food at its usual (or default) amount in one tap; tapping the row opens the serving picker in
 * place of the list. Every log is one write with one Undo toast (`logEntries`).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ListPlus, X } from 'lucide-react';
import {
  buildSnapshot,
  customLoggable,
  defaultServing,
  rankFrequent,
  rankRecent,
  recipeLoggable,
  usualHour,
  type LoggableFood,
  type ServingChoice,
} from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { listCustomFoods, listRecipes, listSavedMeals, useCatalogStatus, useSettings } from '@/db';
import { formatDayHeading, type Day } from '@/lib/dates';
import { formatEnergy } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button, IconButton } from '@/ui/Button';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { SegmentedControl } from '@/ui/RadioGroup';
import { Tab, TabList, TabPanel, Tabs } from '@/ui/Tabs';
import { SearchInput } from '@/ui/TextField';
import { announcePolite, pushToast } from '@/ui/Toast';
import { useDiaryCommand } from '../commandChannel';
import { FoodRow, foodDetail, logLabel } from '../components/FoodRow';
import {
  logEntries,
  sectionAt,
  sectionName,
  shiftToDay,
  type DiarySection,
  type EntryPlacement,
} from '../data';
import { foodCount } from '../format';
import { ADD_TABS, type AddFoodSearch, type AddTab } from '../routes';
import { getSearchClient, type SearchHit } from '../search/client';
import { useFoodUsage, useResolvedUsage, type ResolvedUsage } from '../usage';
import { useCurrentDay } from '../useCurrentDay';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { DiaryErrorBoundary } from '../diary/DiaryPage';
import { MultiAdd } from './MultiAddPanel';
import { QuickAddForm } from './QuickAddForm';
import { ServingPicker } from './ServingPicker';

export const CATALOG_LOADING_TEXT =
  'Food database is loading… You can still quick add or create custom foods.';
export const SEARCH_DEBOUNCE_MS = 120;
export const SEARCH_LIMIT = 50;
export const LIST_LIMIT = 20;
const CANT_LOG_TEXT = "This food can't be logged at that amount. Open it to pick another.";

const TAB_LABEL: Readonly<Record<AddTab, string>> = {
  search: 'Search',
  recent: 'Recent',
  frequent: 'Frequent',
  mine: 'Mine',
  quick: 'Quick',
};

export function foundText(total: number): string {
  return `${String(total)} local ${total === 1 ? 'food' : 'foods'} found`;
}

export function noMatchesText(query: string): string {
  return `No local matches for '${query}'`;
}

/** "Usual around 12 PM", or null without enough history. */
export function usualText(usage: Parameters<typeof usualHour>[0]): string | null {
  const hour = usualHour(usage);
  if (hour === null) return null;
  const time = new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' });
  return `Usual around ${time}`;
}

/** A saved meal's total energy, or its food count in numbers-light. */
function mealDetail(
  items: readonly NutritionSnapshot[],
  energyUnit: EnergyUnit,
  numbersLight: boolean,
): string {
  const count = foodCount(items.length);
  if (numbersLight) return count;
  const kcal = items.reduce((sum, item) => sum + (item.totals['energyKcal'] ?? 0), 0);
  return `${count} · ${formatEnergy(kcal, energyUnit)}`;
}

interface Picking {
  readonly food: LoggableFood;
  readonly initial: ServingChoice;
  readonly opener: HTMLElement | null;
}

interface ListContext {
  readonly where: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onLog: (food: LoggableFood, choice: ServingChoice) => void;
  readonly onOpen: (food: LoggableFood, choice: ServingChoice) => void;
  readonly onLogMeal: (name: string, items: readonly NutritionSnapshot[]) => void;
}

function LoggableRow({
  food,
  usual,
  subtitle,
  context,
}: {
  readonly food: LoggableFood;
  readonly usual?: ServingChoice | null;
  readonly subtitle?: string | null;
  readonly context: ListContext;
}) {
  const choice = defaultServing(food, usual ?? null);
  const snapshot = buildSnapshot(food, choice);
  return (
    <li>
      <FoodRow
        name={food.name}
        brand={food.brand}
        source={food.source}
        detail={
          snapshot ? foodDetail(snapshot, context.energyUnit, context.numbersLight) : CANT_LOG_TEXT
        }
        {...(subtitle ? { subtitle } : {})}
        logLabel={
          snapshot ? logLabel(snapshot, context.where) : `Log ${food.name} to ${context.where}`
        }
        isLogDisabled={!snapshot}
        onOpen={() => {
          context.onOpen(food, choice);
        }}
        onLog={() => {
          context.onLog(food, choice);
        }}
      />
    </li>
  );
}

function MealRow({
  name,
  items,
  context,
}: {
  readonly name: string;
  readonly items: readonly NutritionSnapshot[];
  readonly context: ListContext;
}) {
  return (
    <li>
      <FoodRow
        name={name}
        source="meal"
        detail={mealDetail(items, context.energyUnit, context.numbersLight)}
        logLabel={`Log saved meal ${name}, ${foodCount(items.length)}, to ${context.where}`}
        isLogDisabled={items.length === 0}
        onLog={() => {
          context.onLogMeal(name, items);
        }}
      />
    </li>
  );
}

function RowList({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col p-0">
      {children}
    </ul>
  );
}

function SearchTab({
  initialQuery,
  context,
  onQuickAdd,
  onMultiAdd,
  inputHost,
}: {
  readonly initialQuery: string;
  readonly context: ListContext;
  readonly onQuickAdd: () => void;
  readonly onMultiAdd: () => void;
  readonly inputHost: React.RefObject<HTMLDivElement | null>;
}) {
  const catalog = useCatalogStatus();
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<{
    readonly query: string;
    readonly hits: SearchHit[];
    readonly total: number;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed === '') return;
    let live = true;
    const timer = window.setTimeout(() => {
      getSearchClient()
        .search(trimmed, { limit: SEARCH_LIMIT })
        .then((next) => {
          if (!live) return;
          if (!next) {
            setFailed(true);
            return;
          }
          if (next.query !== trimmed) return;
          setFailed(false);
          setResult({ query: next.query, hits: next.hits, total: next.total });
          announcePolite(next.total === 0 ? noMatchesText(trimmed) : foundText(next.total));
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const shown = trimmed !== '' && result?.query === trimmed ? result : null;

  return (
    <div className="flex flex-col gap-3">
      {catalog.status === 'loading' ? <Banner variant="info">{CATALOG_LOADING_TEXT}</Banner> : null}
      <div ref={inputHost} data-food-search>
        <SearchInput
          label="Search foods"
          placeholder="Chicken, oats, my recipes…"
          value={query}
          onChange={setQuery}
          autoFocus
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="soft"
          size="sm"
          leadingIcon={<ListPlus aria-hidden="true" className="size-4" />}
          onPress={onMultiAdd}
        >
          Add several at once
        </Button>
      </div>
      {failed ? (
        <Banner variant="warning">
          Search isn't available right now. Recent, Mine and Quick still work.
        </Banner>
      ) : null}
      {trimmed === '' ? (
        <p className="text-[length:var(--text-sm)] text-fg-muted">
          Search the food database, your custom foods, recipes and saved meals. Everything stays on
          this device.
        </p>
      ) : shown === null ? (
        failed ? null : (
          <LoadingSkeleton lines={3} />
        )
      ) : shown.total === 0 ? (
        <EmptyState
          title={noMatchesText(trimmed)}
          description="Try fewer words or another spelling, or quick add the energy and macros."
          action={
            <Button variant="secondary" onPress={onQuickAdd}>
              Quick add
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-[length:var(--text-sm)] text-fg-muted">{foundText(shown.total)}</p>
          <RowList label="Search results">
            {shown.hits.map((hit) =>
              hit.kind === 'meal' ? (
                <MealRow
                  key={hit.id}
                  name={hit.meal.name}
                  items={hit.meal.items}
                  context={context}
                />
              ) : (
                <LoggableRow key={hit.id} food={hit.food} context={context} />
              ),
            )}
          </RowList>
        </>
      )}
    </div>
  );
}

function UsageTab({
  kind,
  sectionId,
  context,
  onSearch,
}: {
  readonly kind: 'recent' | 'frequent';
  readonly sectionId: string | null;
  readonly context: ListContext;
  readonly onSearch: () => void;
}) {
  const usage = useFoodUsage();
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    if (!usage.value) return undefined;
    return kind === 'recent'
      ? rankRecent(usage.value, { now, hour: new Date(now).getHours(), sectionId }, LIST_LIMIT)
      : rankFrequent(usage.value, LIST_LIMIT);
  }, [usage.value, kind, now, sectionId]);
  const resolved = useResolvedUsage(rows);

  if (resolved === undefined) return <LoadingSkeleton lines={3} />;
  if (resolved.length === 0) {
    return (
      <EmptyState
        title="Nothing logged yet"
        description="Foods you log show up here, so the next time takes one tap."
        action={
          <Button variant="secondary" onPress={onSearch}>
            Search foods
          </Button>
        }
      />
    );
  }
  return (
    <RowList label={kind === 'recent' ? 'Recent foods' : 'Frequent foods'}>
      {resolved.map(({ usage: row, food }: ResolvedUsage) => (
        <LoggableRow
          key={row.foodKey}
          food={food}
          usual={row.usual}
          subtitle={
            kind === 'recent'
              ? usualText(row)
              : `Logged ${String(row.count)} ${row.count === 1 ? 'time' : 'times'}`
          }
          context={context}
        />
      ))}
    </RowList>
  );
}

type MineFilter = 'all' | 'custom' | 'recipes' | 'meals';

interface MineData {
  readonly foods: readonly LoggableFood[];
  readonly recipes: readonly LoggableFood[];
  readonly meals: readonly {
    readonly id: string;
    readonly name: string;
    readonly items: readonly NutritionSnapshot[];
  }[];
}

const byName = (a: { readonly name: string }, b: { readonly name: string }) =>
  a.name.localeCompare(b.name);

async function loadMine(): Promise<MineData> {
  const [foods, recipes, meals] = await Promise.all([
    listCustomFoods(),
    listRecipes(),
    listSavedMeals(),
  ]);
  return {
    foods: foods
      .filter((food) => !food.archived)
      .map(customLoggable)
      .sort(byName),
    recipes: recipes
      .filter((recipe) => !recipe.archived)
      .map(recipeLoggable)
      .filter((food): food is LoggableFood => food !== null)
      .sort(byName),
    meals: meals
      .filter((meal) => !meal.archived)
      .map((meal) => ({ id: meal.id, name: meal.name, items: meal.items }))
      .sort(byName),
  };
}

function MineTab({ context }: { readonly context: ListContext }) {
  const [filter, setFilter] = useState<MineFilter>('all');
  const [data, setData] = useState<MineData | null>(null);

  useEffect(() => {
    let live = true;
    loadMine()
      .then((next) => {
        if (live) setData(next);
      })
      .catch(() => {
        if (live) setData({ foods: [], recipes: [], meals: [] });
      });
    return () => {
      live = false;
    };
  }, []);

  const showFoods = filter === 'all' || filter === 'custom';
  const showRecipes = filter === 'all' || filter === 'recipes';
  const showMeals = filter === 'all' || filter === 'meals';
  const count =
    data === null
      ? 0
      : (showFoods ? data.foods.length : 0) +
        (showRecipes ? data.recipes.length : 0) +
        (showMeals ? data.meals.length : 0);

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl<MineFilter>
        aria-label="Show"
        options={[
          { value: 'all', label: 'All' },
          { value: 'custom', label: 'Custom foods' },
          { value: 'recipes', label: 'Recipes' },
          { value: 'meals', label: 'Saved meals' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {data === null ? (
        <LoadingSkeleton lines={3} />
      ) : count === 0 ? (
        <EmptyState
          title="Nothing saved here yet"
          description="To save a meal, select entries in the diary, then choose Save as meal."
        />
      ) : (
        <RowList label="Your foods">
          {showFoods
            ? data.foods.map((food) => (
                <LoggableRow key={food.foodKey} food={food} context={context} />
              ))
            : null}
          {showRecipes
            ? data.recipes.map((food) => (
                <LoggableRow key={food.foodKey} food={food} context={context} />
              ))
            : null}
          {showMeals
            ? data.meals.map((meal) => (
                <MealRow key={meal.id} name={meal.name} items={meal.items} context={context} />
              ))
            : null}
        </RowList>
      )}
    </div>
  );
}

export interface AddFoodPageProps {
  readonly day: Day;
  readonly search: AddFoodSearch;
}

export function AddFoodPage({ day, search }: AddFoodPageProps) {
  const navigate = useNavigate();
  const today = useCurrentDay();
  const settings = useSettings();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const sections: readonly DiarySection[] = settings.diary.sections;
  const energyUnit = settings.units.energy;
  const numbersLight = settings.wellbeing.numbersLight;

  const askedSection =
    search.section && sections.some((s) => s.id === search.section) ? search.section : null;
  const timeline = settings.diary.mode === 'timeline' && askedSection === null;
  const [sectionId] = useState<string | null>(
    () => askedSection ?? (timeline ? null : sectionAt(sections, Date.now())),
  );
  const pickerSections = timeline ? [] : sections;
  const where = sectionName(sections, sectionId);
  const dayLabel = formatDayHeading(day, { today, style: 'long' });
  const toastWhere = (id: string | null) =>
    day === today ? sectionName(sections, id) : `${sectionName(sections, id)}, ${dayLabel}`;

  const tab: AddTab = search.tab ?? 'search';
  const [picking, setPicking] = useState<Picking | null>(null);
  const [multi, setMulti] = useState(false);
  const [pending, setPending] = useState(false);
  const inputHost = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  const closeHref = search.returnTo ?? `/food/${day}`;
  const setTab = (next: AddTab): void => {
    const params = new URLSearchParams();
    if (search.section) params.set('section', search.section);
    if (search.returnTo) params.set('returnTo', search.returnTo);
    params.set('tab', next);
    setPicking(null);
    setMulti(false);
    void navigate({ href: `/food/${day}/add?${params.toString()}`, replace: true });
  };

  useDiaryCommand((command) => {
    if (command !== 'focusSearch') return false;
    if (tab !== 'search') setTab('search');
    window.setTimeout(() => inputHost.current?.querySelector('input')?.focus(), 0);
    return true;
  });

  const placement = (id: string | null, extra: Partial<EntryPlacement> = {}): EntryPlacement => ({
    day,
    sectionId: id,
    loggedAt: day === today ? Date.now() : shiftToDay(Date.now(), day),
    ...extra,
  });

  const log = async (
    items: readonly { snapshot: NutritionSnapshot; placement: EntryPlacement }[],
    id: string | null,
  ) => {
    setPending(true);
    try {
      return (await logEntries(items, toastWhere(id))) !== null;
    } finally {
      setPending(false);
    }
  };

  const context: ListContext = {
    where: day === today ? where : `${where}, ${dayLabel}`,
    energyUnit,
    numbersLight,
    onLog: (food, choice) => {
      const snapshot = buildSnapshot(food, choice);
      if (!snapshot) {
        pushToast({ message: CANT_LOG_TEXT, variant: 'neutral' });
        return;
      }
      void log([{ snapshot, placement: placement(sectionId) }], sectionId);
    },
    onOpen: (food, choice) => {
      const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPicking({ food, initial: choice, opener });
    },
    onLogMeal: (name, items) => {
      const group = { id: crypto.randomUUID(), label: name };
      void log(
        items.map((snapshot) => ({ snapshot, placement: placement(sectionId, { group }) })),
        sectionId,
      );
    },
  };

  const closePicker = (): void => {
    const opener = picking?.opener ?? null;
    setPicking(null);
    window.setTimeout(() => {
      if (opener?.isConnected) opener.focus();
      else heading.current?.focus();
    }, 0);
  };

  const HeadingTag = isDesktop ? 'h2' : 'h1';
  const title = `Add to ${where}`;

  let body: ReactNode;
  if (picking) {
    body = (
      <ServingPicker
        food={picking.food}
        initial={picking.initial}
        sections={pickerSections}
        sectionId={sectionId}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        isPending={pending}
        headingLevel={isDesktop ? 3 : 2}
        onCancel={closePicker}
        onSubmit={(snapshot, id) => {
          void log([{ snapshot, placement: placement(id) }], id).then((ok) => {
            if (ok) closePicker();
          });
        }}
      />
    );
  } else if (multi) {
    body = (
      <MultiAdd
        sections={pickerSections}
        sectionId={sectionId}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        onCancel={() => {
          setMulti(false);
        }}
        onSubmit={async (snapshots, id) => {
          const ok = await log(
            snapshots.map((snapshot) => ({ snapshot, placement: placement(id) })),
            id,
          );
          if (ok) setMulti(false);
          return ok;
        }}
      />
    );
  } else {
    body = (
      <Tabs
        selectedKey={tab}
        onSelectionChange={(key) => {
          setTab(String(key) as AddTab);
        }}
      >
        <TabList aria-label="Ways to add food">
          {ADD_TABS.map((id) => (
            <Tab key={id} id={id}>
              {TAB_LABEL[id]}
            </Tab>
          ))}
        </TabList>
        <TabPanel id="search" className="pt-3">
          <SearchTab
            initialQuery={search.q ?? ''}
            context={context}
            inputHost={inputHost}
            onQuickAdd={() => {
              setTab('quick');
            }}
            onMultiAdd={() => {
              setMulti(true);
            }}
          />
        </TabPanel>
        <TabPanel id="recent" className="pt-3">
          <UsageTab
            kind="recent"
            sectionId={sectionId}
            context={context}
            onSearch={() => {
              setTab('search');
            }}
          />
        </TabPanel>
        <TabPanel id="frequent" className="pt-3">
          <UsageTab
            kind="frequent"
            sectionId={sectionId}
            context={context}
            onSearch={() => {
              setTab('search');
            }}
          />
        </TabPanel>
        <TabPanel id="mine" className="pt-3">
          <MineTab context={context} />
        </TabPanel>
        <TabPanel id="quick" className="pt-3">
          <QuickAddForm
            sections={pickerSections}
            sectionId={sectionId}
            energyUnit={energyUnit}
            numbersLight={numbersLight}
            isPending={pending}
            onSubmit={({ snapshot, energyDerived, sectionId: id }) =>
              log([{ snapshot, placement: placement(id, { flags: { energyDerived } }) }], id)
            }
          />
        </TabPanel>
      </Tabs>
    );
  }

  return (
    <div className="flex min-h-full flex-col" data-testid="add-food-page">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center justify-between gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5">
        <HeadingTag
          ref={heading}
          tabIndex={-1}
          data-add-food-heading
          className="m-0 min-w-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg outline-none"
        >
          {title}
          {day === today ? null : (
            <span className="font-normal text-fg-muted">{` · ${dayLabel}`}</span>
          )}
        </HeadingTag>
        <IconButton
          aria-label="Close Add food"
          onPress={() => {
            void navigate({ href: closeHref });
          }}
        >
          <X aria-hidden="true" className="size-5" />
        </IconButton>
      </header>
      <div className="flex flex-col gap-3 px-4 py-3 lg:px-6">{body}</div>
    </div>
  );
}

/** The `/food/$day/add` route component. */
export function AddFoodRoute() {
  const params: { readonly day?: string } = useParams({ strict: false });
  const search: AddFoodSearch = useSearch({ strict: false });
  const day: Day = params.day ?? '';
  return (
    <DiaryErrorBoundary key={day}>
      <AddFoodPage day={day} search={search} />
    </DiaryErrorBoundary>
  );
}
