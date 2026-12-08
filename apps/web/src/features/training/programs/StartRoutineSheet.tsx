/**
 * Start-workout gym-fit sheet (PRD PG-8; B6b-1 deliverable 6; `screens/train.md`).
 *
 * Shown ONLY when starting a routine whose exercises do not all fit the active gym:
 * - Lists each unfitting exercise with its `"Needs …"` line.
 * - With 2+ gyms, starts with B6a's `GymSwitcher`; switching writes `activeId` via `writeGyms`
 *   and starts the workout immediately if everything fits the newly chosen gym.
 * - Primary action: `"Adapt for <gym>"` (adapts this session only, stores `gymAdapt`).
 * - Secondary action: `"Start as planned"` (unchanged routine, `gymAdapt: null`).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TableRecord } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { GymSwitcher } from '../components/GymSwitcher';
import { formatNeedsLine } from '../copy';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { PG8_PROGRAM_COPY, type ReadinessScore } from '../progression/copy';
import { adaptRoutineSlotsToGym, findUnfittingRoutineSlots } from './adapt';
import { startWorkoutFromRoutine } from './actions';

export interface StartRoutineSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly routine: TableRecord<'routines'> | null;
  readonly program?: TableRecord<'programs'> | null;
  readonly programDayIndex?: number | null;
  readonly readiness?: ReadinessScore | null;
  readonly isDeload?: boolean;
  readonly opener?: HTMLElement | null;
  readonly onStarted: (workout: TableRecord<'workouts'>) => void;
  readonly onError?: (err: unknown) => void;
}

export function StartRoutineSheet({
  isOpen,
  onOpenChange,
  routine,
  program = null,
  programDayIndex = null,
  readiness = null,
  isDeload = false,
  opener = null,
  onStarted,
  onError,
}: StartRoutineSheetProps) {
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const autoStartTriggeredForGymRef = useRef<string | null>(null);
  const unfittingGymIdRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      unfittingGymIdRef.current = null;
      autoStartTriggeredForGymRef.current = null;
    }
  }, [isOpen]);

  const unfitting = useMemo(() => {
    if (!routine) return [];
    return findUnfittingRoutineSlots(routine.exercises, activeGym, lookup);
  }, [activeGym, lookup, routine]);

  const adaptPreview = useMemo(() => {
    if (!routine) return null;
    return adaptRoutineSlotsToGym(routine.exercises, activeGym, lookup);
  }, [activeGym, lookup, routine]);

  // Track the gym id where the routine did not fit; when the user switches to a gym where
  // every exercise fits, start the workout at once (B6b-1 deliverable 6).
  useEffect(() => {
    if (!isOpen || !routine) return;
    if (unfitting.length > 0) {
      unfittingGymIdRef.current = activeGym.id;
      return;
    }
    if (startingRef.current) return;
    if (unfittingGymIdRef.current === null || activeGym.id === unfittingGymIdRef.current) return;
    if (autoStartTriggeredForGymRef.current === activeGym.id) return;
    autoStartTriggeredForGymRef.current = activeGym.id;
    startingRef.current = true;
    setStarting(true);

    startWorkoutFromRoutine({
      routine,
      program,
      programDayIndex,
      adaptToGym: false,
      gym: activeGym,
      readiness,
      isDeload,
    })
      .then((workout) => {
        if (!mountedRef.current) return;
        onOpenChange(false);
        onStarted(workout);
      })
      .catch((err: unknown) => {
        if (mountedRef.current) onError?.(err);
      })
      .finally(() => {
        startingRef.current = false;
        if (mountedRef.current) setStarting(false);
      });
  }, [
    activeGym,
    isDeload,
    isOpen,
    onError,
    onOpenChange,
    onStarted,
    program,
    programDayIndex,
    readiness,
    routine,
    unfitting.length,
  ]);

  const handleStart = async (adaptToGym: boolean) => {
    if (!routine || starting) return;
    setStarting(true);
    try {
      const workout = await startWorkoutFromRoutine({
        routine,
        program,
        programDayIndex,
        adaptToGym,
        gym: activeGym,
        readiness,
        isDeload,
      });
      onOpenChange(false);
      onStarted(workout);
    } catch (err) {
      onError?.(err);
    } finally {
      setStarting(false);
    }
  };

  const title = PG8_PROGRAM_COPY.startSheetTitle(Math.max(1, unfitting.length), activeGym.name);

  return (
    <Sheet
      isOpen={isOpen && routine !== null}
      onOpenChange={onOpenChange}
      title={title}
      description={routine?.name ?? ''}
      opener={opener}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button
            variant="primary"
            isDisabled={starting}
            onPress={() => {
              void handleStart(true);
            }}
          >
            {PG8_PROGRAM_COPY.adaptForGym(activeGym.name)}
          </Button>
          <Button
            variant="secondary"
            isDisabled={starting}
            onPress={() => {
              void handleStart(false);
            }}
          >
            {PG8_PROGRAM_COPY.startAsPlanned}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <GymSwitcher />

        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {PG8_PROGRAM_COPY.startSheetHelper}
        </p>

        {unfitting.length > 0 ? (
          <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle rounded-[var(--radius-sm)] border border-line-subtle bg-surface-sunken p-0">
            {unfitting.map((item) => {
              const swap = adaptPreview?.swaps.find((s) => s.slotKey === item.slotKey);
              return (
                <li key={item.slotKey} className="flex flex-col gap-0.5 px-3 py-2.5">
                  <span className="text-[length:var(--text-sm)] font-semibold text-fg">
                    {item.exerciseName}
                  </span>
                  <span className="text-[length:var(--text-xs)] text-warning-text">
                    {formatNeedsLine(item.missing)}
                  </span>
                  {swap ? (
                    <span className="text-[length:var(--text-xs)] text-fg-muted">
                      {PG8_PROGRAM_COPY.swapPreviewLine(swap.fromName, swap.toName)}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {adaptPreview && adaptPreview.leftOut.length > 0 ? (
          <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
            {PG8_PROGRAM_COPY.leftOutList(
              activeGym.name,
              adaptPreview.leftOut.map((item) => item.exerciseName),
            )}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
