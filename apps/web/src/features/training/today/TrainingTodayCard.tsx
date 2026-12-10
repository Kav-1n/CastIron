/**
 * Today's Workout card contributed to `/today` (order 30, B6a D17, B6b-1 D4 & D6; `screens/today.md`).
 *
 * - Active workout → `"Workout in progress · <name> (<elapsed>)"` with `"Resume workout"`.
 * - Active program → `"Up next · <program>"` with 1-tap `"Start <routine>"` (opens PG-8 Start sheet
 *   only when an exercise doesn't fit the active gym), guilt-free `"Skip day"` + Undo, and `GymSwitcher`
 *   when 2+ gyms exist.
 * - Otherwise → `"Ready to train..."` + `"Start empty workout"` + last completed workout summary.
 * - Unchanged in Numbers-light mode (WB-2).
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Play, Plus, SkipForward } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings } from '@/db';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { formatDuration } from '@/lib/format';
import { retryableLazy } from '@/lib/quietLazy';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { announcePolite, pushToast } from '@/ui/Toast';
import { useActiveWorkout, useCompletedWorkouts } from '../data';
import { GymSwitcher } from '../hosts';
import { resolveUpNext } from '../programs/schedule';
import type { ReadinessScore } from '../progression/copy';
import type { ReadinessStartRequest } from '../progression/useReadinessStart';
import { useActiveProgram, useRoutines } from '../routines/data';

const SKIP_DAY_LABEL = 'Skip day';

const LazyStartRoutineSheet = retryableLazy(() =>
  import('../programs/StartRoutineSheet').then((mod) => ({ default: mod.StartRoutineSheet })),
);
const LazyReadinessBridge = retryableLazy(() => import('./ReadinessBridge'));

export function TrainingTodayCard() {
  const navigate = useNavigate();
  const settings = useSettings();
  const activeWorkout = useActiveWorkout();
  const completedWorkouts = useCompletedWorkouts();
  const activeProgram = useActiveProgram();
  const routines = useRoutines();
  const hasMultipleGyms = settings.gyms.list.length >= 2;
  const readinessEnabled = settings.training.readinessPrompt;
  const today = todayDay();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [pendingReadiness, setPendingReadiness] = useState<ReadinessStartRequest | null>(null);
  const [startSheet, setStartSheet] = useState<{
    readonly open: boolean;
    readonly routine: TableRecord<'routines'> | null;
    readonly program: TableRecord<'programs'> | null;
    readonly programDayIndex: number | null;
    readonly readiness: ReadinessScore | null;
    readonly opener: HTMLElement | null;
  }>({
    open: false,
    routine: null,
    program: null,
    programDayIndex: null,
    readiness: null,
    opener: null,
  });

  const consumeReadiness = useCallback(() => {
    setPendingReadiness(null);
  }, []);

  const requestStartWithReadiness = useCallback(
    (request: ReadinessStartRequest) => {
      if (!readinessEnabled) {
        void request.onStart(null);
        return;
      }
      setPendingReadiness(request);
    },
    [readinessEnabled],
  );

  useEffect(() => {
    if (!activeWorkout) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [activeWorkout]);

  const routinesById = useMemo(() => new Map((routines ?? []).map((r) => [r.id, r])), [routines]);

  const upNext = useMemo(
    () => resolveUpNext(activeProgram, today, undefined, completedWorkouts),
    [activeProgram, completedWorkouts, today],
  );

  const readinessBridge =
    readinessEnabled || pendingReadiness !== null ? (
      <Suspense fallback={null}>
        <LazyReadinessBridge
          isBusy={starting}
          pending={pendingReadiness}
          onConsumed={consumeReadiness}
        />
      </Suspense>
    ) : null;

  if (
    activeWorkout === undefined ||
    completedWorkouts === undefined ||
    activeProgram === undefined ||
    routines === undefined
  ) {
    return (
      <Card title="Today's workout">
        <LoadingSkeleton className="h-[76px] w-full" label="Loading workout status" />
      </Card>
    );
  }

  const headerAction = (
    <Link
      to="/train"
      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover"
    >
      Train
    </Link>
  );

  if (activeWorkout) {
    const elapsedSec = Math.max(0, Math.floor((nowMs - activeWorkout.startedAt) / 1000));
    const readOnly = isReadOnlyRecord('workouts', activeWorkout);
    return (
      <Card title="Today's workout" variant="highlight" headerAction={headerAction}>
        <div className="flex flex-col gap-3">
          {readOnly ? <Banner variant="readonly">Update Castiron to edit this</Banner> : null}
          <p className="m-0 text-[length:var(--text-base)] font-bold tracking-[var(--tracking-tight)] tabular-nums text-fg">
            Workout in progress · {activeWorkout.name || 'Workout'} (
            {formatDuration(elapsedSec, 'elapsed')})
          </p>
          <div>
            <Button
              variant="primary"
              leadingIcon={<Play className="h-4 w-4" />}
              onPress={() => {
                void navigate({
                  to: '/train/workout/$id',
                  params: { id: activeWorkout.id },
                });
              }}
            >
              Resume workout
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const nextRoutine = upNext ? (routinesById.get(upNext.routineId) ?? null) : null;

  if (activeProgram && upNext && nextRoutine) {
    const startScheduledNow = async (
      readiness: ReadinessScore | null,
      opener: HTMLElement | null,
    ) => {
      if (starting) return;
      setStarting(true);
      try {
        const [{ activeGym }, { getSubstitutionLookup }, { findUnfittingRoutineSlots }] =
          await Promise.all([
            import('@castiron/core/training'),
            import('../gyms'),
            import('../programs/adapt'),
          ]);
        const currentGym = activeGym(settings.gyms);
        const lookup = await getSubstitutionLookup();
        const unfitting = findUnfittingRoutineSlots(nextRoutine.exercises, currentGym, lookup);
        if (unfitting.length > 0) {
          setStartSheet({
            open: true,
            routine: nextRoutine,
            program: upNext.program,
            programDayIndex: upNext.programDayIndex,
            readiness,
            opener,
          });
          return;
        }
        const { startWorkoutFromRoutine } = await import('../programs/actions');
        const created = await startWorkoutFromRoutine({
          routine: nextRoutine,
          program: upNext.program,
          programDayIndex: upNext.programDayIndex,
          readiness,
        });
        void navigate({ to: '/train/workout/$id', params: { id: created.id } });
      } catch (err) {
        const { PROGRAM_COPY } = await import('../progression/copy');
        pushToast({
          variant: 'error',
          message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
        });
      } finally {
        setStarting(false);
      }
    };

    const handleStartScheduled = (opener: HTMLElement | null) => {
      if (starting) return;
      requestStartWithReadiness({
        workoutLabel: nextRoutine.name,
        opener,
        onStart: (readiness) => startScheduledNow(readiness, opener),
      });
    };

    const handleSkipDay = async () => {
      if (skipping) return;
      setSkipping(true);
      try {
        const [{ skipProgramDay }, { PROGRAM_COPY }] = await Promise.all([
          import('../programs/actions'),
          import('../progression/copy'),
        ]);
        const { undo } = await skipProgramDay(upNext.program, upNext.scheduledDay, today);
        const msg = PROGRAM_COPY.skipDayToast(nextRoutine.name);
        announcePolite(msg);
        pushToast({
          variant: 'undo',
          message: msg,
          action: {
            label: 'Undo',
            onAction: async () => {
              await undo();
            },
          },
        });
      } catch (err) {
        const { PROGRAM_COPY } = await import('../progression/copy');
        pushToast({
          variant: 'error',
          message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotSkipDay,
        });
      } finally {
        setSkipping(false);
      }
    };

    return (
      <Card title="Today's workout" headerAction={headerAction}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-[length:var(--text-2xs)] font-bold uppercase tracking-[var(--tracking-caps)] text-fg-tertiary">
              {upNext.badgeLabel} · {activeProgram.name}
            </span>
            <span className="text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg">
              {nextRoutine.name}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              isDisabled={starting}
              leadingIcon={<Play className="h-4 w-4" />}
              onPress={(e) => {
                handleStartScheduled(e.target instanceof HTMLElement ? e.target : null);
              }}
            >
              Start {nextRoutine.name}
            </Button>
            <Button
              variant="secondary"
              aria-label={SKIP_DAY_LABEL}
              isDisabled={skipping}
              leadingIcon={<SkipForward className="h-4 w-4" />}
              onPress={() => {
                void handleSkipDay();
              }}
            >
              {SKIP_DAY_LABEL}
            </Button>
            {hasMultipleGyms ? <GymSwitcher /> : null}
          </div>
        </div>

        {startSheet.open ? (
          <Suspense fallback={null}>
            <LazyStartRoutineSheet
              isOpen={startSheet.open}
              onOpenChange={(open) => {
                setStartSheet((prev) => ({ ...prev, open }));
              }}
              routine={startSheet.routine}
              program={startSheet.program}
              programDayIndex={startSheet.programDayIndex}
              readiness={startSheet.readiness}
              opener={startSheet.opener}
              onStarted={(workout) => {
                void navigate({ to: '/train/workout/$id', params: { id: workout.id } });
              }}
              onError={(err) => {
                void import('../progression/copy').then(({ PROGRAM_COPY }) => {
                  pushToast({
                    variant: 'error',
                    message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
                  });
                });
              }}
            />
          </Suspense>
        ) : null}

        {readinessBridge}
      </Card>
    );
  }

  const last = completedWorkouts[0] ?? null;
  const lastDuration =
    last && last.endedAt !== null ? Math.max(0, (last.endedAt - last.startedAt) / 1000) : 0;

  const startEmptyNow = async (readiness: ReadinessScore | null) => {
    setStarting(true);
    try {
      const { startEmptyWorkout } = await import('../actions');
      const created = await startEmptyWorkout({ readiness });
      void navigate({
        to: '/train/workout/$id',
        params: { id: created.id },
      });
    } catch (err) {
      const { PROGRAM_COPY } = await import('../progression/copy');
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <Card title="Today's workout" headerAction={headerAction}>
      <div className="flex flex-col gap-3">
        {last ? (
          <p className="m-0 text-[length:var(--text-sm)] tabular-nums text-fg-muted">
            Last session:{' '}
            <strong className="font-semibold text-fg">{last.name || 'Workout'}</strong> ·{' '}
            {formatDayHeading(last.day)} · {formatDuration(lastDuration, 'summary')}
          </p>
        ) : (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Ready to train. Start an empty workout whenever you&apos;re set.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            isDisabled={starting}
            leadingIcon={<Plus className="h-4 w-4" />}
            onPress={(e) => {
              requestStartWithReadiness({
                workoutLabel: 'Empty workout',
                opener: e.target instanceof HTMLElement ? e.target : null,
                onStart: (readiness) => startEmptyNow(readiness),
              });
            }}
          >
            Start empty workout
          </Button>
          {hasMultipleGyms ? <GymSwitcher /> : null}
        </div>
      </div>

      {readinessBridge}
    </Card>
  );
}
