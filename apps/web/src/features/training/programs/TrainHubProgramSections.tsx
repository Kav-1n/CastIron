/**
 * Program, Routine, Up next, Skip day, and PG-8 Equipment Notice sections for `/train` hub
 * (PRD PG-1, PG-2, PG-3, PG-8, WB-1; `screens/train.md` Route 1; B6b-1 deliverables 4 & 6).
 *
 * Imports only types from `../hub/sections` so there is zero runtime import cycle.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Calendar, Play, Plus, SkipForward } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { todayDay } from '@/lib/dates';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { announcePolite, pushToast } from '@/ui/Toast';
import { startEmptyWorkout } from '../actions';
import { GymSwitcher } from '../components/GymSwitcher';
import { useAllExercises } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import type { TrainHubSectionContext } from '../hub/sections';
import { PROGRAM_COPY, type ReadinessScore } from '../progression/copy';
import { ReadinessPromptSheet } from '../progression/ReadinessPromptSheet';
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
  const settings = useSettings();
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
  const [readinessPrompt, setReadinessPrompt] = useState<{
    readonly open: boolean;
    readonly mode: 'scheduled' | 'empty';
    readonly workoutLabel: string | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, mode: 'empty', workoutLabel: null, opener: null });

  const routinesById = useMemo(() => new Map((routines ?? []).map((r) => [r.id, r])), [routines]);

  const upNext = useMemo(
    () => resolveUpNext(activeProgram, today, undefined, ctx.completedWorkouts),
    [activeProgram, ctx.completedWorkouts, today],
  );

  // When a workout is already active, `PrimaryActionSection` renders the Resume banner instead.
  if (ctx.activeWorkout) {
    return activeProgram ? (
      <ProgramEquipmentNotice program={activeProgram} routinesById={routinesById} />
    ) : null;
  }

  const nextRoutine = upNext ? (routinesById.get(upNext.routineId) ?? null) : null;

  const startScheduledNow = async (
    readiness: ReadinessScore | null,
    opener: HTMLElement | null,
  ) => {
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
  };

  const handleStartScheduled = (opener: HTMLElement | null) => {
    if (!upNext || !nextRoutine || starting) return;
    if (settings.training.readinessPrompt) {
      setReadinessPrompt({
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

  const handleStartEmpty = async (opener: HTMLElement | null) => {
    if (starting) return;
    if (settings.training.readinessPrompt) {
      setReadinessPrompt({
        open: true,
        mode: 'empty',
        workoutLabel: 'Empty workout',
        opener,
      });
      return;
    }
    setStarting(true);
    try {
      await ctx.onStartEmpty();
    } finally {
      setStarting(false);
    }
  };

  const startEmptyWithReadiness = async (readiness: ReadinessScore | null) => {
    setStarting(true);
    try {
      const created = await startEmptyWorkout({ readiness });
      void navigate({ to: '/train/workout/$id', params: { id: created.id } });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not start workout.',
      });
    } finally {
      setStarting(false);
    }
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
            <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
              Week {upNext.weekNumber}
            </span>
          }
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[length:var(--text-lg)] font-semibold text-fg">
                {nextRoutine.name}
              </span>
              {exercisePreview ? (
                <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{exercisePreview}</p>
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
            void handleStartEmpty(e.target instanceof HTMLElement ? e.target : null);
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

        <ReadinessPromptSheet
          isOpen={readinessPrompt.open}
          onOpenChange={(open) => {
            setReadinessPrompt((prev) => ({ ...prev, open }));
          }}
          workoutLabel={readinessPrompt.workoutLabel}
          opener={readinessPrompt.opener}
          isBusy={starting}
          onSelect={async (score) => {
            const mode = readinessPrompt.mode;
            const opener = readinessPrompt.opener;
            setReadinessPrompt((prev) => ({ ...prev, open: false }));
            if (mode === 'scheduled') {
              await startScheduledNow(score, opener);
            } else {
              await startEmptyWithReadiness(score);
            }
          }}
        />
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
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[var(--radius-md)] bg-accent px-4 text-[length:var(--text-base)] font-semibold text-fg-on-accent no-underline hover:bg-accent-hover"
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
                void handleStartEmpty(e.target instanceof HTMLElement ? e.target : null);
              }}
            >
              Start empty workout
            </Button>
            <GymSwitcher />
          </div>
        </div>
      </Card>

      <ReadinessPromptSheet
        isOpen={readinessPrompt.open}
        onOpenChange={(open) => {
          setReadinessPrompt((prev) => ({ ...prev, open }));
        }}
        workoutLabel={readinessPrompt.workoutLabel}
        opener={readinessPrompt.opener}
        isBusy={starting}
        onSelect={async (score) => {
          setReadinessPrompt((prev) => ({ ...prev, open: false }));
          await startEmptyWithReadiness(score);
        }}
      />
    </>
  );
}

/** Desktop left-column "My Routines" quick-start card (`screens/train.md` lines 57–62). */
export function HubDesktopRoutinesSection({ ctx }: { readonly ctx: TrainHubSectionContext }) {
  const navigate = useNavigate();
  const settings = useSettings();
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
  const [readinessState, setReadinessState] = useState<{
    readonly open: boolean;
    readonly routine: TableRecord<'routines'> | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, routine: null, opener: null });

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
    if (ctx.activeWorkout) {
      ctx.onResume(ctx.activeWorkout.id);
      return;
    }
    if (settings.training.readinessPrompt) {
      setReadinessState({ open: true, routine, opener });
      return;
    }
    void startRoutineNow(routine, null, opener);
  };

  return (
    <div className="hidden lg:block">
      <Card
        title="My Routines"
        headingLevel={2}
        headerAction={
          <Link
            to="/train/routines"
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
          >
            See all
          </Link>
        }
      >
        <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle p-0">
          {activeRoutines.map((routine) => (
            <li key={routine.id} className="flex items-center justify-between gap-2 py-2">
              <Link
                to="/train/routines/$id"
                params={{ id: routine.id }}
                className="min-w-0 flex-1 truncate text-[length:var(--text-sm)] font-medium text-fg no-underline hover:text-accent-text"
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
                {ctx.activeWorkout ? 'Resume' : 'Start'}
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

      <ReadinessPromptSheet
        isOpen={readinessState.open}
        onOpenChange={(open) => {
          setReadinessState((prev) => ({ ...prev, open }));
        }}
        workoutLabel={readinessState.routine?.name ?? null}
        opener={readinessState.opener}
        isBusy={startingId !== null}
        onSelect={async (score) => {
          const targetRoutine = readinessState.routine;
          const opener = readinessState.opener;
          setReadinessState((prev) => ({ ...prev, open: false }));
          if (targetRoutine) {
            await startRoutineNow(targetRoutine, score, opener);
          }
        }}
      />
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
            className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
          >
            Edit
          </Link>
        }
      >
        <div className="flex flex-col gap-1">
          <span className="text-[length:var(--text-base)] font-semibold text-fg">
            {activeProgram.name}
          </span>
          <span className="text-[length:var(--text-sm)] text-fg-muted">
            {formatScheduleLine(activeProgram)}
            {upNext ? ` · Week ${String(upNext.weekNumber)}` : ''}
          </span>
          {activeProgram.deloadEveryWeeks !== null ? (
            <span className="text-[length:var(--text-xs)] text-fg-muted">
              Deload: {PROGRAM_COPY.deloadEveryNWeeks(activeProgram.deloadEveryWeeks).toLowerCase()}
            </span>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
