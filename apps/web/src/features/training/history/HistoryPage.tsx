/**
 * Workout History screen (`/train/history`, PRD TR-8; B6a deliverable 1, `screens/train.md` Route 3).
 *
 * - Search by workout or exercise name (URL param `q` validated without Zod in `routes.tsx`).
 * - Grouped under month headers (`December 2026`).
 * - Shows duration, working sets, read-only badge (`v > known`), and top 3 exercises snippet.
 * - Delete completed workout with Undo (`deleteWorkoutAndSets`).
 * - Desktop (`≥ 1024 px`): SplitPane with searchable workout list on left and live workout preview on right.
 */
import { useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ChevronLeft, Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { TableRecord } from '@castiron/core/schema';
import { isReadOnlyRecord, listAll } from '@/db';
import { dateFromDay, formatDayHeading } from '@/lib/dates';
import { formatDuration, formatMeasureMass, formatNumber } from '@/lib/format';
import { Button } from '@/ui/Button';
import { AlertDialog } from '@/ui/Dialog';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { SplitPane } from '@/ui/SplitPane';
import { SearchInput } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { deleteWorkoutAndSets, startEmptyWorkout } from '../actions';
import { CAPS_LABEL, CARD, INTERACTIVE, PAGE_TITLE, ROW_LIST } from '../components/look';
import { useActiveWorkout, useAllExercises, useCompletedWorkouts } from '../data';
import { PROGRAM_COPY } from '../progression/copy';
import { useReadinessStart } from '../progression/useReadinessStart';
import { parseHistorySearch, type HistorySearch } from '../routes';
import { HISTORY_COPY } from './copy';
import { repeatWorkout } from './repeat';

const PAGE_SIZE = 40;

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
  const allSets = useLiveQuery(() => listAll('sets'), []);
  const { byId: exercisesById } = useAllExercises();

  const previewTitleId = useId();
  const previewGuardId = useId();
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [startingEmpty, setStartingEmpty] = useState(false);
  const repeatingRef = useRef(false);
  const [repeating, setRepeating] = useState(false);
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: startingEmpty || repeating,
  });

  const query = search.q ?? '';
  const selectedId = search.selected ?? null;

  const updateSearch = (patch: Partial<HistorySearch>) => {
    const merged: Record<string, unknown> = { ...search, ...patch };
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([, val]) => Boolean(val)));
    void navigate({ to: '/train/history', search: cleaned, replace: true });
  };

  const setsByWorkout = useMemo(() => {
    const map = new Map<string, TableRecord<'sets'>[]>();
    for (const s of allSets ?? []) {
      if (s.deleted || s.completedAt === null) continue;
      const list = map.get(s.workoutId);
      if (list === undefined) map.set(s.workoutId, [s]);
      else list.push(s);
    }
    return map;
  }, [allSets]);

  const filtered = useMemo(() => {
    const list = completed ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((w) => {
      if (w.name.toLowerCase().includes(needle)) return true;
      for (const slot of w.exercises) {
        const exName = exercisesById.get(slot.exerciseId)?.name ?? slot.exerciseId;
        if (exName.toLowerCase().includes(needle)) return true;
      }
      return false;
    });
  }, [completed, exercisesById, query]);

  const visible = filtered.slice(0, visibleLimit);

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

  const confirmDeleteWorkout = (completed ?? []).find((w) => w.id === confirmDeleteId) ?? null;

  const handleDeleteConfirmed = async () => {
    if (!confirmDeleteWorkout) return;
    const deletedName = confirmDeleteWorkout.name || 'Workout';
    const idToDelete = confirmDeleteWorkout.id;
    setConfirmDeleteId(null);
    const { undo } = await deleteWorkoutAndSets(idToDelete);
    pushToast({
      variant: 'undo',
      message: `Deleted ${deletedName}`,
      action: {
        label: 'Undo',
        onAction: async () => {
          await undo();
        },
      },
    });
  };

  const loading = completed === undefined || allSets === undefined;

  const listPane = (
    <div className="flex flex-col gap-4">
      <SearchInput
        label="Search workouts"
        placeholder="Search by workout or exercise name"
        value={query}
        onChange={(val) => {
          setVisibleLimit(PAGE_SIZE);
          updateSearch({ q: val });
        }}
      />

      {loading ? (
        <div className="flex flex-col gap-3">
          <LoadingSkeleton className="h-6 w-36" label="Loading history" />
          <LoadingSkeleton className="h-24 w-full" label="Loading workouts" />
          <LoadingSkeleton className="h-24 w-full" label="Loading workouts" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={query ? 'No matching workouts' : 'Your completed workouts will appear here.'}
          description={
            query
              ? 'Try another search term.'
              : 'Finish your first session to build your training history.'
          }
          action={
            query ? (
              <Button
                variant="secondary"
                size="sm"
                onPress={() => {
                  updateSearch({ q: undefined });
                }}
              >
                Clear search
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
                  const wSets = setsByWorkout.get(w.id) ?? [];
                  const workingCount = wSets.filter((s) => s.kind !== 'warmup').length;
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
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[length:var(--text-base)] font-bold text-fg">
                            {w.name || 'Workout'}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {readOnly ? (
                              <span className="inline-flex items-center gap-1 rounded-[var(--radius-full)] bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Read-only
                              </span>
                            ) : null}
                            <span className={CAPS_LABEL}>{formatDayHeading(w.day)}</span>
                          </div>
                        </div>
                        <span className="text-[length:var(--text-sm)] text-fg-muted tabular-nums">
                          {formatDuration(durationSec, 'summary')} · {formatNumber(workingCount)}{' '}
                          {workingCount === 1 ? 'working set' : 'working sets'}
                        </span>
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

  // Mirrors `ui/Card` (`data-ui="card"`) because `Card`'s header row does not yet wrap three
  // action buttons inside the 420 px split-pane inspector; switch back to `Card` once `Card`
  // supports a wrapping header (tracked in the UI-refresh task).
  const previewPane = selectedWorkout ? (
    <section
      data-ui="card"
      aria-labelledby={previewTitleId}
      className={`${CARD} flex flex-col gap-3 p-4`}
    >
      <div className="flex flex-col gap-2">
        <h2
          id={previewTitleId}
          className="m-0 min-w-0 text-[length:var(--text-lg)] font-bold leading-snug tracking-tight text-fg [overflow-wrap:anywhere]"
        >
          {selectedWorkout.name || HISTORY_COPY.fallbackWorkoutName}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            to="/train/workout/$id"
            params={{ id: selectedWorkout.id }}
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
        </div>
      </div>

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
            const exName = exercisesById.get(slot.exerciseId)?.name ?? slot.exerciseId;
            const slotSets = (setsByWorkout.get(selectedWorkout.id) ?? [])
              .filter((s) => s.exerciseKey === slot.key)
              .sort((a, b) => a.order - b.order);
            return (
              <li
                key={slot.key}
                className="flex flex-col rounded-[var(--radius-sm)] border border-line-subtle"
              >
                <span className="rounded-t-[calc(var(--radius-sm)-1px)] border-b border-line-subtle bg-surface-sunken px-3 py-2 text-[length:var(--text-sm)] font-bold text-fg">
                  {exName}
                </span>
                {slotSets.length === 0 ? (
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
    </section>
  ) : null;

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <Link
          to="/train"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-accent-text no-underline hover:bg-surface-interactive"
          aria-label="Back to Train"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h1 className={PAGE_TITLE}>History</h1>
      </header>

      <div className="p-4 lg:p-6">
        {previewPane ? (
          <SplitPane
            variant="main-inspector"
            primary={listPane}
            secondary={<div className="hidden lg:block">{previewPane}</div>}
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
