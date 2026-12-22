/**
 * Feature-specific queries and live hooks for Training (`apps/web/src/features/training/data.ts`).
 *
 * Follows `_feature-common.md` §2:
 * - Reads only through `@/db` public API and `useLiveQuery` (never imports `dexie`).
 * - Separate single-store reads in parallel on hot paths (KNOWN_ISSUES K25).
 * - Every training query joins sets to their workout and counts only live sets of `completed`
 *   workouts (plus the open workout in the logger). Sets whose workout is missing, deleted or
 *   discarded are ignored.
 */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  toKg,
  type Anchor,
  type Apparatus,
  type Day,
  type Equipment,
  type ExerciseId,
  type LoadType,
  type MassUnit,
  type MovementPattern,
  type Muscle,
  type RestClass,
  type TableRecord,
  type TrackingMode,
} from '@castiron/core/schema';
import { weightTrend } from '@castiron/core/body';
import { kgToLb, roundToStep } from '@castiron/core/units';
import {
  getCatalogExercise,
  getRecord,
  getRecords,
  isReadOnlyRecord,
  listAll,
  listByIndex,
  listCatalogExercises,
  useByIndex,
  useCatalogExercises,
  useCatalogStatus,
  type CatalogExerciseRow,
} from '@/db';
import type { ExerciseInfo } from './strength';

/** Unified exercise representation across catalog (`fx:*`) and custom (`custom:<uuid>`) exercises. */
export interface ExerciseRecord {
  readonly id: ExerciseId;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly equipment: Equipment;
  readonly loadType: LoadType;
  readonly trackingMode: TrackingMode;
  readonly movementPattern: MovementPattern | null;
  readonly primaryMuscles: readonly Muscle[];
  readonly secondaryMuscles: readonly Muscle[];
  readonly unilateral: boolean;
  readonly anchor: Anchor | null;
  readonly kx: number | null;
  readonly restClass: RestClass;
  readonly defaultIncrement: { readonly kg: number; readonly lb: number };
  readonly bodyweightFraction: number;
  readonly instructions: readonly string[];
  readonly level: string | null;
  readonly mechanic: string | null;
  readonly force: string | null;
  /** Fixed apparatus required (`[]` when absent in pre-B2b catalog bundles or custom exercises). */
  readonly needs: readonly Apparatus[];
  readonly isCustom: boolean;
  readonly archived: boolean;
  readonly customRecordId: string | null;
  readonly readOnly: boolean;
}

const CUSTOM_PREFIX = 'custom:';

export function customRecordIdFromExerciseId(exerciseId: string): string | null {
  return exerciseId.startsWith(CUSTOM_PREFIX) ? exerciseId.slice(CUSTOM_PREFIX.length) : null;
}

export function catalogRowToExercise(row: CatalogExerciseRow): ExerciseRecord {
  const maybeNeeds = (row as { readonly needs?: readonly Apparatus[] }).needs;
  return {
    id: row.id,
    name: row.name,
    aliases: row.aliases,
    equipment: row.equipment,
    loadType: row.loadType,
    trackingMode: row.trackingMode,
    movementPattern: row.movementPattern,
    primaryMuscles: row.primaryMuscles,
    secondaryMuscles: row.secondaryMuscles,
    unilateral: row.unilateral,
    anchor: row.anchor,
    kx: row.kx,
    restClass: row.restClass,
    defaultIncrement: row.defaultIncrement,
    bodyweightFraction: row.bodyweightFraction,
    instructions: row.instructions,
    level: row.level,
    mechanic: row.mechanic,
    force: row.force,
    needs: Array.isArray(maybeNeeds) ? maybeNeeds : [],
    isCustom: false,
    archived: false,
    customRecordId: null,
    readOnly: false,
  };
}

export function customRowToExercise(row: TableRecord<'customExercises'>): ExerciseRecord {
  const incKg =
    row.increment !== null
      ? row.increment.unit === 'kg'
        ? row.increment.value
        : toKg(row.increment)
      : 2.5;
  const incLb =
    row.increment !== null
      ? row.increment.unit === 'lb'
        ? row.increment.value
        : roundToStep(kgToLb(row.increment.value), 0.5)
      : 5;

  return {
    id: `${CUSTOM_PREFIX}${row.id}`,
    name: row.name,
    aliases: row.aliases,
    equipment: row.equipment,
    loadType: row.loadType,
    trackingMode: row.trackingMode,
    movementPattern: null,
    primaryMuscles: row.muscles.primary,
    secondaryMuscles: row.muscles.secondary,
    unilateral: row.unilateral,
    anchor: null,
    kx: null,
    restClass: row.restClass,
    defaultIncrement: { kg: incKg, lb: incLb },
    bodyweightFraction: row.bodyweightFraction,
    instructions: [],
    level: null,
    mechanic: null,
    force: null,
    needs: [],
    isCustom: true,
    archived: row.archived,
    customRecordId: row.id,
    readOnly: isReadOnlyRecord('customExercises', row),
  };
}

export function exerciseToInfo(ex: ExerciseRecord): ExerciseInfo {
  return {
    anchor: ex.anchor,
    kx: ex.kx,
    bodyweightFraction: ex.bodyweightFraction,
    equipment: ex.equipment,
    loadType: ex.loadType,
    unilateral: ex.unilateral,
  };
}

/** Resolves the exercise's default increment in the requested mass unit, honoring `exercisePrefs.increment`. */
export function resolveExerciseIncrement(
  exercise: Pick<ExerciseRecord, 'defaultIncrement'> | null | undefined,
  pref: Pick<TableRecord<'exercisePrefs'>, 'increment'> | null | undefined,
  unit: MassUnit,
): number {
  if (pref?.increment != null) {
    if (pref.increment.unit === unit) return pref.increment.value;
    const kg = toKg(pref.increment);
    return unit === 'kg' ? kg : roundToStep(kgToLb(kg), 0.5);
  }
  const fromCatalog = exercise?.defaultIncrement[unit];
  if (fromCatalog !== undefined && fromCatalog > 0) return fromCatalog;
  return unit === 'kg' ? 2.5 : 5;
}

// ----------------------------------------------------------------------------------------------------------
// Active workouts & workout queries
// ----------------------------------------------------------------------------------------------------------

/** Lists all live `status: 'active'` workouts sorted newest `startedAt` first. */
export async function listActiveWorkouts(): Promise<TableRecord<'workouts'>[]> {
  const rows = await listByIndex('workouts', 'status', { equals: 'active' });
  return [...rows].sort((a, b) => b.startedAt - a.startedAt);
}

/** Live hook returning all active workouts sorted by `startedAt` descending (`undefined` while loading). */
export function useActiveWorkouts(): readonly TableRecord<'workouts'>[] | undefined {
  const rows = useByIndex('workouts', 'status', { equals: 'active' });
  return useMemo(() => {
    if (rows === undefined) return undefined;
    return [...rows].sort((a, b) => b.startedAt - a.startedAt);
  }, [rows]);
}

/**
 * Returns the most recently started (`startedAt`) workout with `status: 'active'`, whichever device
 * started it, `null` when none is active, or `undefined` while loading.
 *
 * Exported from `features/training/index.ts` (used by B8 so app updates never reload during a workout).
 */
export function useActiveWorkout(): TableRecord<'workouts'> | null | undefined {
  const all = useActiveWorkouts();
  if (all === undefined) return undefined;
  return all[0] ?? null;
}

/** Live hook returning all live `completed` workouts sorted newest `startedAt` first. */
export function useCompletedWorkouts(): readonly TableRecord<'workouts'>[] | undefined {
  const rows = useByIndex('workouts', 'status', { equals: 'completed' });
  return useMemo(() => {
    if (rows === undefined) return undefined;
    return [...rows].sort((a, b) => b.startedAt - a.startedAt);
  }, [rows]);
}

/** Live sets belonging to a workout, ordered by `order` ascending. */
export function useWorkoutSets(
  workoutId: string | null | undefined,
): readonly TableRecord<'sets'>[] | undefined {
  const rows = useLiveQuery(async () => {
    if (workoutId == null) return [];
    const sets = await listByIndex('sets', 'workoutId', { equals: workoutId });
    return sets.sort((a, b) => a.order - b.order);
  }, [workoutId]);
  return rows;
}

// ----------------------------------------------------------------------------------------------------------
// Exercise resolution (`useExercise`, `exerciseName`, library lists)
// ----------------------------------------------------------------------------------------------------------

/**
 * Humanizes an unresolved catalog id such as `fx:Barbell_Bench_Press_-_Medium_Grip`
 * into `Barbell Bench Press - Medium Grip` (B6a fix round, item 9).
 */
export function humanizeExerciseId(id: string): string {
  const stripped = id.startsWith('fx:') ? id.slice(3) : id;
  return stripped.replace(/_/g, ' ').trim() || id;
}

/** Reads one exercise (catalog or custom, including archived custom) outside React. */
export async function getExerciseById(id: string): Promise<ExerciseRecord | null> {
  const customId = customRecordIdFromExerciseId(id);
  if (customId !== null) {
    const row = await getRecord('customExercises', customId);
    return row ? customRowToExercise(row) : null;
  }
  const catalogRow = await getCatalogExercise(id);
  return catalogRow ? catalogRowToExercise(catalogRow) : null;
}

/**
 * Resolves the display name of any catalog (`fx:*`) or custom (`custom:<uuid>`) exercise,
 * including archived custom exercises. Returns `null` if not found.
 */
export async function exerciseName(id: string): Promise<string | null> {
  const ex = await getExerciseById(id);
  return ex ? ex.name : null;
}

export interface UseExerciseResult {
  readonly exercise: ExerciseRecord | null;
  readonly loading: boolean;
  readonly notFound: boolean;
}

/**
 * Live hook resolving a catalog (`fx:*`) or custom (`custom:<uuid>`) exercise by id.
 * An archived custom exercise resolves with `archived: true`.
 * While the catalog is still loading and a catalog id is not yet present, `loading` stays `true`
 * so screens render a skeleton before showing "Exercise not found".
 */
export function useExercise(id: string | null | undefined): UseExerciseResult {
  const catalogStatus = useCatalogStatus();
  const resolved = useLiveQuery(async (): Promise<ExerciseRecord | null> => {
    if (!id) return null;
    return getExerciseById(id);
  }, [id, catalogStatus.status]);

  if (!id) {
    return { exercise: null, loading: false, notFound: true };
  }
  if (resolved === undefined) {
    return { exercise: null, loading: true, notFound: false };
  }
  if (resolved === null && !id.startsWith(CUSTOM_PREFIX) && catalogStatus.status === 'loading') {
    return { exercise: null, loading: true, notFound: false };
  }
  return {
    exercise: resolved,
    loading: false,
    notFound: resolved === null,
  };
}

/** Live hook returning all catalog + live custom exercises (each store read in its own transaction, K25). */
export function useAllExercises(): {
  readonly exercises: readonly ExerciseRecord[];
  readonly byId: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly loading: boolean;
} {
  // One read per catalog version, shared with the other catalog lists (PERF-K96d).
  const catalog = useCatalogExercises();
  const custom = useLiveQuery(() => listAll('customExercises'), []);

  return useMemo(() => {
    const loading = catalog === undefined || custom === undefined;
    const exercises: ExerciseRecord[] = [];
    const byId = new Map<ExerciseId, ExerciseRecord>();
    for (const row of catalog ?? []) {
      const ex = catalogRowToExercise(row);
      exercises.push(ex);
      byId.set(ex.id, ex);
    }
    for (const row of custom ?? []) {
      const ex = customRowToExercise(row);
      exercises.push(ex);
      byId.set(ex.id, ex);
    }
    return { exercises, byId, loading };
  }, [catalog, custom]);
}

/** Reads every catalog + custom exercise outside React (separate transactions per store, K25). */
export async function listAllExercises(): Promise<ExerciseRecord[]> {
  const [catalog, custom] = await Promise.all([listCatalogExercises(), listAll('customExercises')]);
  return [...catalog.map(catalogRowToExercise), ...custom.map(customRowToExercise)];
}

// ----------------------------------------------------------------------------------------------------------
// Exercise preferences (logical key `exerciseId`)
// ----------------------------------------------------------------------------------------------------------

function pickPrefWinner(
  rows: readonly TableRecord<'exercisePrefs'>[],
): TableRecord<'exercisePrefs'> | null {
  let winner: TableRecord<'exercisePrefs'> | null = null;
  for (const row of rows) {
    if (row.deleted) continue;
    if (winner === null || row.hlc > winner.hlc || (row.hlc === winner.hlc && row.id > winner.id)) {
      winner = row;
    }
  }
  return winner;
}

/** Live exercise preference for one `exerciseId` (dedupe winner by HLC, §4.10). */
export function useExercisePref(
  exerciseId: string | null | undefined,
): TableRecord<'exercisePrefs'> | null | undefined {
  return useLiveQuery(async () => {
    if (!exerciseId) return null;
    const rows = await listByIndex('exercisePrefs', 'exerciseId', { equals: exerciseId });
    return pickPrefWinner(rows);
  }, [exerciseId]);
}

/** Live map of all exercise preferences keyed by `exerciseId`. */
export function useExercisePrefsMap(): ReadonlyMap<ExerciseId, TableRecord<'exercisePrefs'>> {
  const rows = useLiveQuery(() => listAll('exercisePrefs'), []);
  return useMemo(() => {
    const map = new Map<ExerciseId, TableRecord<'exercisePrefs'>>();
    for (const row of rows ?? []) {
      if (row.deleted) continue;
      const prev = map.get(row.exerciseId);
      if (prev === undefined || row.hlc > prev.hlc || (row.hlc === prev.hlc && row.id > prev.id)) {
        map.set(row.exerciseId, row);
      }
    }
    return map;
  }, [rows]);
}

// ----------------------------------------------------------------------------------------------------------
// Previous session sets (on demand via `[exerciseId+completedAt]`, ARCHITECTURE §6)
// ----------------------------------------------------------------------------------------------------------

/**
 * Fetches the completed sets of `exerciseId` from the most recent `completed` workout containing it,
 * excluding `excludeWorkoutId` (for example the active workout) and — when `beforeStartedAt` is
 * supplied (such as when editing a past workout) — strictly considering sessions started before
 * `beforeStartedAt` (B6a fix round, item 12).
 *
 * Uses the `[exerciseId+completedAt]` index in reverse order, joining `workouts` in a separate
 * transaction (K25) so deleted, discarded and active workouts are strictly excluded.
 */
export async function getLastSessionSets(
  exerciseId: string,
  excludeWorkoutId?: string,
  beforeStartedAt?: number,
): Promise<TableRecord<'sets'>[]> {
  const findBestFromSets = async (
    setRows: readonly TableRecord<'sets'>[],
  ): Promise<string | null> => {
    const uniqueWorkoutIds = [
      ...new Set(setRows.map((s) => s.workoutId).filter((wid) => wid !== excludeWorkoutId)),
    ];
    if (uniqueWorkoutIds.length === 0) return null;

    const workoutRows = await getRecords('workouts', uniqueWorkoutIds);
    let bestWorkoutId: string | null = null;
    let bestTime = -1;
    for (const w of workoutRows) {
      if (w === undefined || w.deleted || w.status !== 'completed') continue;
      if (beforeStartedAt !== undefined && !(w.startedAt < beforeStartedAt)) continue;
      if (w.startedAt > bestTime) {
        bestTime = w.startedAt;
        bestWorkoutId = w.id;
      }
    }
    return bestWorkoutId;
  };

  const candidates = await listByIndex(
    'sets',
    '[exerciseId+completedAt]',
    {
      between: [
        [exerciseId, 0],
        [exerciseId, Number.MAX_SAFE_INTEGER],
      ],
    },
    { reverse: true, limit: 200 },
  );
  if (candidates.length === 0) return [];

  let bestWorkoutId = await findBestFromSets(candidates);
  // If editing an older workout whose previous session predates the latest 200 completed sets,
  // fall back to all completed sets for this exercise.
  if (bestWorkoutId === null && beforeStartedAt !== undefined && candidates.length === 200) {
    const allExerciseSets = await listByIndex('sets', 'exerciseId', { equals: exerciseId });
    bestWorkoutId = await findBestFromSets(
      allExerciseSets.filter((s) => !s.deleted && s.completedAt !== null),
    );
  }
  if (bestWorkoutId === null) return [];

  // Read all sets of that workout for this exercise in order (handles workouts with >200 historical sets).
  const workoutSets = await listByIndex('sets', 'workoutId', { equals: bestWorkoutId });
  return workoutSets
    .filter((s) => !s.deleted && s.exerciseId === exerciseId && s.completedAt !== null)
    .sort((a, b) => a.order - b.order);
}

/** Recent exercise IDs from the most recent completed workouts (for Add Exercise quick chips). */
export function useRecentExerciseIds(limit = 10): readonly ExerciseId[] {
  const completed = useCompletedWorkouts();
  return useMemo(() => {
    const seen = new Set<ExerciseId>();
    const out: ExerciseId[] = [];
    for (const w of completed ?? []) {
      for (const slot of w.exercises) {
        if (!seen.has(slot.exerciseId)) {
          seen.add(slot.exerciseId);
          out.push(slot.exerciseId);
          if (out.length >= limit) return out;
        }
      }
    }
    return out;
  }, [completed, limit]);
}

// ----------------------------------------------------------------------------------------------------------
// Trend bodyweight lookup (via core `weightTrend`, never importing `features/body`)
// ----------------------------------------------------------------------------------------------------------

export interface LatestTrendWeight {
  readonly weightKg: number;
  readonly day: Day;
}

export function buildTrendWeightLookup(weightMetrics: readonly TableRecord<'bodyMetrics'>[]): {
  readonly series: readonly {
    readonly day: Day;
    readonly weightKg: number;
    readonly trendKg: number;
  }[];
  readonly latest: LatestTrendWeight | null;
  readonly bodyweightKgOn: (day: Day) => number | null;
} {
  const entries = weightMetrics
    .filter((m) => !m.deleted && m.kind === 'weight')
    .map((m) => ({
      day: m.day,
      weightKg: toKg(m.measure as { value: number; unit: MassUnit }),
      excludeFromTrend: m.excludeFromTrend,
    }));

  const series = weightTrend(entries);
  const lastPoint = series.at(-1);
  const latest: LatestTrendWeight | null = lastPoint
    ? { weightKg: lastPoint.trendKg, day: lastPoint.day }
    : null;

  const bodyweightKgOn = (day: Day): number | null => {
    if (series.length === 0) return null;
    // Latest trend point on or before `day`; fall back to earliest point only if none on/before.
    let best: number | null = null;
    for (const point of series) {
      if (point.day <= day) {
        best = point.trendKg;
      } else {
        break;
      }
    }
    return best ?? series[0]?.trendKg ?? null;
  };

  return { series, latest, bodyweightKgOn };
}

/** Reads live weight records and computes the latest EWMA trend weight outside React. */
export async function getLatestTrendWeight(): Promise<LatestTrendWeight | null> {
  const rows = await listByIndex('bodyMetrics', '[kind+loggedAt]', {
    between: [
      ['weight', 0],
      ['weight', Number.MAX_SAFE_INTEGER],
    ],
  });
  return buildTrendWeightLookup(rows).latest;
}

/** Live hook returning the latest EWMA trend weight + date (`undefined` while loading, `null` when none). */
export function useLatestTrendWeight(): LatestTrendWeight | null | undefined {
  const rows = useByIndex('bodyMetrics', '[kind+loggedAt]', {
    between: [
      ['weight', 0],
      ['weight', Number.MAX_SAFE_INTEGER],
    ],
  });
  return useMemo(() => {
    if (rows === undefined) return undefined;
    return buildTrendWeightLookup(rows).latest;
  }, [rows]);
}
