/**
 * Add Food (`/food/$day/add`): Search, Recent, Frequent, Mine and Quick. Everything is local and offline: search runs
 * on the search worker, Recent and Frequent come from the derived usage, Mine from the device's records.
 *
 * A row's `+` logs the food at its usual (or default) amount in one tap; tapping the row opens the serving picker in
 * place of the list. Every log is one write with one Undo toast (`logEntries`).
 */
import {
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ListPlus, ScanBarcode, Sparkles, X } from 'lucide-react';
import {
  buildSnapshot,
  customLoggable,
  defaultServing,
  rankFrequent,
  rankRecent,
  recipeLoggable,
  shouldCheckLabel,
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
import { EmptyState, ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { SegmentedControl, SegmentedControlRow } from '@/ui/RadioGroup';
import { Select } from '@/ui/Select';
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
import { retryableLazy } from '../lazyChunk';
import type { OffPickExtra } from '../off/extra';
import { OffSearchBoundary } from '../off/OffSearchBoundary';
import {
  ADD_TABS,
  SEARCH_PARAM_MAX,
  parseAddFoodSearch,
  type AddFoodSearch,
  type AddTab,
} from '../routes';
import { SCAN_TRIGGER, SCAN_TRIGGER_LABEL } from '../scan/copy';
import { markScanOpener, takeScanFocusBack } from '../scan/focusBack';
import { getSearchClient, type SearchHit } from '../search/client';
import { useCatalogSearchGateFor } from '../search/useCatalogSearchGate';
import { useFoodUsage, useResolvedUsage, type ResolvedUsage } from '../usage';
import { CheckLabelBanner } from '../library/CheckLabelFix';
import { LIBRARY_COPY } from '../library/copy';
import { barcodeFromFoodKey } from '../library/foods/barcode';
import { useCurrentDay } from '../useCurrentDay';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { DiaryErrorBoundary } from '../diary/DiaryErrorBoundary';
import { ASK_AI_BUTTON_NAME, ASK_AI_BUTTON_TEXT } from '../ask-ai/copy';
import { MultiAdd } from './MultiAddPanel';
import { QuickAddForm } from './QuickAddForm';
import { CATALOG_LOADING_SHORT_TEXT, showCatalogLoadingBanner } from '../search/catalogBanner';
import { ScrollAnchor } from './ScrollAnchor';
import { ServingPicker } from './ServingPicker';

/** The Open Food Facts name search (B5b-1): its own chunk, loaded when a search has text. */
const OffSearchChunk = retryableLazy(() => import('../off/OffSearch'));

export const CATALOG_LOADING_TEXT = `${CATALOG_LOADING_SHORT_TEXT} You can still quick add or create custom foods.`;
/** Copied as `SEARCH_DEBOUNCE_MS` in `e2e/food-search-catalog-ready.spec.ts`, which holds this timer: change both. */
export const SEARCH_DEBOUNCE_MS = 120;
/** How long the typed query waits before it is written to the URL's `q` (replace, so no history entry per key). */
export const QUERY_URL_DELAY_MS = 300;
export const SEARCH_LIMIT = 50;
export const LIST_LIMIT = 20;
export const SEARCH_UNAVAILABLE_TEXT =
  "Search isn't available right now. Recent, Mine and Quick still work.";
const CANT_LOG_TEXT = "This food can't be logged at that amount. Open it to pick another.";

/** Matches `Button` (`variant="soft"`, `size="md"`) so Ask AI pairs cleanly across every tab. */
const ASK_AI_LINK_CLASSES = [
  'inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer select-none',
  'items-center justify-center gap-2 rounded-[8px] border border-transparent',
  'bg-accent-soft px-4 text-[length:var(--text-base)] font-semibold',
  'text-accent-text no-underline motion-safe:transition-colors',
  'duration-[var(--duration-instant)] hover:brightness-95 active:brightness-90',
].join(' ');

const PAGE_HEADER_CLASSES = [
  'sticky top-0 max-lg:static [@media(max-height:700px)]:static',
  'z-[var(--z-sticky)] flex flex-col gap-2 border-b border-line-subtle',
  'bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3',
  'lg:px-6 lg:pt-5',
].join(' ');

const PAGE_HEADING_CLASSES = [
  'm-0 min-w-0 break-words text-[length:var(--text-xl)] font-semibold',
  'tracking-tight text-fg outline-none',
].join(' ');

/** The two modes of the Quick tab (`screens/food.md` Route 3). */
type QuickMode = 'quick' | 'multi';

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

/** Whether a food from a shared database needs the "Check the label" flag and warning. */
function needsCheckLabel(
  source: NutritionSnapshot['source'],
  per: NutritionSnapshot['per'],
): boolean {
  return source !== 'custom' && source !== 'recipe' && per !== null && shouldCheckLabel(per);
}

interface Picking {
  readonly food: LoggableFood;
  readonly initial: ServingChoice;
  readonly opener: HTMLElement | null;
  /** The section the picker opened for; a new `?section=` closes it. */
  readonly sectionId: string | null;
  /** From an Open Food Facts result: the check-the-label flag and the banner over the picker (B5b-1). */
  readonly extra?: OffPickExtra | undefined;
}

interface ListContext {
  readonly where: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onLog: (food: LoggableFood, choice: ServingChoice, extra?: OffPickExtra) => void;
  readonly onOpen: (food: LoggableFood, choice: ServingChoice, extra?: OffPickExtra) => void;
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

function SearchResultsBody({
  trimmed,
  shown,
  failed,
  context,
  onQuickAdd,
  onCreateFood,
  onMultiAdd,
  fallbackReturnTo,
}: {
  readonly trimmed: string;
  readonly shown: {
    readonly query: string;
    readonly hits: SearchHit[];
    readonly total: number;
  } | null;
  readonly failed: boolean;
  readonly context: ListContext;
  readonly onQuickAdd: () => void;
  readonly onCreateFood: () => void;
  readonly onMultiAdd: () => void;
  readonly fallbackReturnTo: string;
}) {
  return (
    <div className="flex flex-col gap-3">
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
      {failed ? <Banner variant="warning">{SEARCH_UNAVAILABLE_TEXT}</Banner> : null}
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
          description={
            context.numbersLight
              ? 'Try fewer words or another spelling, create a custom food, or quick add macros.'
              : 'Try fewer words or another spelling, create a custom food, or quick add calories and macros.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onPress={onCreateFood}>
                Create custom food
              </Button>
              <Button variant="ghost" onPress={onQuickAdd}>
                Quick add
              </Button>
            </div>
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
      {trimmed === '' ? null : (
        <OffSearchBoundary>
          <Suspense fallback={null}>
            <OffSearchChunk query={trimmed} fallbackReturnTo={fallbackReturnTo} context={context} />
          </Suspense>
        </OffSearchBoundary>
      )}
    </div>
  );
}

/** Recent or Frequent. A first usage derive that fails shows an error whose Try again remounts the list. */
function UsageTab(props: {
  readonly kind: 'recent' | 'frequent';
  readonly sectionId: string | null;
  readonly context: ListContext;
  readonly syncWorker: boolean;
  readonly onSearch: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  return (
    <UsageList
      key={attempt}
      {...props}
      onRetry={() => {
        setAttempt((value) => value + 1);
      }}
    />
  );
}

export const USAGE_ERROR_TEXT = 'Your diary is safe on this device. Try again, or search instead.';

function UsageList({
  kind,
  sectionId,
  context,
  syncWorker,
  onSearch,
  onRetry,
}: {
  readonly kind: 'recent' | 'frequent';
  readonly sectionId: string | null;
  readonly context: ListContext;
  readonly syncWorker: boolean;
  readonly onSearch: () => void;
  readonly onRetry: () => void;
}) {
  const usage = useFoodUsage(syncWorker);
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    if (!usage.value) return undefined;
    return kind === 'recent'
      ? rankRecent(usage.value, { now, hour: new Date(now).getHours(), sectionId }, LIST_LIMIT)
      : rankFrequent(usage.value, LIST_LIMIT);
  }, [usage.value, kind, now, sectionId]);
  const resolved = useResolvedUsage(rows);

  // useDerived stops retrying after a first derive fails, so the skeleton would never go away.
  if (usage.status === 'error' && usage.value === undefined) {
    return (
      <ErrorState
        title={
          kind === 'recent'
            ? "Couldn't list your recent foods"
            : "Couldn't list your frequent foods"
        }
        description={USAGE_ERROR_TEXT}
        onRetry={onRetry}
        secondaryAction={
          <Button variant="ghost" size="sm" onPress={onSearch}>
            Search foods
          </Button>
        }
      />
    );
  }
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

const LIBRARY_PATH: Readonly<Record<MineFilter, string>> = {
  all: '/food/library/foods',
  custom: '/food/library/foods',
  recipes: '/food/library/recipes',
  meals: '/food/library/meals',
};

function MineTab({ context }: { readonly context: ListContext }) {
  const navigate = useNavigate();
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
      <SegmentedControlRow>
        <SegmentedControl<MineFilter>
          aria-label="Show"
          options={[
            { value: 'all', label: 'All' },
            { value: 'custom', label: 'Foods' },
            { value: 'recipes', label: 'Recipes' },
            { value: 'meals', label: 'Meals' },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </SegmentedControlRow>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onPress={() => {
            void navigate({ href: `${LIBRARY_PATH[filter]}/new` });
          }}
        >
          {LIBRARY_COPY.newByFilter[filter]}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onPress={() => {
            void navigate({ href: LIBRARY_PATH[filter] });
          }}
        >
          {LIBRARY_COPY.openLibrary}
        </Button>
      </div>
      {data === null ? (
        <LoadingSkeleton lines={3} />
      ) : count === 0 ? (
        <EmptyState
          title="Nothing saved here yet"
          description={
            filter === 'meals'
              ? 'To save a meal, select entries in the diary, then choose Save as meal.'
              : 'Create custom foods and recipes in Food library, or select diary entries to save a meal.'
          }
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
  /** True when mounted directly in the desktop `/food/$day` default split pane (Q3-2-8). */
  readonly embedded?: boolean;
}

export function AddFoodPage({ day, search, embedded = false }: AddFoodPageProps) {
  const navigate = useNavigate();
  const today = useCurrentDay();
  const settings = useSettings();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const sections: readonly DiarySection[] = settings.diary.sections;
  const energyUnit = settings.units.energy;
  const numbersLight = settings.wellbeing.numbersLight;

  const [embeddedSection, setEmbeddedSection] = useState<string | null>(null);
  const [embeddedTab, setEmbeddedTab] = useState<AddTab>(search.tab ?? 'recent');
  const [searchActivated, setSearchActivated] = useState(!embedded);
  const askedSection = embedded
    ? embeddedSection
    : search.section && sections.some((s) => s.id === search.section)
      ? search.section
      : null;
  const timeline = settings.diary.mode === 'timeline' && askedSection === null;
  // The section for the time of day is fixed when the page opens; a `?section=` (the diary's Add food on desktop,
  // while this pane stays mounted) always wins, so the page never logs into a section the URL no longer names.
  const [sectionNow] = useState<string | null>(() => sectionAt(sections, Date.now()));
  const sectionId: string | null = askedSection ?? (timeline ? null : sectionNow);
  const pickerSections = timeline ? [] : sections;
  const where = sectionName(sections, sectionId);
  const dayLabel = formatDayHeading(day, { today, style: 'long' });
  const toastWhere = (id: string | null) =>
    day === today ? sectionName(sections, id) : `${sectionName(sections, id)}, ${dayLabel}`;

  const urlQuery = embedded ? '' : (search.q ?? '');
  const catalog = useCatalogStatus();
  // A query that was answered while the catalog loaded runs again when the catalog is ready (K65).
  const { prepare } = useCatalogSearchGateFor(catalog);
  const [draft, setDraft] = useState({ text: urlQuery, base: urlQuery, written: urlQuery });
  const query = urlQuery === draft.base || urlQuery === draft.written ? draft.text : urlQuery;
  const trimmed = query.trim();
  const [searchResult, setSearchResult] = useState<{
    readonly query: string;
    readonly hits: SearchHit[];
    readonly total: number;
    /** Asked while the catalog was loading: once it is ready, the loading banner stays until a newer answer lands. */
    readonly whileLoading: boolean;
  } | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  // An answer asked while the catalog loaded never outlives the query it answered. Once the box is empty by any route
  // (clearing it, Quick add, a tab change, a URL `q` cleared by Back or Forward), it is forgotten, so a later query
  // neither brings the loading banner back nor replays the old "No local matches". Adjusting state while rendering
  // re-renders before the commit, so no frame shows the old answer.
  if (trimmed === '' && searchResult?.whileLoading === true) setSearchResult(null);
  const catalogLoading = catalog.status === 'loading';
  // Read when a search is sent, so the search does not run again when the catalog goes from loading to error. From
  // loading to ready, `prepare` changes and runs it again (K65).
  const catalogIsLoading = useEffectEvent((): boolean => catalogLoading);

  const [typedTab, setTypedTab] = useState<AddTab | null>(null);
  const baseTab: AddTab = embedded ? embeddedTab : (search.tab ?? 'search');
  const tab: AddTab = typedTab ?? baseTab;
  const [openPicker, setPicking] = useState<Picking | null>(null);
  const picking = openPicker?.sectionId === sectionId ? openPicker : null;
  const [pending, setPending] = useState(false);
  const searchRowRef = useRef<HTMLDivElement | null>(null);
  const inputHost = useRef<HTMLDivElement | null>(null);
  const scanHost = useRef<HTMLSpanElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  // Closing the scanner by going back lands here again: the Scan button takes focus back.
  useEffect(() => {
    if (takeScanFocusBack()) scanHost.current?.querySelector('button')?.focus();
  }, []);

  // Quick tab mode: router state `{ quickMode: 'multi' }` (Search's shortcut, B5c's "Describe instead") opens
  // Multi-Add with its text box focused. The user's own toggle wins until the next navigation.
  const locationState = useLocation({ select: (location) => location.state });
  const stateKey = locationState.__TSR_key ?? locationState.key;
  const askedMulti = locationState.quickMode === 'multi';
  const [modeChoice, setModeChoice] = useState<{
    readonly mode: QuickMode;
    readonly key: string | undefined;
  } | null>(null);
  const chosen = modeChoice !== null && modeChoice.key === stateKey ? modeChoice.mode : null;
  const quickMode: QuickMode = chosen ?? (askedMulti ? 'multi' : 'quick');
  const chooseMode = (mode: QuickMode): void => {
    setModeChoice({ mode, key: stateKey });
  };
  // `{ focusAskAi: true }` (Ask your AI's Not now and Back) restores focus to the Ask AI link on the
  // return tab and scrolls it into view immediately and after cold-load route scroll restoration.
  // Pending scroll timers cancel only on unmount so state changes during cold hydration cannot drop
  // the scroll (B16 m1, Q3F-2 M3, N2).
  const askAiLink = useRef<HTMLAnchorElement | null>(null);
  const askAiScrollTimers = useRef<{ f1: number; f2: number; t: number }>({ f1: 0, f2: 0, t: 0 });
  const focusAskAi = locationState.focusAskAi === true;
  useEffect(() => {
    const handles = askAiScrollTimers.current;
    return () => {
      window.cancelAnimationFrame(handles.f1);
      window.cancelAnimationFrame(handles.f2);
      window.clearTimeout(handles.t);
    };
  }, []);
  useEffect(() => {
    if (!focusAskAi) return;
    const link = askAiLink.current;
    if (!link) return;
    const centerLink = (refocus: boolean): void => {
      if (!link.isConnected) return;
      if (refocus) link.focus();
      if (typeof link.scrollIntoView === 'function') {
        link.scrollIntoView({ block: 'center' });
      }
    };
    centerLink(true);
    let settledScrollY = window.scrollY;
    const handles = askAiScrollTimers.current;
    window.cancelAnimationFrame(handles.f1);
    window.cancelAnimationFrame(handles.f2);
    window.clearTimeout(handles.t);
    handles.f1 = window.requestAnimationFrame(() => {
      handles.f2 = window.requestAnimationFrame(() => {
        centerLink(true);
        settledScrollY = window.scrollY;
      });
    });
    handles.t = window.setTimeout(() => {
      // n1: re-centre only if the user neither scrolled away nor moved focus (incl. to document.body).
      if (document.activeElement === link && window.scrollY === settledScrollY) {
        centerLink(false);
      }
    }, 150);
  }, [focusAskAi, stateKey]);

  const closeHref = search.returnTo ?? `/food/${day}`;
  const askAiHref = `/food/${day}/ask-ai${sectionId === null ? '' : `?section=${encodeURIComponent(sectionId)}`}`;
  const addHref = useCallback(
    (next: {
      readonly q?: string | undefined;
      readonly tab?: AddTab | undefined;
      readonly section?: string | undefined;
    }): string => {
      const params = new URLSearchParams();
      const targetSection = next.section !== undefined ? next.section : search.section;
      if (targetSection) params.set('section', targetSection);
      if (search.returnTo) params.set('returnTo', search.returnTo);
      if (next.q) params.set('q', next.q);
      if (next.tab) params.set('tab', next.tab);
      const text = params.toString();
      return `/food/${day}/add${text === '' ? '' : `?${text}`}`;
    },
    [day, search.section, search.returnTo],
  );
  const setTab = useCallback(
    (next: AddTab): void => {
      setPicking(null);
      setTypedTab(null);
      if (embedded) {
        setEmbeddedTab(next);
        return;
      }
      void navigate({ href: addHref({ q: search.q, tab: next }), replace: true });
    },
    [addHref, embedded, navigate, search.q],
  );
  const setSection = (nextSection: string): void => {
    setPicking(null);
    if (embedded) {
      setEmbeddedSection(nextSection);
      return;
    }
    void navigate({
      href: addHref({ section: nextSection, q: search.q, tab }),
      replace: true,
    });
  };
  const searchTab = search.tab;
  const commitQuery = useCallback(
    (q: string): void => {
      if (embedded) return;
      const nextTab = q !== '' ? 'search' : searchTab;
      void navigate({ href: addHref({ q, tab: nextTab }), replace: true });
    },
    [navigate, addHref, embedded, searchTab],
  );
  const openScan = (): void => {
    const params = new URLSearchParams();
    if (sectionId) params.set('section', sectionId);
    const text = params.toString();
    markScanOpener();
    void navigate({ href: `/food/${day}/scan${text === '' ? '' : `?${text}`}` });
  };
  const openMultiAdd = (): void => {
    setPicking(null);
    setTypedTab(null);
    if (embedded) {
      setEmbeddedTab('quick');
      chooseMode('multi');
      return;
    }
    void navigate({
      href: addHref({ q: search.q, tab: 'quick' }),
      replace: true,
      state: { quickMode: 'multi' },
    });
  };

  useEffect(() => {
    if (trimmed === '') return;
    let live = true;
    const timer = window.setTimeout(() => {
      const whileLoading = catalogIsLoading();
      const client = getSearchClient();
      prepare(client);
      client
        .search(trimmed, { limit: SEARCH_LIMIT })
        .then((next) => {
          // null: a newer query replaced this one, so there is nothing to show or report.
          if (!live || next === null) return;
          // The client answers a crashed or missing worker with an empty result and sets `failed`.
          if (client.failed) {
            setSearchFailed(true);
            return;
          }
          if (next.query !== trimmed) return;
          setSearchFailed(false);
          setSearchResult({
            query: next.query,
            hits: next.hits,
            total: next.total,
            whileLoading,
          });
          announcePolite(next.total === 0 ? noMatchesText(trimmed) : foundText(next.total));
        })
        .catch(() => {
          if (live) setSearchFailed(true);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [trimmed, prepare]);

  useEffect(() => {
    if (embedded) return;
    const next = trimmed.length <= SEARCH_PARAM_MAX ? trimmed : '';
    if (next === urlQuery) return;
    const timer = window.setTimeout(() => {
      setDraft((current) => ({ ...current, written: next }));
      commitQuery(next);
    }, QUERY_URL_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [trimmed, urlQuery, commitQuery, embedded]);

  const shownSearch = trimmed !== '' && searchResult?.query === trimmed ? searchResult : null;
  const catalogBanner = showCatalogLoadingBanner({
    status: catalog.status,
    onSearchTab: tab === 'search',
    query: trimmed,
    answeredWhileLoading: searchResult === null ? null : searchResult.whileLoading,
    searchFailed,
  });

  useDiaryCommand((command) => {
    if (command !== 'focusSearch') return false;
    setSearchActivated(true);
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
    onLog: (food, choice, extra) => {
      const snapshot = buildSnapshot(food, choice);
      if (!snapshot) {
        pushToast({ message: CANT_LOG_TEXT, variant: 'neutral' });
        return;
      }
      const flags =
        extra?.flags ?? (needsCheckLabel(food.source, food.per) ? { checkLabel: true } : undefined);
      // Not through `log`: its pending flag is only read by the serving picker and Quick add, and setting it would
      // render the whole page before the write starts.
      void logEntries(
        [{ snapshot, placement: placement(sectionId, flags ? { flags } : {}) }],
        toastWhere(sectionId),
      );
    },
    onOpen: (food, choice, extra) => {
      const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPicking({ food, initial: choice, opener, sectionId, extra });
    },
    onLogMeal: (name, items) => {
      const group = { id: crypto.randomUUID(), label: name };
      void logEntries(
        items.map((snapshot) => ({
          snapshot,
          placement: placement(sectionId, {
            group,
            ...(needsCheckLabel(snapshot.source, snapshot.per)
              ? { flags: { checkLabel: true } }
              : {}),
          }),
        })),
        toastWhere(sectionId),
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
        {...(picking.extra?.banner
          ? // An Open Food Facts result brings its own banner: check the label when needed, and the ODbL line.
            { banner: picking.extra.banner }
          : needsCheckLabel(picking.food.source, picking.food.per)
            ? {
                banner: (
                  <CheckLabelBanner
                    source={{
                      name: picking.food.name,
                      brand: picking.food.brand,
                      barcode: barcodeFromFoodKey(picking.food.foodKey),
                      per: picking.food.per,
                      portions: picking.food.portions,
                      gPerMl: picking.food.gPerMl,
                    }}
                    entryId={null}
                    returnTo={addHref({ q: search.q, tab })}
                  />
                ),
              }
            : {})}
        onCancel={closePicker}
        onSubmit={(snapshot, id) => {
          const flags =
            picking.extra?.flags ??
            (needsCheckLabel(picking.food.source, picking.food.per)
              ? { checkLabel: true }
              : undefined);
          void log([{ snapshot, placement: placement(id, flags ? { flags } : {}) }], id).then(
            (ok) => {
              if (ok) closePicker();
            },
          );
        }}
      />
    );
  } else {
    const fallbackReturnTo = addHref({ q: trimmed || search.q, tab });
    const createCustomParams = new URLSearchParams({ name: trimmed, returnTo: fallbackReturnTo });
    const createCustomHref = `/food/library/foods/new?${createCustomParams.toString()}`;
    body = (
      <div className="flex flex-col gap-3">
        <ScrollAnchor anchorRef={searchRowRef}>
          {catalogBanner ? <Banner variant="info">{CATALOG_LOADING_TEXT}</Banner> : null}
        </ScrollAnchor>
        <div ref={searchRowRef} className="flex flex-wrap items-end gap-2">
          <div
            ref={inputHost}
            data-food-search
            className="min-w-[min(100%,220px)] flex-1"
            onFocusCapture={() => {
              setSearchActivated(true);
            }}
          >
            <SearchInput
              label="Search foods"
              placeholder="Chicken, oats, my recipes…"
              value={query}
              onChange={(text) => {
                setSearchActivated(true);
                setDraft((current) => ({ text, base: urlQuery, written: current.written }));
                if (text.trim() !== '' && tab !== 'search') {
                  setTypedTab('search');
                }
              }}
              autoFocus={!embedded && tab === 'search' && !focusAskAi}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2" data-search-actions>
            <span ref={scanHost} className="shrink-0">
              <Button
                variant="soft"
                aria-label={SCAN_TRIGGER_LABEL}
                leadingIcon={<ScanBarcode aria-hidden="true" className="size-4" />}
                onPress={openScan}
              >
                {SCAN_TRIGGER}
              </Button>
            </span>
            {tab !== 'quick' ? (
              <a
                ref={askAiLink}
                href={askAiHref}
                aria-label={ASK_AI_BUTTON_NAME}
                className={ASK_AI_LINK_CLASSES}
                data-ask-ai-link
                onClick={(event) => {
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  void navigate({ href: askAiHref, state: { askAiReturnTab: tab } });
                }}
              >
                <Sparkles aria-hidden="true" className="size-4" />
                {ASK_AI_BUTTON_TEXT}
              </a>
            ) : null}
          </div>
        </div>
        {/* React Aria marks the Tabs root data-focus-visible while any field inside has keyboard focus, and the global
            focus rule would then ring the whole panel; the focused control keeps its own ring. */}
        <Tabs
          className="outline-none"
          selectedKey={tab}
          onSelectionChange={(key) => {
            const next = String(key) as AddTab;
            if (next !== 'search' && trimmed !== '') {
              setDraft((current) => ({ text: '', base: urlQuery, written: current.written }));
            }
            setTab(next);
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
            <SearchResultsBody
              trimmed={trimmed}
              shown={shownSearch}
              failed={searchFailed}
              context={context}
              onQuickAdd={() => {
                setDraft((current) => ({ text: '', base: urlQuery, written: current.written }));
                setTab('quick');
              }}
              onCreateFood={() => {
                void navigate({ href: createCustomHref });
              }}
              onMultiAdd={openMultiAdd}
              fallbackReturnTo={fallbackReturnTo}
            />
          </TabPanel>
          <TabPanel id="recent" className="pt-3">
            <UsageTab
              kind="recent"
              sectionId={sectionId}
              context={context}
              syncWorker={searchActivated || tab === 'search'}
              onSearch={() => {
                setSearchActivated(true);
                setTab('search');
              }}
            />
          </TabPanel>
          <TabPanel id="frequent" className="pt-3">
            <UsageTab
              kind="frequent"
              sectionId={sectionId}
              context={context}
              syncWorker={searchActivated || tab === 'search'}
              onSearch={() => {
                setSearchActivated(true);
                setTab('search');
              }}
            />
          </TabPanel>
          <TabPanel id="mine" className="pt-3">
            <MineTab context={context} />
          </TabPanel>
          <TabPanel id="quick" className="flex flex-col gap-4 pt-3">
            <div className="flex flex-wrap items-center gap-2" data-quick-mode-row>
              <SegmentedControl<QuickMode>
                aria-label="Quick add mode"
                options={[
                  { value: 'quick', label: 'Quick Add' },
                  { value: 'multi', label: 'Multi-Add' },
                ]}
                value={quickMode}
                onChange={chooseMode}
              />
              <a
                ref={askAiLink}
                href={askAiHref}
                aria-label={ASK_AI_BUTTON_NAME}
                className={ASK_AI_LINK_CLASSES}
                data-ask-ai-link
                onClick={(event) => {
                  // A plain click goes through the router; a modified click keeps the browser's own link behaviour.
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  void navigate({ href: askAiHref });
                }}
              >
                <Sparkles aria-hidden="true" className="size-4" />
                {ASK_AI_BUTTON_TEXT}
              </a>
            </div>
            {quickMode === 'multi' ? (
              <MultiAdd
                sections={pickerSections}
                sectionId={sectionId}
                onSectionChange={(next) => {
                  if (next !== null) setSection(next);
                }}
                energyUnit={energyUnit}
                numbersLight={numbersLight}
                autoFocus={chosen === null}
                // The page's own banner already says the database is loading: never two notices at once.
                pageNoticeShown={catalogBanner}
                onCancel={() => {
                  chooseMode('quick');
                }}
                onSubmit={(snapshots, id) =>
                  log(
                    snapshots.map((snapshot) => ({
                      snapshot,
                      placement: placement(
                        id,
                        needsCheckLabel(snapshot.source, snapshot.per)
                          ? { flags: { checkLabel: true } }
                          : {},
                      ),
                    })),
                    id,
                  )
                }
              />
            ) : (
              <QuickAddForm
                sections={pickerSections}
                sectionId={sectionId}
                onSectionChange={(next) => {
                  if (next !== null) setSection(next);
                }}
                energyUnit={energyUnit}
                numbersLight={numbersLight}
                isPending={pending}
                onSubmit={({ snapshot, energyDerived, sectionId: id }) =>
                  log([{ snapshot, placement: placement(id, { flags: { energyDerived } }) }], id)
                }
              />
            )}
          </TabPanel>
        </Tabs>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col" data-testid="add-food-page">
      <header className={PAGE_HEADER_CLASSES}>
        <div className="flex items-start justify-between gap-2">
          <HeadingTag
            ref={heading}
            tabIndex={-1}
            data-add-food-heading
            className={PAGE_HEADING_CLASSES}
          >
            {title}
            {day === today ? null : (
              <span className="font-normal text-fg-muted">{` · ${dayLabel}`}</span>
            )}
          </HeadingTag>
          {embedded ? null : (
            <IconButton
              aria-label="Close Add food"
              onPress={() => {
                void navigate({ href: closeHref });
              }}
            >
              <X aria-hidden="true" className="size-5" />
            </IconButton>
          )}
        </div>
        {pickerSections.length > 0 && !picking && tab !== 'quick' ? (
          <Select
            label="Meal section"
            options={pickerSections.map((item) => ({ id: item.id, label: item.name }))}
            selectedKey={sectionId}
            onSelectionChange={setSection}
          />
        ) : null}
      </header>
      <div className="flex flex-col gap-3 px-4 py-3 lg:px-6">{body}</div>
    </div>
  );
}

/** The `/food/$day/add` route component. */
export function AddFoodRoute() {
  const params: { readonly day?: string } = useParams({ strict: false });
  // Parsed again here: the merged search still carries raw URL values for keys a parser leaves out (routes.tsx).
  const search = parseAddFoodSearch(useSearch({ strict: false }));
  const day: Day = params.day ?? '';
  return (
    <DiaryErrorBoundary key={day}>
      <AddFoodPage day={day} search={search} />
    </DiaryErrorBoundary>
  );
}
