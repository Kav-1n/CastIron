/**
 * Live hooks, queries, volume preview helpers, and folder/routine actions for Routines & Programs
 * (PRD PG-1, PG-2, PG-3, PG-7; B6b-1 deliverables 1–4).
 *
 * Uses separate single-store reads (K25), writes only through `@/db`, and delegates weekly/session
 * hard-set volume math to `@castiron/core/training` (`weeklyVolume`, `VOLUME_RULE`).
 */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Muscle, RoutineExercise, TableRecord } from '@castiron/core/schema';
import { weeklyVolume, type MuscleSet } from '@castiron/core/training';
import { listAll, put, putMany, type PutInput, type WriteOp } from '@/db';
import { addDays } from '@/lib/dates';
import type { ExerciseRecord } from '../data';
import { validateRoutineSizeGuard } from './sizeGuard';

// ----------------------------------------------------------------------------------------------------------
// Live hooks for routines & programs
// ----------------------------------------------------------------------------------------------------------

/** Live list of all live routines, sorted alphabetically by name. */
export function useRoutines(): readonly TableRecord<'routines'>[] | undefined {
  const rows = useLiveQuery(() => listAll('routines'), []);
  return useMemo(() => {
    if (rows === undefined) return undefined;
    return [...rows]
      .filter((r) => !r.deleted)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }, [rows]);
}

/** Live list of all live programs, active first, then newest `startDay`. */
export function usePrograms(): readonly TableRecord<'programs'>[] | undefined {
  const rows = useLiveQuery(() => listAll('programs'), []);
  return useMemo(() => {
    if (rows === undefined) return undefined;
    return [...rows]
      .filter((p) => !p.deleted)
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) ||
          b.startDay.localeCompare(a.startDay) ||
          b.hlc.localeCompare(a.hlc) ||
          b.id.localeCompare(a.id),
      );
  }, [rows]);
}

/** Live currently active program (tie-broken by startDay, hlc, id descending, matching B4a targets). */
export function useActiveProgram(): TableRecord<'programs'> | null | undefined {
  const programs = usePrograms();
  return useMemo(() => {
    if (programs === undefined) return undefined;
    return programs.find((p) => p.active) ?? null;
  }, [programs]);
}

/** Async reader for the currently active program outside React. */
export async function getActiveProgram(): Promise<TableRecord<'programs'> | null> {
  const all = await listAll('programs');
  const active = all
    .filter((p) => !p.deleted && p.active)
    .sort(
      (a, b) =>
        b.startDay.localeCompare(a.startDay) ||
        b.hlc.localeCompare(a.hlc) ||
        b.id.localeCompare(a.id),
    );
  return active[0] ?? null;
}

/** Returns sorted unique non-empty folder names across active (non-archived) routines. */
export function activeRoutineFolders(routines: readonly TableRecord<'routines'>[]): string[] {
  const folders = new Set<string>();
  for (const r of routines) {
    if (!r.deleted && !r.archived && r.folder.trim().length > 0) {
      folders.add(r.folder.trim());
    }
  }
  return [...folders].sort((a, b) => a.localeCompare(b));
}

// ----------------------------------------------------------------------------------------------------------
// Routine mutations (archive, duplicate, move folder, rename folder — all with Undo)
// ----------------------------------------------------------------------------------------------------------

export function routineToPutInput(routine: TableRecord<'routines'>): PutInput<'routines'> {
  return {
    id: routine.id,
    name: routine.name,
    folder: routine.folder,
    notes: routine.notes,
    archived: routine.archived,
    exercises: routine.exercises,
  };
}

/** Sets `archived: true` (or `false`) on a routine and returns an `undo()` callback. */
export async function setRoutineArchived(
  routine: TableRecord<'routines'>,
  archived: boolean,
): Promise<{
  readonly updated: TableRecord<'routines'>;
  readonly undo: () => Promise<TableRecord<'routines'>>;
}> {
  const prev = routineToPutInput(routine);
  const updated = await put('routines', { ...prev, archived });
  return {
    updated,
    undo: () => put('routines', prev),
  };
}

/** Duplicates a routine with a fresh routine UUID and fresh slot UUIDs, validating K17 size first. */
export async function duplicateRoutine(
  routine: TableRecord<'routines'>,
): Promise<TableRecord<'routines'>> {
  const baseName = `${routine.name} (copy)`.slice(0, 200);
  const nextExercises: RoutineExercise[] = routine.exercises.map((slot) => ({
    ...slot,
    key: crypto.randomUUID(),
    sets: slot.sets.map((s) => ({ ...s })),
  }));
  const candidate: PutInput<'routines'> = {
    id: crypto.randomUUID(),
    name: baseName,
    folder: routine.folder,
    notes: routine.notes,
    archived: false,
    exercises: nextExercises,
  };
  const guard = validateRoutineSizeGuard(candidate);
  if (!guard.ok) {
    throw new Error(guard.reason);
  }
  return put('routines', candidate);
}

/** Moves a routine to `folder` (`''` for ungrouped) in one write with Undo. */
export async function moveRoutineToFolder(
  routine: TableRecord<'routines'>,
  folder: string,
): Promise<{
  readonly updated: TableRecord<'routines'>;
  readonly undo: () => Promise<TableRecord<'routines'>>;
}> {
  const prev = routineToPutInput(routine);
  const nextFolder = folder.trim().slice(0, 200);
  const next: PutInput<'routines'> = { ...prev, folder: nextFolder };
  const guard = validateRoutineSizeGuard(next);
  if (!guard.ok) {
    throw new Error(guard.reason);
  }
  const updated = await put('routines', next);
  return {
    updated,
    undo: () => put('routines', prev),
  };
}

/**
 * Renames a folder across all live routines in that folder in ONE `putMany`,
 * returning an `undo()` callback that restores all previous routine records in ONE `putMany`.
 */
export async function renameRoutineFolder(
  routines: readonly TableRecord<'routines'>[],
  fromFolder: string,
  toFolder: string,
): Promise<{
  readonly count: number;
  readonly undo: () => Promise<void>;
}> {
  const trimmedTo = toFolder.trim().slice(0, 200);
  const targets = routines.filter((r) => !r.deleted && r.folder === fromFolder);
  if (targets.length === 0 || fromFolder === trimmedTo) {
    return {
      count: 0,
      undo: () => Promise.resolve(),
    };
  }

  const nextInputs: PutInput<'routines'>[] = [];
  const prevInputs: PutInput<'routines'>[] = [];
  for (const r of targets) {
    const prev = routineToPutInput(r);
    const next: PutInput<'routines'> = { ...prev, folder: trimmedTo };
    const guard = validateRoutineSizeGuard(next);
    if (!guard.ok) {
      throw new Error(guard.reason);
    }
    prevInputs.push(prev);
    nextInputs.push(next);
  }

  const ops: WriteOp[] = nextInputs.map((record) => ({ op: 'put', table: 'routines', record }));
  await putMany(ops);

  return {
    count: targets.length,
    undo: async () => {
      const undoOps: WriteOp[] = prevInputs.map((record) => ({
        op: 'put',
        table: 'routines',
        record,
      }));
      await putMany(undoOps);
    },
  };
}

// ----------------------------------------------------------------------------------------------------------
// Session & Weekly muscle volume preview via core `weeklyVolume`
// ----------------------------------------------------------------------------------------------------------

const PREVIEW_WEEK_START = '2026-12-07'; // Monday
const PREVIEW_AS_OF_MS = Date.UTC(2026, 11, 14, 0, 0, 0);

/**
 * Computes hard sets per muscle for a single routine using core `weeklyVolume` (fractional
 * secondary credit via `VOLUME_RULE.secondaryShare`, excluding warm-ups and easy RIR > 4).
 */
export function computeRoutineMuscleVolume(
  slots: readonly RoutineExercise[],
  exercisesById: ReadonlyMap<string, ExerciseRecord>,
): Partial<Record<Muscle, number>> {
  const muscleSets: MuscleSet[] = [];
  for (const slot of slots) {
    const ex = exercisesById.get(slot.exerciseId);
    if (!ex) continue;
    for (const ps of slot.sets) {
      muscleSets.push({
        day: PREVIEW_WEEK_START,
        completedAt: PREVIEW_AS_OF_MS - 1000,
        kind: ps.kind,
        rir: ps.rir,
        rpe: null,
        primary: ex.primaryMuscles,
        secondary: ex.secondaryMuscles,
      });
    }
  }
  return weeklyVolume(muscleSets, PREVIEW_WEEK_START, PREVIEW_AS_OF_MS) ?? {};
}

/**
 * Computes expected weekly hard sets per muscle across a program's weekly schedule using core `weeklyVolume`.
 * For `weekdays`, maps each scheduled weekday to the routine that runs on it in a standard week;
 * for `rotation`, sums one full pass of the routines (capped at 7 days in a representative week).
 */
export function computeProgramWeeklyVolume(
  routineSlotsList: readonly (readonly RoutineExercise[])[],
  sessionsPerWeek: number,
  exercisesById: ReadonlyMap<string, ExerciseRecord>,
): Partial<Record<Muscle, number>> {
  if (routineSlotsList.length === 0 || sessionsPerWeek <= 0) return {};
  const count = Math.min(7, Math.max(1, sessionsPerWeek));
  const muscleSets: MuscleSet[] = [];
  for (let i = 0; i < count; i += 1) {
    const slots = routineSlotsList[i % routineSlotsList.length] ?? [];
    const day = addDays(PREVIEW_WEEK_START, i);
    for (const slot of slots) {
      const ex = exercisesById.get(slot.exerciseId);
      if (!ex) continue;
      for (const ps of slot.sets) {
        muscleSets.push({
          day,
          completedAt: PREVIEW_AS_OF_MS - 1000,
          kind: ps.kind,
          rir: ps.rir,
          rpe: null,
          primary: ex.primaryMuscles,
          secondary: ex.secondaryMuscles,
        });
      }
    }
  }
  return weeklyVolume(muscleSets, PREVIEW_WEEK_START, PREVIEW_AS_OF_MS) ?? {};
}
