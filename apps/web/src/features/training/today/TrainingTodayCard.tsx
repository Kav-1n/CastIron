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
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Play, Plus, SkipForward } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings } from '@/db';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { formatDuration } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { announcePolite, pushToast } from '@/ui/Toast';
import { startEmptyWorkout } from '../actions';
import { GymSwitcher } from '../components/GymSwitcher';
import { useActiveWorkout, useCompletedWorkouts } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { skipProgramDay, startWorkoutFromRoutine } from '../programs/actions';
import { findUnfittingRoutineSlots } from '../programs/adapt';
import { resolveUpNext } from '../programs/schedule';
import { StartRoutineSheet } from '../programs/StartRoutineSheet';
import { PROGRAM_COPY, type ReadinessScore } from '../progression/copy';
import { ReadinessPromptSheet } from '../progression/ReadinessPromptSheet';
import { useActiveProgram, useRoutines } from '../routines/data';

export function TrainingTodayCard() {
  const navigate = useNavigate();
  const settings = useSettings();
  const activeWorkout = useActiveWorkout();
  const completedWorkouts = useCompletedWorkouts();
  const activeProgram = useActiveProgram();
  const routines = useRoutines();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const today = todayDay();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);
  const [skipping, setSkipping] = useState(false);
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
  const [readinessPromptState, setReadinessPromptState] = useState<{
    readonly open: boolean;
    readonly mode: 'scheduled' | 'empty';
    readonly workoutLabel: string | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, mode: 'empty', workoutLabel: null, opener: null });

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

  if (
    activeWorkout === undefined ||
    completedWorkouts === undefined ||
    activeProgram === undefined ||
    routines === undefined
  ) {
    return (
      <Card title="Today's workout">
        <LoadingSkeleton lines={2} label="Loading workout status" />
      </Card>
    );
  }

  const headerAction = (
    <Link
      to="/train"
      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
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
          <p className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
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
      const unfitting = findUnfittingRoutineSlots(nextRoutine.exercises, activeGym, lookup);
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
      setStarting(true);
      try {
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
          message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
        });
      } finally {
        setStarting(false);
      }
    };

    const handleStartScheduled = (opener: HTMLElement | null) => {
      if (starting) return;
      if (settings.training.readinessPrompt) {
        setReadinessPromptState({
          open: true,
          mode: 'scheduled',
          workoutLabel: nextRoutine.name,
          opener,
        });
        return;
      }
      void startScheduledNow(null, opener);
    };

    const handleSkipDay = async () => {
      if (skipping) return;
      setSkipping(true);
      try {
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
            <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
              {upNext.badgeLabel} · {activeProgram.name}
            </span>
            <span className="text-[length:var(--text-base)] font-semibold text-fg">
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
              aria-label={PROGRAM_COPY.skipDayLabel}
              isDisabled={skipping}
              leadingIcon={<SkipForward className="h-4 w-4" />}
              onPress={() => {
                void handleSkipDay();
              }}
            >
              {PROGRAM_COPY.skipDayLabel}
            </Button>
            <GymSwitcher />
          </div>
        </div>

        <StartRoutineSheet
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
              message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
            });
          }}
        />

        <ReadinessPromptSheet
          isOpen={readinessPromptState.open && readinessPromptState.mode === 'scheduled'}
          onOpenChange={(open) => {
            setReadinessPromptState((prev) => ({ ...prev, open }));
          }}
          workoutLabel={readinessPromptState.workoutLabel}
          opener={readinessPromptState.opener}
          isBusy={starting}
          onSelect={async (score) => {
            setReadinessPromptState((prev) => ({ ...prev, open: false }));
            await startScheduledNow(score, readinessPromptState.opener);
          }}
        />
      </Card>
    );
  }

  const last = completedWorkouts[0] ?? null;
  const lastDuration =
    last && last.endedAt !== null ? Math.max(0, (last.endedAt - last.startedAt) / 1000) : 0;

  const startEmptyNow = async (readiness: ReadinessScore | null) => {
    setStarting(true);
    try {
      const created = await startEmptyWorkout({ readiness });
      void navigate({
        to: '/train/workout/$id',
        params: { id: created.id },
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not start workout.',
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <Card title="Today's workout" headerAction={headerAction}>
      <div className="flex flex-col gap-3">
        {last ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Last session: <strong className="text-fg">{last.name || 'Workout'}</strong> ·{' '}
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
              if (settings.training.readinessPrompt) {
                setReadinessPromptState({
                  open: true,
                  mode: 'empty',
                  workoutLabel: 'Empty workout',
                  opener: e.target instanceof HTMLElement ? e.target : null,
                });
                return;
              }
              void startEmptyNow(null);
            }}
          >
            Start empty workout
          </Button>
          <GymSwitcher />
        </div>
      </div>

      <ReadinessPromptSheet
        isOpen={readinessPromptState.open && readinessPromptState.mode === 'empty'}
        onOpenChange={(open) => {
          setReadinessPromptState((prev) => ({ ...prev, open }));
        }}
        workoutLabel={readinessPromptState.workoutLabel}
        opener={readinessPromptState.opener}
        isBusy={starting}
        onSelect={async (score) => {
          setReadinessPromptState((prev) => ({ ...prev, open: false }));
          await startEmptyNow(score);
        }}
      />
    </Card>
  );
}
