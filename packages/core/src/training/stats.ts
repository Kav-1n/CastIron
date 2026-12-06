import { e1rm, type LiftSet } from './e1rm.ts';

export interface HistorySet extends LiftSet {
  exerciseId: string;
  completedAt: number;
}

/** Completed work only. The caller supplies system load for bodyweight lifts. */
export function exerciseStats(sets: readonly HistorySet[], exerciseId: string) {
  let maxLoadKg: number | null = null;
  let maxE1rmKg: number | null = null;
  let maxSetVolumeKg: number | null = null;
  let lastCompletedAt: number | null = null;
  const repsAtLoad = new Map<number, number>();
  const loadAtReps = new Map<number, number>();
  for (const set of sets) {
    const { loadKg, reps, completedAt, kind } = set;
    if (set.exerciseId !== exerciseId || kind === 'warmup' || !Number.isFinite(completedAt))
      continue;
    lastCompletedAt = Math.max(lastCompletedAt ?? completedAt, completedAt);
    if (
      loadKg == null ||
      !Number.isFinite(loadKg) ||
      loadKg <= 0 ||
      reps == null ||
      !Number.isSafeInteger(reps) ||
      reps < 1
    )
      continue;
    maxLoadKg = Math.max(maxLoadKg ?? 0, loadKg);
    const estimate = e1rm(set);
    if (estimate !== null) maxE1rmKg = Math.max(maxE1rmKg ?? 0, estimate);
    const volume = loadKg * reps;
    if (Number.isFinite(volume)) maxSetVolumeKg = Math.max(maxSetVolumeKg ?? 0, volume);
    repsAtLoad.set(loadKg, Math.max(repsAtLoad.get(loadKg) ?? 0, reps));
    loadAtReps.set(reps, Math.max(loadAtReps.get(reps) ?? 0, loadKg));
  }
  return {
    maxLoadKg,
    maxE1rmKg,
    maxSetVolumeKg,
    lastCompletedAt,
    repsAtLoad: [...repsAtLoad]
      .sort(([a], [b]) => a - b)
      .map(([loadKg, reps]) => ({ loadKg, reps })),
    loadAtReps: [...loadAtReps]
      .sort(([a], [b]) => a - b)
      .map(([reps, loadKg]) => ({ reps, loadKg })),
  };
}

/** Personal records established in a workout relative to history preceding it. */
export function workoutPrs(sets: readonly HistorySet[], previousSets: readonly HistorySet[]) {
  const improves = (current: number | null, previous: number | null) =>
    current !== null && (previous === null || current > previous);
  return [...new Set(sets.map((set) => set.exerciseId))].flatMap((exerciseId) => {
    const current = exerciseStats(sets, exerciseId);
    const previous = exerciseStats(previousSets, exerciseId);
    const oldLoads = new Map(previous.loadAtReps.map(({ reps, loadKg }) => [reps, loadKg]));
    const loadAtReps = current.loadAtReps.filter(({ reps, loadKg }) =>
      improves(loadKg, oldLoads.get(reps) ?? null),
    );
    const e1rmKg = improves(current.maxE1rmKg, previous.maxE1rmKg) ? current.maxE1rmKg : null;
    const volumeKg = improves(current.maxSetVolumeKg, previous.maxSetVolumeKg)
      ? current.maxSetVolumeKg
      : null;
    return loadAtReps.length || e1rmKg !== null || volumeKg !== null
      ? [{ exerciseId, loadAtReps, e1rmKg, volumeKg }]
      : [];
  });
}

export function workoutStats(input: {
  startedAt: number;
  endedAt: number;
  sets: readonly HistorySet[];
}) {
  const { startedAt, endedAt, sets } = input;
  const durationSec = (endedAt - startedAt) / 1000;
  if (!Number.isFinite(durationSec) || durationSec < 0) return null;
  const completed = sets.filter((set) => Number.isFinite(set.completedAt));
  let workingSetCount = 0;
  let volumeKg = 0;
  for (const set of completed) {
    if (set.kind === 'warmup') continue;
    workingSetCount++;
    if (
      set.loadKg != null &&
      Number.isFinite(set.loadKg) &&
      set.loadKg > 0 &&
      set.reps != null &&
      Number.isSafeInteger(set.reps) &&
      set.reps > 0
    )
      volumeKg += set.loadKg * set.reps;
  }
  return {
    durationSec,
    setCount: completed.length,
    workingSetCount,
    volumeKg: Number.isFinite(volumeKg) ? volumeKg : null,
  };
}
