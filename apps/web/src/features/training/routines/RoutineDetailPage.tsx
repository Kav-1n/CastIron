/**
 * Routine detail / creator route (`/train/routines/$id`, PRD PG-1, PG-7; `screens/train.md` Route 4).
 *
 * - `$id === 'new'` creates a routine.
 * - Live UUID edits the routine.
 * - Unknown or tombstoned UUID renders an accessible not-found state.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { useRecord } from '@/db';
import { Button } from '@/ui/Button';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { pushToast } from '@/ui/Toast';
import { useActiveWorkout } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { startWorkoutFromRoutine } from '../programs/actions';
import { findUnfittingRoutineSlots } from '../programs/adapt';
import { StartRoutineSheet } from '../programs/StartRoutineSheet';
import { PROGRAM_COPY, ROUTINE_COPY, type ReadinessScore } from '../progression/copy';
import { useReadinessStart } from '../progression/useReadinessStart';
import { activeRoutineFolders, useRoutines } from './data';
import { RoutineEditorView } from './RoutineEditorView';

export function RoutineDetailPage() {
  const rawParams: unknown = useParams({ strict: false });
  const id =
    typeof rawParams === 'object' &&
    rawParams !== null &&
    'id' in rawParams &&
    typeof rawParams.id === 'string'
      ? rawParams.id
      : undefined;

  const navigate = useNavigate();
  const isNew = id === 'new';
  const routine = useRecord('routines', isNew || !id ? null : id);
  const allRoutines = useRoutines();
  const activeWorkout = useActiveWorkout();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();

  const [startSheet, setStartSheet] = useState<{
    readonly open: boolean;
    readonly routine: TableRecord<'routines'> | null;
    readonly readiness: ReadinessScore | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, routine: null, readiness: null, opener: null });
  const [starting, setStarting] = useState(false);
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: starting,
  });

  const folders = useMemo(() => activeRoutineFolders(allRoutines ?? []), [allRoutines]);

  const startRoutineNow = async (
    target: TableRecord<'routines'>,
    readiness: ReadinessScore | null,
    opener: HTMLElement | null,
  ) => {
    if (starting) return;
    const unfitting = findUnfittingRoutineSlots(target.exercises, activeGym, lookup);
    if (unfitting.length > 0) {
      setStartSheet({ open: true, routine: target, readiness, opener });
      return;
    }
    setStarting(true);
    try {
      const created = await startWorkoutFromRoutine({ routine: target, readiness });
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

  const handleStart = (target: TableRecord<'routines'>, opener: HTMLElement | null) => {
    if (activeWorkout) {
      void navigate({ to: '/train/workout/$id', params: { id: activeWorkout.id } });
      return;
    }
    startWithReadiness({
      workoutLabel: target.name,
      opener,
      onStart: (readiness) => startRoutineNow(target, readiness, opener),
    });
  };

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <Link
          to="/train/routines"
          className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          <span>Routines</span>
        </Link>
        <h1 className="m-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg">
          {isNew ? ROUTINE_COPY.newRoutine : routine ? routine.name : 'Routine'}
        </h1>
      </header>

      <div className="mx-auto w-full max-w-[840px] p-4 lg:p-6">
        {!isNew && routine === undefined ? (
          <div className="flex flex-col gap-4">
            <LoadingSkeleton className="h-32 w-full" label="Loading routine" />
            <LoadingSkeleton lines={4} label="Loading exercises" />
          </div>
        ) : !isNew && (!routine || routine.deleted) ? (
          <EmptyState
            title={ROUTINE_COPY.notFoundTitle}
            description={ROUTINE_COPY.notFoundDescription}
            action={
              <Button
                variant="secondary"
                onPress={() => {
                  void navigate({ to: '/train/routines' });
                }}
              >
                Back to routines
              </Button>
            }
          />
        ) : (
          <RoutineEditorView
            existing={isNew ? null : (routine ?? null)}
            existingFolders={folders}
            activeWorkoutId={activeWorkout?.id ?? null}
            onSaved={(saved) => {
              if (isNew) {
                void navigate({
                  to: '/train/routines/$id',
                  params: { id: saved.id },
                  replace: true,
                });
              }
            }}
            onStart={(r, opener) => {
              handleStart(r, opener);
            }}
            onResume={(wid) => {
              void navigate({ to: '/train/workout/$id', params: { id: wid } });
            }}
            onCancel={() => {
              void navigate({ to: '/train/routines' });
            }}
          />
        )}
      </div>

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
    </div>
  );
}
