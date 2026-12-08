/**
 * Train Hub (`/train`, PRD TR-3, PG-8; B6a deliverable 2, `screens/train.md` Route 1).
 *
 * Composed from an ordered list of sections (`TrainHubSectionDescriptor`) so B6b can add
 * Up next, Routines, Programs, starter program CTA, and deload banner cleanly.
 * Never links to `/train/routines` or `/train/programs` (those routes belong to B6b).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { BookOpen, Calendar, Dumbbell, History, ListChecks, Play } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { useLiveQuery } from 'dexie-react-hooks';
import { listAll } from '@/db';
import { formatDayHeading } from '@/lib/dates';
import { formatDuration } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { pushToast } from '@/ui/Toast';
import { startEmptyWorkout } from '../actions';
import { GymSwitcher } from '../components/GymSwitcher';
import { useActiveWorkout, useAllExercises, useCompletedWorkouts } from '../data';
import { PROGRAM_COPY } from '../progression/copy';
import { useReadinessStart } from '../progression/useReadinessStart';
import { usePrograms, useRoutines } from '../routines/data';
import {
  EXTRA_HUB_SECTIONS,
  sortHubSections,
  type TrainHubSectionContext,
  type TrainHubSectionDescriptor,
} from './sections';

function PrimaryActionSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!ctx.activeWorkout) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [ctx.activeWorkout]);

  const active = ctx.activeWorkout;
  if (!active) return null;

  const elapsed = Math.max(0, Math.floor((nowMs - active.startedAt) / 1000));
  return (
    <Card
      variant="highlight"
      title={`Workout in progress · ${active.name || 'Workout'} (${formatDuration(elapsed, 'elapsed')})`}
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {active.exercises.length} {active.exercises.length === 1 ? 'exercise' : 'exercises'}{' '}
          added. Pick up right where you left off.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="lg"
            leadingIcon={<Play className="h-4 w-4" />}
            onPress={() => {
              ctx.onResume(active.id);
            }}
          >
            Resume workout
          </Button>
          <GymSwitcher />
        </div>
      </div>
    </Card>
  );
}

function QuickAccessSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const routines = useRoutines();
  const programs = usePrograms();
  const activeRoutineCount = (routines ?? []).filter((r) => !r.archived).length;
  const programCount = (programs ?? []).filter((p) => p.endedDay === null).length;

  return (
    <section aria-label="Training library and history" className="grid grid-cols-2 gap-3">
      <Link
        to="/train/routines"
        className="flex min-h-[84px] flex-col justify-between gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 no-underline shadow-[var(--shadow-sm)] transition-colors hover:border-line-strong"
      >
        <ListChecks className="h-5 w-5 text-accent-text" aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-[length:var(--text-base)] font-semibold text-fg">Routines</span>
          <span className="text-[length:var(--text-sm)] text-fg-muted">
            {activeRoutineCount} {activeRoutineCount === 1 ? 'routine' : 'routines'}
          </span>
        </div>
      </Link>

      <Link
        to="/train/programs"
        className="flex min-h-[84px] flex-col justify-between gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 no-underline shadow-[var(--shadow-sm)] transition-colors hover:border-line-strong"
      >
        <Calendar className="h-5 w-5 text-accent-text" aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-[length:var(--text-base)] font-semibold text-fg">Programs</span>
          <span className="text-[length:var(--text-sm)] text-fg-muted">
            {programCount} {programCount === 1 ? 'program' : 'programs'}
          </span>
        </div>
      </Link>

      <Link
        to="/train/exercises"
        className="flex min-h-[84px] flex-col justify-between gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 no-underline shadow-[var(--shadow-sm)] transition-colors hover:border-line-strong"
      >
        <BookOpen className="h-5 w-5 text-accent-text" aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-[length:var(--text-base)] font-semibold text-fg">Exercises</span>
          <span className="text-[length:var(--text-sm)] text-fg-muted">
            {ctx.exerciseCount} available
          </span>
        </div>
      </Link>

      <Link
        to="/train/history"
        className="flex min-h-[84px] flex-col justify-between gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 no-underline shadow-[var(--shadow-sm)] transition-colors hover:border-line-strong"
      >
        <History className="h-5 w-5 text-accent-text" aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-[length:var(--text-base)] font-semibold text-fg">History</span>
          <span className="text-[length:var(--text-sm)] text-fg-muted">
            {ctx.completedWorkouts.length}{' '}
            {ctx.completedWorkouts.length === 1 ? 'workout' : 'workouts'}
          </span>
        </div>
      </Link>
    </section>
  );
}

function RecentWorkoutsSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const recent = ctx.completedWorkouts.slice(0, 5);
  const allSets = useLiveQuery(() => listAll('sets'), []);

  const workingSetsByWorkout = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allSets ?? []) {
      if (s.deleted || s.completedAt === null || s.kind === 'warmup') continue;
      counts.set(s.workoutId, (counts.get(s.workoutId) ?? 0) + 1);
    }
    return counts;
  }, [allSets]);

  if (recent.length === 0) {
    return (
      <EmptyState
        title="No workouts logged yet"
        description="Your recent sessions, durations and personal records will appear here after you finish a workout."
      />
    );
  }

  return (
    <Card
      title="Recent workouts"
      headerAction={
        <Link
          to="/train/history"
          className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
        >
          See all
        </Link>
      }
    >
      <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle p-0">
        {recent.map((workout: TableRecord<'workouts'>) => {
          const durationSec =
            workout.endedAt !== null
              ? Math.max(0, (workout.endedAt - workout.startedAt) / 1000)
              : 0;
          const setCount = workingSetsByWorkout.get(workout.id) ?? 0;
          return (
            <li key={workout.id}>
              <Link
                to="/train/workout/$id"
                params={{ id: workout.id }}
                className="flex min-h-[56px] flex-col justify-center gap-0.5 py-2.5 no-underline hover:text-accent-text"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[length:var(--text-base)] font-medium text-fg">
                    {workout.name || 'Workout'}
                  </span>
                  <span className="shrink-0 text-[length:var(--text-xs)] text-fg-muted">
                    {formatDayHeading(workout.day)}
                  </span>
                </div>
                <span className="text-[length:var(--text-sm)] text-fg-muted">
                  {formatDuration(durationSec, 'summary')} · {setCount}{' '}
                  {setCount === 1 ? 'working set' : 'working sets'}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Built-in hub sections plus `EXTRA_HUB_SECTIONS` from `hub/sections.ts`. */
export const DEFAULT_HUB_SECTIONS: readonly TrainHubSectionDescriptor[] = [
  { id: 'primary-action', order: 20, column: 'left', Component: PrimaryActionSection },
  { id: 'quick-access', order: 30, column: 'left', Component: QuickAccessSection },
  { id: 'recent-workouts', order: 40, column: 'right', Component: RecentWorkoutsSection },
  ...EXTRA_HUB_SECTIONS,
];

export function TrainHubPage({
  sections = DEFAULT_HUB_SECTIONS,
}: {
  readonly sections?: readonly TrainHubSectionDescriptor[];
} = {}) {
  const navigate = useNavigate();
  const activeWorkout = useActiveWorkout();
  const completedWorkouts = useCompletedWorkouts();
  const { exercises } = useAllExercises();

  const ordered = useMemo(() => sortHubSections(sections), [sections]);
  const [startingEmpty, setStartingEmpty] = useState(false);
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: startingEmpty,
  });

  const handleStartEmpty = (opener?: HTMLElement | null) => {
    if (activeWorkout) {
      void navigate({ to: '/train/workout/$id', params: { id: activeWorkout.id } });
      return;
    }
    startWithReadiness({
      workoutLabel: 'Empty workout',
      opener: opener ?? null,
      onStart: async (readiness) => {
        if (startingEmpty) return;
        setStartingEmpty(true);
        try {
          const created = await startEmptyWorkout({ readiness });
          void navigate({ to: '/train/workout/$id', params: { id: created.id } });
        } catch (err) {
          pushToast({
            variant: 'error',
            message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
          });
        } finally {
          setStartingEmpty(false);
        }
      },
    });
  };

  const handleResume = (workoutId: string) => {
    void navigate({ to: '/train/workout/$id', params: { id: workoutId } });
  };

  const loading = activeWorkout === undefined || completedWorkouts === undefined;

  const ctx: TrainHubSectionContext = {
    activeWorkout: activeWorkout ?? null,
    completedWorkouts: completedWorkouts ?? [],
    exerciseCount: exercises.filter((e) => !e.archived).length,
    onStartEmpty: handleStartEmpty,
    onResume: handleResume,
  };

  const fullSections = ordered.filter((s) => s.column === 'full');
  const leftSections = ordered.filter((s) => s.column === 'left');
  const rightSections = ordered.filter((s) => s.column === 'right');

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <div className="flex items-center gap-2">
          <Dumbbell className="h-5 w-5 text-accent-text" aria-hidden="true" />
          <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            Train
          </h1>
        </div>
        <nav aria-label="Training sections" className="hidden items-center gap-2 lg:flex">
          <Link
            to="/train"
            aria-current="page"
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-surface-selected px-3 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline"
          >
            Overview
          </Link>
          <Link
            to="/train/routines"
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
          >
            Routines
          </Link>
          <Link
            to="/train/programs"
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
          >
            Programs
          </Link>
          <Link
            to="/train/exercises"
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
          >
            Exercises
          </Link>
          <Link
            to="/train/history"
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
          >
            History
          </Link>
        </nav>
      </header>

      <div className="flex flex-col gap-4 p-4 lg:p-6">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <LoadingSkeleton className="h-36 w-full" label="Loading training hub" />
            <LoadingSkeleton className="h-36 w-full" label="Loading recent workouts" />
          </div>
        ) : (
          <>
            {fullSections.map((section) => {
              const SectionComponent = section.Component;
              return <SectionComponent key={section.id} ctx={ctx} />;
            })}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
              <div className="flex flex-col gap-4">
                {leftSections.map((section) => {
                  const SectionComponent = section.Component;
                  return <SectionComponent key={section.id} ctx={ctx} />;
                })}
              </div>
              <div className="flex flex-col gap-4">
                {rightSections.map((section) => {
                  const SectionComponent = section.Component;
                  return <SectionComponent key={section.id} ctx={ctx} />;
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {readinessPrompt}
    </div>
  );
}
