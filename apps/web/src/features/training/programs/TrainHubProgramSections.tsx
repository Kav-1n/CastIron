/**
 * Program, Routine, Up next, Skip day, and PG-8 Equipment Notice sections for `/train` hub
 * (PRD PG-1, PG-2, PG-3, PG-8, WB-1; `screens/train.md` Route 1; B6b-1 deliverables 4 & 6).
 *
 * Imports only types from `../hub/sections` so there is zero runtime import cycle.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Calendar, Play, Plus, SkipForward } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { todayDay } from '@/lib/dates';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { announcePolite, pushToast } from '@/ui/Toast';
import { GymSwitcher } from '../components/GymSwitcher';
import { CAPS_LABEL, ROW_LIST } from '../components/look';
import { useAllExercises } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import type { TrainHubSectionContext } from '../hub/sections';
import { PROGRAM_COPY, type ReadinessScore } from '../progression/copy';
import { useReadinessStart } from '../progression/useReadinessStart';
import { parseTrainHubSearch } from '../routes';
import { startLabelFor, useActiveWorkoutStartGuard } from '../routines/activeWorkoutGuard';
import { useActiveProgram, useRoutines } from '../routines/data';
import { skipProgramDay, startWorkoutFromRoutine } from './actions';
import { findUnfittingRoutineSlots } from './adapt';
import { ProgramEquipmentNotice } from './ProgramEquipmentNotice';
import { resolveUpNext } from './schedule';
import { StartRoutineSheet } from './StartRoutineSheet';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function formatScheduleLine(program: TableRecord<'programs'>): string {
  if (program.schedule.type === 'rotation') {
    return `Rotation · ${String(program.routineIds.length)} routines`;
  }
  return [...program.schedule.days]
    .sort((a, b) => a - b)
    .map((d) => WEEKDAY_SHORT[d] ?? String(d))
    .join('/');
}

/**
 * Primary hub card when no workout is currently active:
 * - Active program → "Up next · <program>" with 1-tap `Start <routine>`, guilt-free `Skip day` + Undo,
 *   2+ gym `GymSwitcher`, secondary `Start empty workout`, and PG-8 `ProgramEquipmentNotice`.
 * - No active program → "Start lifting" with `Choose a starter program` and `Start empty workout`.
 */
export function HubUpNextSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const navigate = useNavigate();
  const rawSearch: Record<string, unknown> = useSearch({ strict: false });
  const hubSearch = parseTrainHubSearch(rawSearch);
  const activeProgram = useActiveProgram();
  const routines = useRoutines();
  const { byId: exercisesById } = useAllExercises();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const today = todayDay();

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
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: starting,
  });
  const consumedStartIntentRef = useRef(false);

  const routinesById = useMemo(() => new Map((routines ?? []).map((r) => [r.id, r])), [routines]);

  const upNext = useMemo(
    () => resolveUpNext(activeProgram, today, undefined, ctx.completedWorkouts),
    [activeProgram, ctx.completedWorkouts, today],
  );
  const nextRoutine = upNext ? (routinesById.get(upNext.routineId) ?? null) : null;

  const startScheduledNow = useCallback(
    async (readiness: ReadinessScore | null, opener: HTMLElement | null) => {
      if (!upNext || !nextRoutine || starting) return;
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
    },
    [activeGym, lookup, navigate, nextRoutine, starting, upNext],
  );

  // Consume `/train?start=1` quick-action intent once data loads: opens readiness prompt for Up next
  // (or empty workout if no active program); resuming an active workout never prompts.
  useEffect(() => {
    if (!hubSearch.start) {
      consumedStartIntentRef.current = false;
      return;
    }
    if (consumedStartIntentRef.current) return;
    if (activeProgram === undefined || routines === undefined) return;
    consumedStartIntentRef.current = true;
    void navigate({ to: '/train', search: {}, replace: true });
    if (ctx.activeWorkout) return;
    if (activeProgram && upNext && nextRoutine) {
      startWithReadiness({
        workoutLabel: nextRoutine.name,
        opener: null,
        onStart: (readiness) => startScheduledNow(readiness, null),
      });
    } else {
      void ctx.onStartEmpty(null);
    }
  }, [
    activeProgram,
    ctx,
    hubSearch.start,
    navigate,
    nextRoutine,
    routines,
    startScheduledNow,
    startWithReadiness,
    upNext,
  ]);

  // When a workout is already active, `PrimaryActionSection` renders the Resume banner instead.
  if (ctx.activeWorkout) {
    return activeProgram ? (
      <ProgramEquipmentNotice program={activeProgram} routinesById={routinesById} />
    ) : null;
  }

  const handleStartScheduled = (opener: HTMLElement | null) => {
    if (!upNext || !nextRoutine || starting) return;
    startWithReadiness({
      workoutLabel: nextRoutine.name,
      opener,
      onStart: (readiness) => startScheduledNow(readiness, opener),
    });
  };

  const handleSkipDay = async () => {
    if (!upNext || !nextRoutine || skipping) return;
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

  const handleStartEmpty = (opener: HTMLElement | null) => {
    if (starting) return;
    void ctx.onStartEmpty(opener);
  };

  if (activeProgram && upNext && nextRoutine) {
    const exercisePreview = nextRoutine.exercises
      .slice(0, 5)
      .map((s) => exercisesById.get(s.exerciseId)?.name ?? s.exerciseId.replace(/^fx:/, ''))
      .join(' · ');

    return (
      <div className="flex flex-col gap-3">
        <Card
          variant="highlight"
          title={`${upNext.badgeLabel} · ${activeProgram.name}`}
          headingLevel={2}
          headerAction={
            <span className={`tabular-nums ${CAPS_LABEL}`}>Week {upNext.weekNumber}</span>
          }
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[length:var(--text-lg)] font-bold leading-tight tracking-tight text-fg">
                {nextRoutine.name}
              </span>
              {exercisePreview ? (
                <p className="m-0 text-[length:var(--text-sm)] text-fg-tertiary">
                  {exercisePreview}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="lg"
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
                size="lg"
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
        </Card>

        <Button
          variant="secondary"
          fullWidth
          isDisabled={starting}
          leadingIcon={<Plus className="h-4 w-4" />}
          onPress={(e) => {
            handleStartEmpty(e.target instanceof HTMLElement ? e.target : null);
          }}
        >
          Start empty workout
        </Button>

        <ProgramEquipmentNotice program={activeProgram} routinesById={routinesById} />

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

        {readinessPrompt}
      </div>
    );
  }

  return (
    <>
      <Card title={PROGRAM_COPY.startLiftingTitle} headingLevel={2}>
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {PROGRAM_COPY.startLiftingBody}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/train/programs"
              data-ui="control"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[8px] bg-accent px-4 text-[length:var(--text-base)] font-semibold text-fg-on-accent no-underline hover:bg-accent-hover motion-safe:transition-colors"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              <span>{PROGRAM_COPY.chooseStarterProgram}</span>
            </Link>
            <Button
              variant="secondary"
              size="lg"
              isDisabled={starting}
              leadingIcon={<Plus className="h-5 w-5" />}
              onPress={(e) => {
                handleStartEmpty(e.target instanceof HTMLElement ? e.target : null);
              }}
            >
              Start empty workout
            </Button>
            <GymSwitcher />
          </div>
        </div>
      </Card>

      {readinessPrompt}
    </>
  );
}

/** Desktop left-column "My Routines" quick-start card (`screens/train.md` lines 57–62). */
export function HubDesktopRoutinesSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const navigate = useNavigate();
  const routines = useRoutines();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const [startingId, setStartingId] = useState<string | null>(null);
  const [startSheet, setStartSheet] = useState<{
    readonly open: boolean;
    readonly routine: TableRecord<'routines'> | null;
    readonly readiness: ReadinessScore | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, routine: null, readiness: null, opener: null });
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: startingId !== null,
  });
  const startGuard = useActiveWorkoutStartGuard(ctx.activeWorkout, ctx.onResume);

  const activeRoutines = useMemo(
    () => (routines ?? []).filter((r) => !r.archived).slice(0, 6),
    [routines],
  );

  if (activeRoutines.length === 0) return null;

  const startRoutineNow = async (
    routine: TableRecord<'routines'>,
    readiness: ReadinessScore | null,
    opener: HTMLElement | null,
  ) => {
    const unfitting = findUnfittingRoutineSlots(routine.exercises, activeGym, lookup);
    if (unfitting.length > 0) {
      setStartSheet({ open: true, routine, readiness, opener });
      return;
    }
    setStartingId(routine.id);
    try {
      const created = await startWorkoutFromRoutine({ routine, readiness });
      void navigate({ to: '/train/workout/$id', params: { id: created.id } });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
      });
    } finally {
      setStartingId(null);
    }
  };

  const handleStart = (routine: TableRecord<'routines'>, opener: HTMLElement | null) => {
    if (startGuard.intercept(routine, opener)) return;
    startWithReadiness({
      workoutLabel: routine.name,
      opener,
      onStart: (readiness) => startRoutineNow(routine, readiness, opener),
    });
  };

  return (
    <div className="hidden lg:block">
      <Card
        title="My Routines"
        headingLevel={2}
        headerAction={
          <Link
            to="/train/routines"
            className="inline-flex min-h-[44px] items-center rounded-[8px] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
          >
            See all
          </Link>
        }
      >
        <ul className={ROW_LIST}>
          {activeRoutines.map((routine) => (
            <li
              key={routine.id}
              className="flex min-h-[52px] items-center justify-between gap-2 py-1"
            >
              <Link
                to="/train/routines/$id"
                params={{ id: routine.id }}
                className="block min-h-[44px] min-w-0 flex-1 truncate py-2.5 text-[length:var(--text-base)] leading-6 font-semibold text-fg no-underline hover:text-accent-text"
              >
                {routine.name}
              </Link>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={startingId === routine.id}
                onPress={(e) => {
                  handleStart(routine, e.target instanceof HTMLElement ? e.target : null);
                }}
              >
                {startLabelFor(ctx.activeWorkout, routine.id)}
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <StartRoutineSheet
        isOpen={startSheet.open}
        onOpenChange={(open) => {
          setStartSheet((prev) => ({ ...prev, open }));
        }}
        routine={startSheet.routine}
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

      {readinessPrompt}
      {startGuard.dialog}
    </div>
  );
}

/** Desktop right-column "Active Program" summary card (`screens/train.md` lines 58–62). */
export function HubDesktopActiveProgramSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const activeProgram = useActiveProgram();
  const today = todayDay();
  const upNext = useMemo(
    () => resolveUpNext(activeProgram, today, undefined, ctx.completedWorkouts),
    [activeProgram, ctx.completedWorkouts, today],
  );

  if (!activeProgram) return null;

  return (
    <div className="hidden lg:block">
      <Card
        title="Active Program"
        headingLevel={2}
        headerAction={
          <Link
            to="/train/programs/$id"
            params={{ id: activeProgram.id }}
            className="inline-flex min-h-[44px] items-center rounded-[8px] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
          >
            Edit
          </Link>
        }
      >
        <div className="flex flex-col gap-1">
          <span className="text-[length:var(--text-base)] font-bold text-fg">
            {activeProgram.name}
          </span>
          <span className="text-[length:var(--text-sm)] text-fg-muted tabular-nums">
            {formatScheduleLine(activeProgram)}
            {upNext ? ` · Week ${String(upNext.weekNumber)}` : ''}
          </span>
          {activeProgram.deloadEveryWeeks !== null ? (
            <span className="text-[length:var(--text-xs)] text-fg-tertiary">
              Deload: {PROGRAM_COPY.deloadEveryNWeeks(activeProgram.deloadEveryWeeks).toLowerCase()}
            </span>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
