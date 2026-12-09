/**
 * The food library page (`/food/library/{foods,recipes,meals}[/$id]`, FD-4 to FD-7).
 *
 * On desktop (>= 1024 px) the list sits in a 380 px column and the editor opens beside it: the page keeps a single
 * `<h1>` ("Food library") and the editor's heading is an `<h2>` with no back link. On phone the list or the editor
 * takes the screen: the list header links back to More, and the editor header carries the single `<h1>` (the item's
 * name) and a back link to its section ("Custom foods", "Recipes", or "Saved meals"). The search text and the
 * archived toggle live in the URL (`?q=&archived=1`) so a reload or a shared link shows the same list.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useSettings } from '@/db';
import { PageHeader } from '@/ui/PageHeader';
import { Tab, TabList, TabPanel, Tabs } from '@/ui/Tabs';
import { useCurrentDay } from '../useCurrentDay';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { LIBRARY_COPY } from './copy';
import type { EditorHeaderConfig } from './EditorShell';
import { libraryHref } from './href';
import { FoodEditor } from './foods/FoodEditor';
import { LibraryBoundary } from './LibraryBoundary';
import { LibraryList } from './LibraryList';
import { MealEditor } from './meals/MealEditor';
import { RecipeEditor } from './recipes/RecipeEditor';
import { LIBRARY_TABS, isLibraryId, type LibraryTab } from './routes';
import { parseFoodsSearch, type FoodsSearch } from './search';

const TAB_LABEL: Readonly<Record<LibraryTab, string>> = {
  foods: LIBRARY_COPY.tabFoods,
  recipes: LIBRARY_COPY.tabRecipes,
  meals: LIBRARY_COPY.tabMeals,
};

const URL_DELAY_MS = 300;

interface LibraryPageProps {
  readonly tab: LibraryTab;
  readonly id: string | null;
  readonly search: FoodsSearch;
}

function LibraryPage({ tab, id, search }: LibraryPageProps) {
  const navigate = useNavigate();
  const settings = useSettings();
  const today = useCurrentDay();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const editing = id !== null;
  // The box text and the URL's `q`. `written` is the `q` last written from the box; a `q` that arrives from elsewhere
  // (Back, Forward, a link) is not one of ours: it replaces the typed text and is never written back (B5a's rule).
  const urlQuery = search.q ?? '';
  const [draft, setDraft] = useState({ text: urlQuery, written: urlQuery, seen: urlQuery });
  let current = draft;
  if (draft.seen !== urlQuery) {
    current =
      urlQuery === draft.written
        ? { ...draft, seen: urlQuery }
        : { text: urlQuery, written: urlQuery, seen: urlQuery };
    setDraft(current);
  }
  const query = current.text;
  const setQuery = (text: string): void => {
    setDraft((state) => ({ ...state, text }));
  };

  // The typed query reaches the URL after a pause (replace: no history entry per keystroke).
  useEffect(() => {
    if (query === urlQuery) return undefined;
    const timer = setTimeout(() => {
      setDraft((state) => ({ ...state, written: query }));
      void navigate({
        href: libraryHref(tab, id, { ...search, q: query === '' ? undefined : query }),
        replace: true,
      });
    }, URL_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [query, urlQuery, tab, id, search, navigate]);

  const showArchived = search.archived === '1';
  const listSearch: FoodsSearch = { q: search.q, archived: search.archived };
  const go = (href: string, replace = false): void => {
    void navigate({ href, replace });
  };
  const closeEditor = (to?: string): void => {
    go(to ?? libraryHref(tab, null, listSearch));
  };

  const listHref = libraryHref(tab, null, listSearch);
  const editorHeader: EditorHeaderConfig = {
    headingLevel: isDesktop ? 2 : 1,
    backHref: listHref,
    backLabel: LIBRARY_COPY.backLabel[tab],
    backAriaLabel: LIBRARY_COPY.backAria[tab],
  };

  const editor =
    id === null ? null : tab === 'foods' ? (
      <FoodEditor key={id} id={id} search={search} header={editorHeader} onClose={closeEditor} />
    ) : tab === 'recipes' ? (
      <RecipeEditor key={id} id={id} header={editorHeader} onClose={closeEditor} />
    ) : (
      <MealEditor key={id} id={id} header={editorHeader} onClose={closeEditor} />
    );

  const hideList = editing && !isDesktop;
  return (
    <div className="flex min-h-full flex-col" data-testid="library-page">
      {hideList ? null : (
        <PageHeader
          title={LIBRARY_COPY.title}
          backLink={{
            to: '/more',
            label: LIBRARY_COPY.backMoreLabel,
            ariaLabel: LIBRARY_COPY.backMoreAria,
            showLabel: true,
            hideOnDesktop: true,
          }}
          className="px-4 pt-[calc(var(--space-4)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5"
        />
      )}
      <div
        className={`grid min-w-0 gap-6 px-0 lg:grid-cols-[380px_minmax(0,1fr)] lg:px-6 ${hideList ? '' : 'pb-6'}`}
      >
        {hideList ? null : (
          <div
            data-library-list-pane=""
            className="flex min-w-0 flex-col gap-3 px-4 lg:border-r lg:border-line-subtle lg:px-0 lg:pr-6"
          >
            <Tabs
              className="outline-none"
              selectedKey={tab}
              onSelectionChange={(key) => {
                go(libraryHref(String(key) as LibraryTab, null, listSearch));
              }}
            >
              <TabList aria-label={LIBRARY_COPY.tabsLabel}>
                {LIBRARY_TABS.map((value) => (
                  <Tab key={value} id={value}>
                    {TAB_LABEL[value]}
                  </Tab>
                ))}
              </TabList>
              <TabPanel id={tab} className="pt-3">
                <LibraryList
                  tab={tab}
                  query={query}
                  onQueryChange={setQuery}
                  showArchived={showArchived}
                  onShowArchivedChange={(show) => {
                    go(libraryHref(tab, id, { ...search, archived: show ? '1' : undefined }), true);
                  }}
                  sections={settings.diary.sections}
                  timeline={settings.diary.mode === 'timeline'}
                  today={today}
                  energyUnit={settings.units.energy}
                  numbersLight={settings.wellbeing.numbersLight}
                  selectedId={id}
                  isEditing={editing && isDesktop}
                  onOpen={(itemId) => {
                    go(libraryHref(tab, itemId, listSearch));
                  }}
                  onNew={() => {
                    go(libraryHref(tab, 'new', listSearch));
                  }}
                />
              </TabPanel>
            </Tabs>
          </div>
        )}
        {editing ? (
          <div className="min-w-0">{editor}</div>
        ) : isDesktop ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {LIBRARY_COPY.pickPrompt}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function LibraryRoute({ tab }: { readonly tab: LibraryTab }) {
  const params: { readonly id?: string } = useParams({ strict: false });
  // Parsed here: the merged search can still carry raw URL values for keys a route's parser leaves out.
  const raw: unknown = useSearch({ strict: false });
  const search = useMemo(
    () =>
      parseFoodsSearch(
        typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {},
      ),
    [raw],
  );
  const id = isLibraryId(params.id) ? params.id : null;
  return (
    <LibraryBoundary>
      <LibraryPage tab={tab} id={id} search={search} />
    </LibraryBoundary>
  );
}

export function FoodsRoute() {
  return <LibraryRoute tab="foods" />;
}

export function RecipesRoute() {
  return <LibraryRoute tab="recipes" />;
}

export function MealsRoute() {
  return <LibraryRoute tab="meals" />;
}
