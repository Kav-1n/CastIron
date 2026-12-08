/**
 * Deload suggestion info banners for `/train` (`HubDeloadBannerSection`, via `hub/sections.ts`)
 * and `/train/workout/$id` start header (`LoggerDeloadBanner`) (PRD PG-5; `screens/train.md`).
 *
 * Renders D1's calm info `Banner` (`role="status"`) with `Start deload` and `Not this week`.
 * Imports only types from `../hub/sections` so there is zero runtime import cycle.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { TableRecord } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { todayDay } from '@/lib/dates';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { announcePolite, pushToast } from '@/ui/Toast';
import { startEmptyWorkout } from '../actions';
import { useGyms, useSubstitutionLookup } from '../gyms';
import type { TrainHubSectionContext } from '../hub/sections';
import { startWorkoutFromRoutine } from '../programs/actions';
import { findUnfittingRoutineSlots } from '../programs/adapt';
import { resolveUpNext } from '../programs/schedule';
import { StartRoutineSheet } from '../programs/StartRoutineSheet';
import { useRoutines } from '../routines/data';
import { DELOAD_COPY, type ReadinessScore } from './copy';
import { useDeloadBannerState } from './deload';
import { ReadinessPromptSheet } from './ReadinessPromptSheet';

/**
 * `/train` hub top full-width section (`order: 5`, `column: 'full'` in `hub/sections.ts`).
 * Hidden while a workout is already active (the active logger carries `LoggerDeloadBanner` instead).
 */
export function HubDeloadBannerSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const navigate = useNavigate();
  const settings = useSettings();
  const routines = useRoutines();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const deload = useDeloadBannerState();
  const today = todayDay();

  const [starting, setStarting] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [readinessOpener, setReadinessOpener] = useState<HTMLElement | null>(null);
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

  const routinesById = useMemo(() => new Map((routines ?? []).map((r) => [r.id, r])), [routines]);
  const upNext = useMemo(
    () => resolveUpNext(deload.activeProgram, today, undefined, ctx.completedWorkouts),
    [ctx.completedWorkouts, deload.activeProgram, today],
  );
  const nextRoutine = upNext ? (routinesById.get(upNext.routineId) ?? null) : null;

  if (ctx.activeWorkout || deload.loading || !deload.visible) {
    return null;
  }

  const executeStartDeload = async (
    readiness: ReadinessScore | null,
    opener: HTMLElement | null,
  ) => {
    if (starting) return;
    if (upNext && nextRoutine) {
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
          isDeload: true,
          readiness,
        });
        void navigate({ to: '/train/workout/$id', params: { id: created.id } });
      } catch (err) {
        pushToast({
          variant: 'error',
          message: err instanceof Error ? err.message : 'Could not start deload workout.',
        });
      } finally {
        setStarting(false);
      }
      return;
    }

    setStarting(true);
    try {
      const created = await startEmptyWorkout({ isDeload: true, readiness });
      void navigate({ to: '/train/workout/$id', params: { id: created.id } });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not start deload workout.',
      });
    } finally {
      setStarting(false);
    }
  };

  const handlePressStartDeload = (opener: HTMLElement | null) => {
    if (settings.training.readinessPrompt) {
      setReadinessOpener(opener);
      setReadinessOpen(true);
      return;
    }
    void executeStartDeload(null, opener);
  };

  const handleDismiss = async () => {
    if (dismissing) return;
    setDismissing(true);
    try {
      await deload.dismiss();
      announcePolite(DELOAD_COPY.dismissedToast);
    } finally {
      setDismissing(false);
    }
  };

  return (
    <>
      <Banner
        variant="info"
        actions={
          <>
            <Button
              variant="primary"
              size="sm"
              isDisabled={starting || dismissing}
              onPress={(e) => {
                handlePressStartDeload(e.target instanceof HTMLElement ? e.target : null);
              }}
            >
              {DELOAD_COPY.startDeload}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isDisabled={starting || dismissing}
              onPress={() => {
                void handleDismiss();
              }}
            >
              {DELOAD_COPY.notThisWeek}
            </Button>
          </>
        }
      >
        {deload.message}
      </Banner>

      <ReadinessPromptSheet
        isOpen={readinessOpen}
        onOpenChange={setReadinessOpen}
        workoutLabel={
          nextRoutine ? `${nextRoutine.name} (${DELOAD_COPY.deloadBadge})` : DELOAD_COPY.deloadBadge
        }
        opener={readinessOpener}
        isBusy={starting}
        onSelect={async (score) => {
          setReadinessOpen(false);
          await executeStartDeload(score, readinessOpener);
        }}
      />

      <StartRoutineSheet
        isOpen={startSheet.open}
        onOpenChange={(open) => {
          setStartSheet((prev) => ({ ...prev, open }));
        }}
        routine={startSheet.routine}
        program={startSheet.program}
        programDayIndex={startSheet.programDayIndex}
        readiness={startSheet.readiness}
        isDeload
        opener={startSheet.opener}
        onStarted={(workout) => {
          void navigate({ to: '/train/workout/$id', params: { id: workout.id } });
        }}
        onError={(err) => {
          pushToast({
            variant: 'error',
            message: err instanceof Error ? err.message : 'Could not start deload workout.',
          });
        }}
      />
    </>
  );
}

export interface LoggerDeloadBannerProps {
  readonly workout: TableRecord<'workouts'>;
  readonly isActive: boolean;
  readonly readOnly: boolean;
  readonly onApplyDeload: () => Promise<void>;
}

/**
 * Logger start-header deload banner (`WorkoutLoggerPage.tsx`, PRD PG-5).
 * Shown on active, writable, non-deload workouts when deload signals or cadence suggest a deload.
 */
export function LoggerDeloadBanner({
  workout,
  isActive,
  readOnly,
  onApplyDeload,
}: LoggerDeloadBannerProps) {
  const deload = useDeloadBannerState();
  const [busy, setBusy] = useState(false);

  if (!isActive || readOnly || workout.isDeload || deload.loading || !deload.visible) {
    return null;
  }

  return (
    <Banner
      variant="info"
      actions={
        <>
          <Button
            variant="primary"
            size="sm"
            isDisabled={busy}
            onPress={() => {
              void (async () => {
                setBusy(true);
                try {
                  await onApplyDeload();
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            {DELOAD_COPY.startDeload}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isDisabled={busy}
            onPress={() => {
              void (async () => {
                setBusy(true);
                try {
                  await deload.dismiss();
                  announcePolite(DELOAD_COPY.dismissedToast);
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            {DELOAD_COPY.notThisWeek}
          </Button>
        </>
      }
    >
      {deload.message}
    </Banner>
  );
}
