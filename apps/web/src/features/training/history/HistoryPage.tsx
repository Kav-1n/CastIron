/**
 * Workout History screen (`/train/history`, PRD TR-8; B6a deliverable 1, `screens/train.md` Route 3).
 *
 * - Search by workout or exercise name (URL param `q` validated without Zod in `routes.tsx`).
 * - Program and Month filters (URL params `program`, `month`; Q3-3-14).
 * - Grouped under month headers (`December 2026`).
 * - Rows show duration, working sets, volume and PRs (`workoutSummaries` derived cache, so the page never keeps a
 *   live read of every set: K68), a read-only badge (`v > known`), and a top 3 exercises snippet.
 * - Delete completed workout with Undo (`deleteWorkoutAndSets`).
 * - Desktop (`≥ 1024 px`): SplitPane with searchable workout list on left and live workout preview on right; the
 *   preview reads only the selected workout's sets.
 */
import { useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { TableRecord } from '@castiron/core/schema';
import { isReadOnlyRecord, listByIndex, useSettings } from '@/db';
import { dateFromDay, formatDayHeading } from '@/lib/dates';
import { formatDuration, formatMeasureMass } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog } from '@/ui/Dialog';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { PageHeader, useNavEntryState } from '@/ui/PageHeader';
import { Select, type SelectOption } from '@/ui/Select';
import { SplitPane } from '@/ui/SplitPane';
import { SearchInput } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { deleteWorkoutAndSets, startEmptyWorkout } from '../actions';
import { CAPS_LABEL, CARD, INTERACTIVE, ROW_LIST } from '../components/look';
import { ExerciseGlyphBadge } from '../components/MovementGlyph';
import { useActiveWorkout, useAllExercises, useCompletedWorkouts } from '../data';
import { PROGRAM_COPY } from '../progression/copy';
import { useReadinessStart } from '../progression/useReadinessStart';
import { usePrograms } from '../routines/data';
import { HISTORY_NO_PROGRAM, parseHistorySearch, type HistorySearch } from '../routes';
import { HISTORY_COPY } from './copy';
import { repeatWorkout } from './repeat';
import { WorkoutRowStats } from './WorkoutRowStats';
import { refreshWorkoutSummaries, useWorkoutSummaries } from './workoutSummaries';

const PAGE_SIZE = 40;
const ALL = 'all';

function isRowLimit(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= PAGE_SIZE && value <= 100_000
  );
}

function monthHeadingFor(day: string): string {
  const date = dateFromDay(day);
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date);
}

export function HistoryPage() {
  const navigate = useNavigate();
  const rawSearch: unknown = useSearch({ strict: false });
  const search: HistorySearch = parseHistorySearch(
    typeof rawSearch === 'object' && rawSearch !== null
      ? (rawSearch as Record<string, unknown>)
      : {},
  );
  const activeWorkout = useActiveWorkout();
  const completed = useCompletedWorkouts();
  const programs = usePrograms();
  const { byId: exercisesById } = useAllExercises();
  const massUnit = useSettings().units.mass;

  const previewGuardId = useId();
  // Kept per history entry, so Back from a workout past the first 40 rows finds its row loaded (NAV-B P3 b).
  const [visibleLimit, setVisibleLimit] = useNavEntryState('history.rows', PAGE_SIZE, isRowLimit);
  // Rows pass the current History address (filters, search, selection) as `from`, so the workout page's back link and
  // its after-delete navigation return to this list as it was, also after a reload (NAV-B P3 c).
  const historyHref = useLocation({ select: (location) => location.href });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [startingEmpty, setStartingEmpty] = useState(false);
  const repeatingRef = useRef(false);
  const searchFieldRef = useRef<HTMLDivElement>(null);
  const [repeating, setRepeating] = useState(false);
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: startingEmpty || repeating,
  });

  const query = search.q ?? '';
  const selectedId = search.selected ?? null;
  const programFilter = search.program ?? null;
  const monthFilter = search.month ?? null;
  const hasFilters = Boolean(query || programFilter || monthFilter);

  const updateSearch = (patch: Partial<HistorySearch>) => {
    const merged: Record<string, unknown> = { ...search, ...patch };
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([, val]) => Boolean(val)));
    // The search, the filters and the selected row are this page's own state: changing them keeps the scroll
    // position (the router would scroll to the top, so selecting row 45 on the desktop lost the user's place).
    void navigate({ to: '/train/history', search: cleaned, replace: true, resetScroll: false });
  };

  const clearFilters = () => {
    setVisibleLimit(PAGE_SIZE);
    updateSearch({ q: undefined, program: undefined, month: undefined });
    // Both Clear filters buttons go away with the filters, so focus moves to the search field, where a new
    // search starts (Q3F-3d m-2), instead of falling back to the page.
    searchFieldRef.current?.querySelector('input')?.focus();
  };

  // Only programs and months that hold at least one completed workout are offered.
  const programOptions = useMemo((): readonly SelectOption[] => {
    const list = completed ?? [];
    const used = new Set(list.map((w) => w.programId));
    const named = (programs ?? [])
      .filter((p) => used.has(p.id))
      .map((p) => ({ id: p.id, label: p.name || HISTORY_COPY.untitledProgram }))
      .sort((a, b) => a.label.localeCompare(b.label));
    if (named.length === 0) return [];
    return [
      { id: ALL, label: HISTORY_COPY.allPrograms },
      ...named,
      ...(used.has(null) ? [{ id: HISTORY_NO_PROGRAM, label: HISTORY_COPY.noProgram }] : []),
    ];
  }, [completed, programs]);

  const monthOptions = useMemo((): readonly SelectOption[] => {
    const months = new Map<string, string>();
    for (const w of completed ?? []) {
      const key = w.day.slice(0, 7);
      if (!months.has(key)) months.set(key, monthHeadingFor(w.day));
    }
    if (months.size < 2) return [];
    return [
      { id: ALL, label: HISTORY_COPY.allMonths },
      ...[...months].sort(([a], [b]) => b.localeCompare(a)).map(([id, label]) => ({ id, label })),
    ];
  }, [completed]);

  // A program or month from the URL that the lists don't offer (a shared link, a deleted program, a month with no
  // workouts) still shows a real label instead of the select's placeholder.
  const programSelectOptions = useMemo((): readonly SelectOption[] => {
    if (programFilter === null || programOptions.some((o) => o.id === programFilter)) {
      return programOptions;
    }
    const program = (programs ?? []).find((p) => p.id === programFilter);
    const label =
      programFilter === HISTORY_NO_PROGRAM
        ? HISTORY_COPY.noProgram
        : program
          ? program.name || HISTORY_COPY.untitledProgram
          : HISTORY_COPY.unknownProgram;
    const base =
      programOptions.length > 0 ? programOptions : [{ id: ALL, label: HISTORY_COPY.allPrograms }];
    return [...base, { id: programFilter, label }];
  }, [programFilter, programOptions, programs]);

  const monthSelectOptions = useMemo((): readonly SelectOption[] => {
    if (monthFilter === null || monthOptions.some((o) => o.id === monthFilter)) return monthOptions;
    const base =
      monthOptions.length > 0 ? monthOptions : [{ id: ALL, label: HISTORY_COPY.allMonths }];
    const unknown = { id: monthFilter, label: monthHeadingFor(`${monthFilter}-01`) };
    // Months run newest first; the URL's month goes where it belongs.
    const rest = base.slice(1);
    const at = rest.findIndex((o) => o.id < monthFilter);
    const months =
      at === -1 ? [...rest, unknown] : [...rest.slice(0, at), unknown, ...rest.slice(at)];
    return [base[0] ?? { id: ALL, label: HISTORY_COPY.allMonths }, ...months];
  }, [monthFilter, monthOptions]);

  const filtered = useMemo(() => {
    const list = completed ?? [];
    const needle = query.trim().toLowerCase();
    return list.filter((w) => {
      if (monthFilter !== null && !w.day.startsWith(monthFilter)) return false;
      if (programFilter !== null) {
        const programId = programFilter === HISTORY_NO_PROGRAM ? null : programFilter;
        if (w.programId !== programId) return false;
      }
      if (!needle) return true;
      if (w.name.toLowerCase().includes(needle)) return true;
      for (const slot of w.exercises) {
        const exName = exercisesById.get(slot.exerciseId)?.name ?? slot.exerciseId;
        if (exName.toLowerCase().includes(needle)) return true;
      }
      return false;
    });
  }, [completed, exercisesById, monthFilter, programFilter, query]);

  const visible = filtered.slice(0, visibleLimit);
  const { value: summaries } = useWorkoutSummaries(visible.map((w) => w.id));

  // Group visible workouts by month.
  const groups = useMemo(() => {
    const result: { readonly month: string; readonly workouts: TableRecord<'workouts'>[] }[] = [];
    for (const w of visible) {
      const month = monthHeadingFor(w.day);
      const last = result.at(-1);
      if (last && last.month === month) last.workouts.push(w);
      else result.push({ month, workouts: [w] });
    }
    return result;
  }, [visible]);

  const selectedWorkout = filtered.find((w) => w.id === selectedId) ?? filtered[0] ?? null;
  const selectedWorkoutId = selectedWorkout?.id ?? null;
  // The preview reads only the selected workout's sets (an index range, so other writes don't re-run it).
  const selectedSets = useLiveQuery(
    async () =>
      selectedWorkoutId === null
        ? []
        : (await listByIndex('sets', 'workoutId', { equals: selectedWorkoutId })).filter(
            (s) => !s.deleted && s.completedAt !== null,
          ),
    [selectedWorkoutId],
  );

  const confirmDeleteWorkout = (completed ?? []).find((w) => w.id === confirmDeleteId) ?? null;

  const handleDeleteConfirmed = async () => {
    if (!confirmDeleteWorkout) return;
    const deletedName = confirmDeleteWorkout.name || 'Workout';
    const idToDelete = confirmDeleteWorkout.id;
    setConfirmDeleteId(null);
    const { undo } = await deleteWorkoutAndSets(idToDelete);
    // The PR counts of the other rows depend on this workout's sets, and the summaries don't revalidate on
    // writes (K68), so recompute them now, and again after Undo (Q3F-3d m-4).
    void refreshWorkoutSummaries();
    pushToast({
      variant: 'undo',
      message: `Deleted ${deletedName}`,
      action: {
        label: 'Undo',
        onAction: async () => {
          await undo();
          await refreshWorkoutSummaries();
        },
      },
    });
  };

  const loading = completed === undefined;
  const showMatchRow = hasFilters && !loading && filtered.length > 0;
  const matchStatus = hasFilters && !loading ? HISTORY_COPY.matchCount(filtered.length) : '';

  const listPane = (
    <div className="flex flex-col gap-4">
      <div ref={searchFieldRef}>
        <SearchInput
          label="Search workouts"
          placeholder="Search by workout or exercise name"
          value={query}
          onChange={(val) => {
            setVisibleLimit(PAGE_SIZE);
            updateSearch({ q: val });
          }}
        />
      </div>

      {programSelectOptions.length > 0 || monthSelectOptions.length > 0 ? (
        // Two columns while both selects fit (rem-based, so 200 % text drops to one column at 320 px), as in the
        // exercise library.
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,100%),1fr))] gap-2">
          {programSelectOptions.length > 0 ? (
            <Select
              label={HISTORY_COPY.programFilter}
              options={programSelectOptions}
              selectedKey={programFilter ?? ALL}
              onSelectionChange={(key) => {
                setVisibleLimit(PAGE_SIZE);
                updateSearch({ program: key === ALL ? undefined : key });
              }}
            />
          ) : null}
          {monthSelectOptions.length > 0 ? (
            <Select
              label={HISTORY_COPY.monthFilter}
              options={monthSelectOptions}
              selectedKey={monthFilter ?? ALL}
              onSelectionChange={(key) => {
                setVisibleLimit(PAGE_SIZE);
                updateSearch({ month: key === ALL ? undefined : key });
              }}
            />
          ) : null}
        </div>
      ) : null}

      {showMatchRow ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Screen readers get this count from the page's live region below the header. */}
          <p
            aria-hidden="true"
            className="m-0 text-[length:var(--text-xs)] font-medium text-fg-muted tabular-nums"
          >
            {matchStatus}
          </p>
          <Button variant="ghost" size="sm" onPress={clearFilters}>
            {HISTORY_COPY.clearFilters}
          </Button>
        </div>
      ) : null}

      {loading ? (
        <div className="flex flex-col gap-3">
          <LoadingSkeleton className="h-6 w-36" label="Loading history" />
          <LoadingSkeleton className="h-24 w-full" label="Loading workouts" />
          <LoadingSkeleton className="h-24 w-full" label="Loading workouts" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={hasFilters ? HISTORY_COPY.noMatches : 'Your completed workouts will appear here.'}
          description={
            hasFilters
              ? HISTORY_COPY.noMatchesHint
              : 'Finish your first session to build your training history.'
          }
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onPress={clearFilters}>
                {HISTORY_COPY.clearFilters}
              </Button>
            ) : (
              <Button
                variant="primary"
                isDisabled={startingEmpty}
                onPress={(e) => {
                  if (activeWorkout) {
                    void navigate({ to: '/train/workout/$id', params: { id: activeWorkout.id } });
                    return;
                  }
                  startWithReadiness({
                    workoutLabel: 'Empty workout',
                    opener: e.target instanceof HTMLElement ? e.target : null,
                    onStart: async (readiness) => {
                      if (startingEmpty) return;
                      setStartingEmpty(true);
                      try {
                        const created = await startEmptyWorkout({ readiness });
                        void navigate({ to: '/train/workout/$id', params: { id: created.id } });
                      } catch (err) {
                        pushToast({
                          variant: 'error',
                          message:
                            err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
                        });
                      } finally {
                        setStartingEmpty(false);
                      }
                    },
                  });
                }}
              >
                {activeWorkout ? 'Resume workout' : 'Start workout'}
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.month} className="flex flex-col gap-2">
              <h2 className={`px-1 ${CAPS_LABEL}`}>{group.month}</h2>
              {/* One ledger card per month: hairline-divided rows instead of a stack of cards. */}
              <ul className={`${CARD} ${ROW_LIST} overflow-clip`}>
                {group.workouts.map((w) => {
                  const durationSec =
                    w.endedAt !== null ? Math.max(0, (w.endedAt - w.startedAt) / 1000) : 0;
                  const readOnly = isReadOnlyRecord('workouts', w);
                  const topExercises = w.exercises
                    .slice(0, 3)
                    .map((slot) => exercisesById.get(slot.exerciseId)?.name ?? slot.exerciseId);
                  const isSelected = selectedWorkout?.id === w.id;

                  return (
                    <li key={w.id}>
                      <Link
                        to="/train/workout/$id"
                        params={{ id: w.id }}
                        search={{ from: historyHref }}
                        onClick={(event) => {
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
                            updateSearch({ selected: w.id });
                          }
                        }}
                        data-ui="card"
                        {...(isSelected ? { 'data-selected': 'true' } : {})}
                        // Selected (desktop inspector): the selected surface plus a 3 px accent bar on
                        // the left edge; forced colours draw the bar as a Highlight outline instead.
                        className={`flex min-h-[52px] flex-col gap-0.5 px-3 py-2.5 no-underline focus-visible:-outline-offset-3 ${INTERACTIVE} ${isSelected ? 'lg:bg-surface-selected lg:shadow-[inset_3px_0_0_var(--accent)] lg:forced-colors:outline-2 lg:forced-colors:-outline-offset-2 lg:forced-colors:outline-[Highlight]' : ''}`}
                      >
                        {/* Wraps like the hub's recent rows: with 200% text the pill and date move
                            under the name and the date may wrap, so the ul's overflow-clip never
                            cuts it. */}
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span className="min-w-0 flex-[1_1_5rem] truncate text-[length:var(--text-base)] font-bold text-fg">
                            {w.name || 'Workout'}
                          </span>
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            {readOnly ? (
                              <span className="inline-flex items-center gap-1 rounded-[var(--radius-full)] bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Read-only
                              </span>
                            ) : null}
                            <span className={`min-w-0 ${CAPS_LABEL}`}>
                              {formatDayHeading(w.day)}
                            </span>
                          </div>
                        </div>
                        <WorkoutRowStats
                          durationSec={durationSec}
                          summary={summaries?.[w.id]}
                          massUnit={massUnit}
                        />
                        {topExercises.length > 0 ? (
                          <span className="truncate text-[length:var(--text-xs)] text-fg-tertiary">
                            {topExercises.join(' · ')}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {filtered.length > visibleLimit ? (
            <Button
              variant="secondary"
              onPress={() => {
                setVisibleLimit((prev) => prev + PAGE_SIZE);
              }}
            >
              Show more ({filtered.length - visibleLimit} remaining)
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );

  const selectedReadOnly =
    selectedWorkout !== null && isReadOnlyRecord('workouts', selectedWorkout);
  const isRepeatBlocked = repeating || activeWorkout === undefined || activeWorkout !== null;

  const handleRepeatSelected = (opener: HTMLElement | null) => {
    if (!selectedWorkout || selectedReadOnly || isRepeatBlocked) return;
    const source = selectedWorkout;
    startWithReadiness({
      workoutLabel: source.name || HISTORY_COPY.fallbackWorkoutName,
      opener,
      onStart: async (readiness) => {
        if (repeatingRef.current) return;
        repeatingRef.current = true;
        setRepeating(true);
        try {
          const res = await repeatWorkout(source, { readiness });
          if (res.ok) {
            void navigate({ to: '/train/workout/$id', params: { id: res.workout.id } });
          }
        } finally {
          repeatingRef.current = false;
          setRepeating(false);
        }
      },
    });
  };

  const previewPane = selectedWorkout ? (
    <Card
      title={selectedWorkout.name || HISTORY_COPY.fallbackWorkoutName}
      headerAction={
        <>
          <Link
            to="/train/workout/$id"
            params={{ id: selectedWorkout.id }}
            search={{ from: historyHref }}
            data-ui="control"
            className="inline-flex min-h-[44px] items-center rounded-[8px] bg-accent px-3 text-[length:var(--text-sm)] font-semibold text-fg-on-accent no-underline hover:bg-accent-hover"
          >
            Edit workout
          </Link>
          {!selectedReadOnly ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<RotateCcw className="h-4 w-4" />}
                isDisabled={isRepeatBlocked}
                {...(activeWorkout ? { 'aria-describedby': previewGuardId } : {})}
                onPress={(e) => {
                  handleRepeatSelected(e.target instanceof HTMLElement ? e.target : null);
                }}
              >
                {HISTORY_COPY.repeatWorkout}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${selectedWorkout.name || HISTORY_COPY.fallbackWorkoutName}`}
                leadingIcon={<Trash2 className="h-4 w-4 text-danger-text" />}
                onPress={() => {
                  setConfirmDeleteId(selectedWorkout.id);
                }}
              >
                Delete
              </Button>
            </>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted tabular-nums">
            {formatDayHeading(selectedWorkout.day)} ·{' '}
            {formatDuration(
              selectedWorkout.endedAt !== null
                ? Math.max(0, (selectedWorkout.endedAt - selectedWorkout.startedAt) / 1000)
                : 0,
              'summary',
            )}
          </p>
          {!selectedReadOnly && activeWorkout ? (
            <p
              id={previewGuardId}
              className="m-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[length:var(--text-xs)] text-fg-muted"
            >
              <span>{HISTORY_COPY.repeatActiveGuard}</span>
              <Link
                to="/train/workout/$id"
                params={{ id: activeWorkout.id }}
                className="inline-flex min-h-[44px] items-center font-semibold text-accent-text underline"
              >
                {HISTORY_COPY.resumeWorkout}
              </Link>
            </p>
          ) : null}
        </div>
        {selectedWorkout.notes ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg">{selectedWorkout.notes}</p>
        ) : null}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {selectedWorkout.exercises.map((slot) => {
            const exRecord = exercisesById.get(slot.exerciseId);
            const exName = exRecord?.name ?? slot.exerciseId;
            const slotSets = (selectedSets ?? [])
              .filter((s) => s.exerciseKey === slot.key)
              .sort((a, b) => a.order - b.order);
            return (
              <li
                key={slot.key}
                className="flex flex-col rounded-[var(--radius-sm)] border border-line-subtle"
              >
                <span className="flex min-w-0 items-center gap-2 rounded-t-[calc(var(--radius-sm)-1px)] border-b border-line-subtle bg-surface-sunken px-3 py-2 text-[length:var(--text-sm)] font-bold text-fg">
                  {exRecord ? <ExerciseGlyphBadge exercise={exRecord} size={32} /> : null}
                  <span className="min-w-0 wrap-anywhere">{exName}</span>
                </span>
                {selectedSets === undefined ? null : slotSets.length === 0 ? (
                  <span className="px-3 py-2 text-[length:var(--text-xs)] text-fg-muted">
                    No completed sets
                  </span>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-0.5 px-3 py-2 text-[length:var(--text-sm)] text-fg tabular-nums">
                    {slotSets.map((s, idx) => (
                      <li key={s.id}>
                        <span className="inline-block min-w-[1.75rem] font-semibold text-fg-tertiary">
                          {s.kind === 'warmup' ? 'W' : String(idx + 1)}:
                        </span>{' '}
                        {s.weight ? formatMeasureMass(s.weight) : ''}
                        {s.weight && s.reps !== null ? ' × ' : ''}
                        {s.reps !== null ? `${String(s.reps)} reps` : ''}
                        {s.durationSec !== null ? formatDuration(s.durationSec, 'countdown') : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  ) : null;

  return (
    <div className="flex flex-col">
      <PageHeader
        sticky
        title="History"
        backLink={{ to: '/train', label: 'Train', ariaLabel: 'Back to Train', showLabel: true }}
      />
      {/* The match count's live region (Q3F-3d m-2). It lives outside the list, which remounts when the preview
          pane comes and goes, so it is always the same element and screen readers hear every new count ("0
          workouts" when nothing matches); without filters it is empty. */}
      <p role="status" className="sr-only">
        {matchStatus}
      </p>

      <div className="p-4 lg:p-6">
        {/* The split stays while there is any workout, even when a search matches none, so the list (and the search
            field being typed in) never remounts as the preview comes and goes. */}
        {(completed?.length ?? 0) > 0 ? (
          <SplitPane
            variant="main-inspector"
            primary={listPane}
            secondary={previewPane ? <div className="hidden lg:block">{previewPane}</div> : null}
          />
        ) : (
          listPane
        )}
      </div>

      <AlertDialog
        isOpen={confirmDeleteWorkout !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteId(null);
        }}
        title="Delete workout?"
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setConfirmDeleteId(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                void handleDeleteConfirmed();
              }}
            >
              Delete workout
            </Button>
          </>
        }
      >
        <p className="m-0">
          Delete &ldquo;{confirmDeleteWorkout?.name || 'Workout'}&rdquo; and all of its logged sets?
          You can undo this immediately afterwards.
        </p>
      </AlertDialog>

      {readinessPrompt}
    </div>
  );
}
