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
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Play, Plus, SkipForward } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings, useSettingsRead } from '@/db';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { formatDuration } from '@/lib/format';
import { runWhenIdle } from '@/lib/idle';
import { isChunkLoadError, retryableLazy, useTodayCardReady } from '@/lib/quietLazy';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { announcePolite, pushToast } from '@/ui/Toast';
import { ChunkCardBoundary } from '../components/ChunkCardBoundary';
import { useActiveWorkout, useCompletedWorkouts } from '../data';
import { GymSwitcher } from '../hosts';
import { resolveUpNext } from '../programs/schedule';
import { PROGRAM_COPY, type ReadinessScore } from '../progression/copy';
import type { ReadinessStartRequest } from '../progression/useReadinessStart';
import { useActiveProgram, useRoutines } from '../routines/data';

const CHUNK_FAILED_START_ROUTINE_SHEET = "Couldn't open the start options.";

const LazyStartRoutineSheet = retryableLazy(() =>
  import('../programs/StartRoutineSheet').then((mod) => ({ default: mod.StartRoutineSheet })),
);
const LazyReadinessBridge = retryableLazy(() => import('./ReadinessBridge'));

function workoutActionErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && !isChunkLoadError(err) && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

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
  const [readinessMounted, setReadinessMounted] = useState(false);
  const [readinessBridgeFailed, setReadinessBridgeFailed] = useState(false);
  const [startSheetMounted, setStartSheetMounted] = useState(false);
  const [startSheetErrorKey, setStartSheetErrorKey] = useState(0);
  const startingRef = useRef(false);
  const skippingRef = useRef(false);
  const readinessOpeningRef = useRef(false);
  const readinessBridgeFailedRef = useRef(false);
  const pendingReadinessRef = useRef<ReadinessStartRequest | null>(null);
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
    readinessOpeningRef.current = false;
    pendingReadinessRef.current = null;
    setPendingReadiness(null);
  }, []);

  const handleReadinessBridgeError = useCallback(() => {
    readinessBridgeFailedRef.current = true;
    setReadinessBridgeFailed(true);
    const req = pendingReadinessRef.current;
    if (req) {
      pendingReadinessRef.current = null;
      readinessOpeningRef.current = false;
      setPendingReadiness(null);
      void req.onStart(null);
    }
  }, []);

  const requestStartWithReadiness = useCallback(
    (request: ReadinessStartRequest) => {
      if (startingRef.current || readinessOpeningRef.current) return;
      if (!readinessEnabled || readinessBridgeFailedRef.current || readinessBridgeFailed) {
        void request.onStart(null);
        return;
      }
      readinessOpeningRef.current = true;
      pendingReadinessRef.current = request;
      setReadinessMounted(true);
      setPendingReadiness(request);
    },
    [readinessEnabled, readinessBridgeFailed],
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

  const dataReady =
    activeWorkout !== undefined &&
    completedWorkouts !== undefined &&
    activeProgram !== undefined &&
    routines !== undefined;
  const settingsRead = useSettingsRead();
  useTodayCardReady(dataReady && settingsRead);
  const hasScheduledRoutine = Boolean(
    dataReady && !activeWorkout && activeProgram && upNext && routinesById.get(upNext.routineId),
  );

  // Warm click-time chunks at idle after the card renders, off the cold critical path.
  useEffect(() => {
    if (!dataReady || activeWorkout) return;
    return runWhenIdle(() => {
      if (hasScheduledRoutine) {
        void import('../gyms').catch(() => {});
        void import('../programs/adapt').catch(() => {});
        void import('../programs/actions').catch(() => {});
        void import('../programs/StartRoutineSheet').catch(() => {});
      } else {
        void import('../actions').catch(() => {});
      }
      if (readinessEnabled) {
        void import('./ReadinessBridge').catch(() => {});
        void import('../progression/ReadinessPromptSheet').catch(() => {});
      }
    });
  }, [dataReady, activeWorkout, hasScheduledRoutine, readinessEnabled]);

  const startBusy = starting || pendingReadiness !== null;

  const readinessBridge =
    readinessMounted || readinessEnabled || pendingReadiness !== null ? (
      <ChunkCardBoundary silent widget="readinessBridge" onError={handleReadinessBridgeError}>
        <Suspense fallback={null}>
          <LazyReadinessBridge
            isBusy={starting}
            pending={pendingReadiness}
            onConsumed={consumeReadiness}
          />
        </Suspense>
      </ChunkCardBoundary>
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
      if (startingRef.current) return;
      startingRef.current = true;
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
          await import('../programs/StartRoutineSheet').catch(() => {});
          setStartSheetErrorKey((k) => k + 1);
          setStartSheetMounted(true);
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
        pushToast({
          variant: 'error',
          message: workoutActionErrorMessage(err, PROGRAM_COPY.couldNotStartWorkout),
        });
      } finally {
        startingRef.current = false;
        setStarting(false);
      }
    };

    const handleStartScheduled = (opener: HTMLElement | null) => {
      if (startingRef.current || readinessOpeningRef.current) return;
      requestStartWithReadiness({
        workoutLabel: nextRoutine.name,
        opener,
        onStart: (readiness) => startScheduledNow(readiness, opener),
      });
    };

    const handleSkipDay = async () => {
      if (skippingRef.current) return;
      skippingRef.current = true;
      setSkipping(true);
      try {
        const { skipProgramDay } = await import('../programs/actions');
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
        pushToast({
          variant: 'error',
          message: workoutActionErrorMessage(err, PROGRAM_COPY.couldNotSkipDay),
        });
      } finally {
        skippingRef.current = false;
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
              isPending={startBusy}
              leadingIcon={<Play className="h-4 w-4" />}
              onPress={(e) => {
                handleStartScheduled(e.target instanceof HTMLElement ? e.target : null);
              }}
            >
              Start {nextRoutine.name}
            </Button>
            <Button
              variant="secondary"
              aria-label={PROGRAM_COPY.skipDayLabel}
              isPending={skipping}
              leadingIcon={<SkipForward className="h-4 w-4" />}
              onPress={() => {
                void handleSkipDay();
              }}
            >
              {PROGRAM_COPY.skipDayLabel}
            </Button>
            {hasMultipleGyms ? <GymSwitcher /> : null}
          </div>
        </div>

        {startSheetMounted ? (
          <ChunkCardBoundary
            key={startSheetErrorKey}
            widget="startRoutineSheet"
            message={CHUNK_FAILED_START_ROUTINE_SHEET}
          >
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
                  pushToast({
                    variant: 'error',
                    message: workoutActionErrorMessage(err, PROGRAM_COPY.couldNotStartWorkout),
                  });
                }}
              />
            </Suspense>
          </ChunkCardBoundary>
        ) : null}

        {readinessBridge}
      </Card>
    );
  }

  const last = completedWorkouts[0] ?? null;
  const lastDuration =
    last && last.endedAt !== null ? Math.max(0, (last.endedAt - last.startedAt) / 1000) : 0;

  const startEmptyNow = async (readiness: ReadinessScore | null) => {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    try {
      const { startEmptyWorkout } = await import('../actions');
      const created = await startEmptyWorkout({ readiness });
      void navigate({
        to: '/train/workout/$id',
        params: { id: created.id },
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: workoutActionErrorMessage(err, PROGRAM_COPY.couldNotStartWorkout),
      });
    } finally {
      startingRef.current = false;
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
            isPending={startBusy}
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
