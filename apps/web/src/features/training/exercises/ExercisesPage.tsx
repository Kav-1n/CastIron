/**
 * Exercise Library screen (`/train/exercises`, PRD TR-1, TR-2, PG-8; `screens/train.md` Route 6).
 *
 * - URL search params validated without Zod in `routes.tsx` (`q`, `muscle`, `equipment`, `custom`, `fits`, `selected`).
 * - Instant main-thread MiniSearch over name & aliases with prefix + 1-edit fuzzy matching.
 * - Filters: muscle, equipment, custom only, and `"Fits <gym>"` (starts OFF in the library).
 * - Shows D1's catalog loading notice while initial catalog load runs; custom exercises stay usable.
 * - Desktop (`≥ 1024 px`): SplitPane with list on left and selected Exercise Detail on right.
 */
import { useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ChevronLeft, Plus } from 'lucide-react';
import { EQUIPMENT, MUSCLES, type Equipment, type Muscle } from '@castiron/core/schema';
import { fitsGym, missingFor } from '@castiron/core/training';
import { useCatalogStatus } from '@/db';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { ToggleButton } from '@/ui/ToggleButton';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { Select, type SelectOption } from '@/ui/Select';
import { SplitPane } from '@/ui/SplitPane';
import { SearchInput } from '@/ui/TextField';
import { EQUIPMENT_LABELS, formatNeedsLine, GYM_COPY, MUSCLE_LABELS, TRAINING_COPY } from '../copy';
import { useAllExercises } from '../data';
import { useGyms } from '../gyms';
import { getExerciseSearchIndex } from '../search';
import { ExerciseDetailView } from './ExerciseDetailView';

const PAGE_SIZE = 60;

const MUSCLE_OPTIONS: readonly SelectOption[] = [
  { id: 'all', label: 'All muscles' },
  ...MUSCLES.map((m) => ({ id: m, label: MUSCLE_LABELS[m] })),
];

const EQUIPMENT_OPTIONS: readonly SelectOption[] = [
  { id: 'all', label: 'All equipment' },
  ...EQUIPMENT.map((e) => ({ id: e, label: EQUIPMENT_LABELS[e] })),
];

export interface ExercisesSearchParams {
  readonly q?: string | undefined;
  readonly muscle?: Muscle | undefined;
  readonly equipment?: Equipment | undefined;
  readonly custom?: boolean | undefined;
  readonly fits?: boolean | undefined;
  readonly selected?: string | undefined;
}

function readExercisesSearch(raw: unknown): ExercisesSearchParams {
  if (typeof raw !== 'object' || raw === null) return {};
  const obj = raw as Record<string, unknown>;
  return {
    q: typeof obj.q === 'string' ? obj.q : undefined,
    muscle: typeof obj.muscle === 'string' ? (obj.muscle as Muscle) : undefined,
    equipment: typeof obj.equipment === 'string' ? (obj.equipment as Equipment) : undefined,
    custom: obj.custom === true ? true : undefined,
    fits: obj.fits === true ? true : undefined,
    selected: typeof obj.selected === 'string' ? obj.selected : undefined,
  };
}

export function ExercisesPage() {
  const navigate = useNavigate();
  const rawSearch: unknown = useSearch({ strict: false });
  const search = readExercisesSearch(rawSearch);
  const catalogStatus = useCatalogStatus();
  const { exercises, byId, loading } = useAllExercises();
  const { active: activeGym } = useGyms();
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const query = search.q ?? '';
  const muscle = search.muscle ?? null;
  const equipment = search.equipment ?? null;
  const customOnly = search.custom === true;
  const fitsOnly = search.fits === true;
  const selectedId = search.selected ?? null;

  const updateSearch = (patch: Partial<ExercisesSearchParams>) => {
    setVisibleLimit(PAGE_SIZE);
    const merged: Record<string, unknown> = {
      ...search,
      ...patch,
    };
    const cleaned = Object.fromEntries(
      Object.entries(merged).filter(
        ([, val]) => val !== undefined && val !== null && val !== '' && val !== false,
      ),
    );
    void navigate({
      to: '/train/exercises',
      search: cleaned,
      replace: true,
    });
  };

  const results = getExerciseSearchIndex(exercises).search(query, {
    muscle,
    equipment,
    customOnly,
    fitsGym: fitsOnly ? activeGym : null,
  });

  const selectedExercise = selectedId ? (byId.get(selectedId) ?? null) : (results[0] ?? null);
  const visible = results.slice(0, visibleLimit);
  const hasFilters = Boolean(query || muscle || equipment || customOnly || fitsOnly);

  const listPane = (
    <div className="flex flex-col gap-3">
      {catalogStatus.status === 'loading' ? (
        <Banner variant="info">{TRAINING_COPY.catalogLoadingNotice}</Banner>
      ) : null}

      <SearchInput
        label="Search exercises"
        placeholder="Search by name or alias"
        value={query}
        onChange={(value) => {
          updateSearch({ q: value });
        }}
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select
          label="Muscle"
          options={MUSCLE_OPTIONS}
          selectedKey={muscle ?? 'all'}
          onSelectionChange={(key) => {
            updateSearch({ muscle: key === 'all' ? undefined : (key as Muscle) });
          }}
        />
        <Select
          label="Equipment"
          options={EQUIPMENT_OPTIONS}
          selectedKey={equipment ?? 'all'}
          onSelectionChange={(key) => {
            updateSearch({ equipment: key === 'all' ? undefined : (key as Equipment) });
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ToggleButton
          isSelected={fitsOnly}
          onChange={(selected) => {
            updateSearch({ fits: selected });
          }}
        >
          {GYM_COPY.fitsGym(activeGym.name)}
        </ToggleButton>

        <ToggleButton
          isSelected={customOnly}
          onChange={(selected) => {
            updateSearch({ custom: selected });
          }}
        >
          Custom only
        </ToggleButton>

        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              updateSearch({
                q: undefined,
                muscle: undefined,
                equipment: undefined,
                custom: undefined,
                fits: undefined,
              });
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
        Showing {visible.length} of {results.length}{' '}
        {results.length === 1 ? 'exercise' : 'exercises'}
      </p>

      {loading ? (
        <div className="flex flex-col gap-2">
          <LoadingSkeleton className="h-16 w-full" label="Loading exercises" />
          <LoadingSkeleton className="h-16 w-full" label="Loading exercises" />
          <LoadingSkeleton className="h-16 w-full" label="Loading exercises" />
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          title="No exercises match these filters"
          description="Try clearing a filter or create a custom exercise of your own."
          action={
            <div className="flex flex-wrap gap-2">
              {hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onPress={() => {
                    updateSearch({
                      q: undefined,
                      muscle: undefined,
                      equipment: undefined,
                      custom: undefined,
                      fits: undefined,
                    });
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                leadingIcon={<Plus className="h-4 w-4" />}
                onPress={() => {
                  void navigate({ href: '/train/exercises/new' });
                }}
              >
                Create custom exercise
              </Button>
            </div>
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          <ul
            aria-label="Exercise results"
            className="m-0 flex list-none flex-col divide-y divide-line-subtle overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-0"
          >
            {visible.map((ex) => {
              const fits = fitsGym(ex, activeGym);
              const needs = fits ? '' : formatNeedsLine(missingFor(ex, activeGym));
              const isSelected = selectedExercise?.id === ex.id;
              return (
                <li key={ex.id}>
                  <Link
                    to="/train/exercises/$id"
                    params={{ id: ex.id }}
                    onClick={(event) => {
                      // On desktop split pane, update the right-pane selection cleanly; on mobile navigate.
                      if (
                        typeof window !== 'undefined' &&
                        typeof window.matchMedia === 'function' &&
                        window.matchMedia('(min-width: 1024px)').matches &&
                        !event.metaKey &&
                        !event.ctrlKey &&
                        !event.shiftKey &&
                        event.button === 0
                      ) {
                        event.preventDefault();
                        updateSearch({ selected: ex.id });
                      }
                    }}
                    className={`flex min-h-[56px] flex-col justify-center gap-0.5 px-4 py-2.5 no-underline transition-colors ${isSelected ? 'lg:bg-surface-selected' : 'hover:bg-surface-interactive'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[length:var(--text-base)] font-medium text-fg">
                        {ex.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {ex.isCustom ? (
                          <span className="rounded-[var(--radius-full)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-semibold text-accent-text">
                            Custom
                          </span>
                        ) : null}
                        <span className="rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
                          {EQUIPMENT_LABELS[ex.equipment]}
                        </span>
                      </div>
                    </div>
                    <span className="text-[length:var(--text-sm)] text-fg-muted">
                      {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ')}
                    </span>
                    {needs ? (
                      <span className="text-[length:var(--text-xs)] text-warning-text">
                        {needs}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>

          {results.length > visibleLimit ? (
            <Button
              variant="secondary"
              onPress={() => {
                setVisibleLimit((prev) => prev + PAGE_SIZE);
              }}
            >
              Show more ({results.length - visibleLimit} remaining)
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );

  const detailPane = selectedExercise ? (
    <ExerciseDetailView exercise={selectedExercise} />
  ) : (
    <EmptyState
      title="Select an exercise"
      description="Choose an exercise from the list to view muscles, instructions, history and preferences."
    />
  );

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            to="/train"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-accent-text no-underline hover:bg-surface-interactive"
            aria-label="Back to Train"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <h1 className="m-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            Exercises
          </h1>
        </div>
        <Button
          variant="primary"
          size="sm"
          leadingIcon={<Plus className="h-4 w-4" />}
          onPress={() => {
            void navigate({ href: '/train/exercises/new' });
          }}
        >
          Custom exercise
        </Button>
      </header>

      <div className="p-4 lg:p-6">
        <SplitPane
          variant="main-inspector"
          primary={listPane}
          secondary={<div className="hidden lg:block">{detailPane}</div>}
        />
      </div>
    </div>
  );
}
