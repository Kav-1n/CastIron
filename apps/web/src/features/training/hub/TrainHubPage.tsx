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
import { useSettings } from '@/db';
import { formatDayHeading } from '@/lib/dates';
import { formatDuration, formatNumber } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { PageHeader } from '@/ui/PageHeader';
import { usePhoneAddSlot } from '@/ui/PhoneAddSlot';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { pushToast } from '@/ui/Toast';
import { startEmptyWorkout } from '../actions';
import { GymSwitcher } from '../components/GymSwitcher';
import { CAPS_LABEL, CARD, INTERACTIVE, ROW_LIST } from '../components/look';
import { useActiveWorkout, useAllExercises, useCompletedWorkouts } from '../data';
import { WorkoutRowStats } from '../history/WorkoutRowStats';
import { useWorkoutSummaries } from '../history/workoutSummaries';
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
  // Resume leads the card (Q3-3-6, Kavin's rule: key actions where users look, early in the Tab order); the floating
  // workout bar stays the way back from every other page.
  return (
    <Card
      variant="highlight"
      title={`Workout in progress · ${active.name || 'Workout'} (${formatDuration(elapsed, 'elapsed')})`}
    >
      <div className="flex flex-col gap-3">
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
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {active.exercises.length} {active.exercises.length === 1 ? 'exercise' : 'exercises'}{' '}
          added.
        </p>
      </div>
    </Card>
  );
}

interface QuickAccessTile {
  readonly to: '/train/routines' | '/train/programs' | '/train/exercises' | '/train/history';
  readonly label: string;
  readonly meta: string;
  readonly Icon: typeof ListChecks;
}

function QuickAccessSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const routines = useRoutines();
  const programs = usePrograms();
  const activeRoutineCount = (routines ?? []).filter((r) => !r.archived).length;
  const programCount = (programs ?? []).filter((p) => p.endedDay === null).length;
  const workoutCount = ctx.completedWorkouts.length;

  const tiles: readonly QuickAccessTile[] = [
    {
      to: '/train/routines',
      label: 'Routines',
      meta: `${formatNumber(activeRoutineCount)} ${activeRoutineCount === 1 ? 'routine' : 'routines'}`,
      Icon: ListChecks,
    },
    {
      to: '/train/programs',
      label: 'Programs',
      meta: `${formatNumber(programCount)} ${programCount === 1 ? 'program' : 'programs'}`,
      Icon: Calendar,
    },
    {
      to: '/train/exercises',
      label: 'Exercises',
      meta: `${formatNumber(ctx.exerciseCount)} available`,
      Icon: BookOpen,
    },
    {
      to: '/train/history',
      label: 'History',
      meta: `${formatNumber(workoutCount)} ${workoutCount === 1 ? 'workout' : 'workouts'}`,
      Icon: History,
    },
  ];

  // Graphite Grid: one bordered grid of cells with hairline dividers, so the shortcuts read as one index rather than
  // four floating cards (Q3-3-26). The column count follows the grid's own width in rem (a container query), so it
  // follows the text size too and never the window: the shell stops at 1440 px, and from 1024 px the hub's left column
  // is never wider than about 36rem, so a window breakpoint once squeezed four tiles into 140 px each.
  // - one column below 18rem (200% text on phones), two from 18rem, four from 44rem (each tile then about 11rem);
  // - inside a tile the label and meta sit beside the icon while they have 6rem, else they move under it.
  // So "142 available" stays on one line from 320 to 1920 px, and 200% text wraps whole words without clipping.
  return (
    <div className="@container">
      <section
        aria-label="Training library and history"
        className={`${CARD} grid grid-cols-1 gap-px overflow-clip bg-line-subtle @[18rem]:grid-cols-2 @[44rem]:grid-cols-4`}
      >
        {tiles.map(({ to, label, meta, Icon }) => (
          <Link
            key={to}
            to={to}
            className={`flex min-h-[64px] min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 bg-surface-raised px-3 py-2.5 no-underline focus-visible:-outline-offset-2 ${INTERACTIVE}`}
          >
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-surface-sunken text-accent-text"
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="flex min-w-0 flex-[1_1_6rem] flex-col">
              <span className="text-[length:var(--text-base)] font-bold leading-tight text-fg">
                {label}
              </span>
              <span className="text-[length:var(--text-sm)] leading-tight text-fg-muted tabular-nums">
                {meta}
              </span>
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}

function RecentWorkoutsSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const recent = ctx.completedWorkouts.slice(0, 5);
  // Set counts, volume and PRs come from the `workoutSummaries` derived cache instead of a live read of
  // every set (K68): the hub no longer re-reads the whole `sets` table on each logged set.
  const { value: summaries } = useWorkoutSummaries(recent.map((w) => w.id));
  const massUnit = useSettings().units.mass;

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
          className={`inline-flex min-h-[44px] items-center rounded-[8px] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline ${INTERACTIVE}`}
        >
          See all
        </Link>
      }
    >
      <ul className={`${ROW_LIST} -mx-1`}>
        {recent.map((workout: TableRecord<'workouts'>) => {
          const durationSec =
            workout.endedAt !== null
              ? Math.max(0, (workout.endedAt - workout.startedAt) / 1000)
              : 0;
          return (
            <li key={workout.id}>
              <Link
                to="/train/workout/$id"
                params={{ id: workout.id }}
                className={`flex min-h-[56px] flex-col justify-center gap-0.5 rounded-[var(--radius-sm)] px-1 py-2.5 no-underline ${INTERACTIVE}`}
              >
                {/* Wraps: when the name's 5rem minimum and the date do not fit on one line (200%
                    text, "Yesterday · Mon, Dec 7" at 320 px) the date moves under the name and may
                    wrap itself, instead of widening the page. */}
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span className="min-w-0 flex-[1_1_5rem] truncate text-[length:var(--text-base)] font-semibold text-fg">
                    {workout.name || 'Workout'}
                  </span>
                  <span className={`min-w-0 ${CAPS_LABEL}`}>{formatDayHeading(workout.day)}</span>
                </div>
                <WorkoutRowStats
                  durationSec={durationSec}
                  summary={summaries?.[workout.id]}
                  massUnit={massUnit}
                />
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
  const phoneAdd = usePhoneAddSlot();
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

  // While a workout runs, the floating workout bar sits above the tab bar on phones (the shell reserves its height
  // there, Q3F-1) and bottom-right from 1024 px, where `main` keeps only its own padding; so from 1024 px the hub adds
  // the bar's height plus a gap and its last Recent row stays clear (Q3-3-6).
  return (
    <div
      data-testid="train-hub"
      className={`flex flex-col ${activeWorkout ? 'lg:pb-[calc(var(--workout-bar-h)+1rem)]' : ''}`}
    >
      <PageHeader
        sticky
        {...(phoneAdd ? { status: phoneAdd, statusHideOnDesktop: true } : {})}
        title={
          <span className="inline-flex items-center gap-2">
            <Dumbbell className="h-5 w-5 shrink-0 text-accent-text" aria-hidden="true" />
            Train
          </span>
        }
        actions={
          <nav aria-label="Training sections" className="hidden items-center gap-1 lg:flex">
            <Link
              to="/train"
              aria-current="page"
              className="inline-flex min-h-[44px] items-center rounded-[8px] bg-surface-selected px-3 text-[length:var(--text-sm)] font-bold text-accent-text no-underline"
            >
              Overview
            </Link>
            <Link
              to="/train/routines"
              className={`inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-[length:var(--text-sm)] font-semibold text-fg-muted no-underline hover:text-fg ${INTERACTIVE}`}
            >
              Routines
            </Link>
            <Link
              to="/train/programs"
              className={`inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-[length:var(--text-sm)] font-semibold text-fg-muted no-underline hover:text-fg ${INTERACTIVE}`}
            >
              Programs
            </Link>
            <Link
              to="/train/exercises"
              className={`inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-[length:var(--text-sm)] font-semibold text-fg-muted no-underline hover:text-fg ${INTERACTIVE}`}
            >
              Exercises
            </Link>
            <Link
              to="/train/history"
              className={`inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-[length:var(--text-sm)] font-semibold text-fg-muted no-underline hover:text-fg ${INTERACTIVE}`}
            >
              History
            </Link>
          </nav>
        }
      />

      <div className="flex flex-col gap-3 p-3 sm:gap-4 sm:p-4 lg:p-6">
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
