/**
 * Strong and Hevy workout CSV importer (`B8.md` deliverable 8, `B8-review.md` #11, PRD DP-3).
 *
 * Parses RFC 4180 CSVs up to 25 MB / 100,000 rows, auto-detects Strong and Hevy column layouts,
 * auto-matches exercise names against `@/features/training`'s `searchExercises`, supports mapping
 * unmatched exercises via `ComboBox` or creating custom exercises, skips workouts exceeding 40
 * exercises or `MAX_RECORD_BYTES` (`canonicalByteLength`, K17), and commits everything in one
 * `putMany` batch with a single whole-import Undo callback.
 */
import {
  MAX_RECORD_BYTES,
  NOTE_MAX,
  PLANNED_SETS_MAX,
  SET_DURATION_SEC_MAX,
  SET_REPS_MAX,
  SLOT_NOTE_MAX,
  WORKOUT_EXERCISES_MAX,
  isDay,
  normalizeText,
  parseRecord,
  type DistanceUnit,
  type Equipment,
  type ExerciseId,
  type LoadType,
  type MassUnit,
  type PlannedSet,
  type SetKind,
  type TableName,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { canonicalByteLength, initialClock, stamp } from '@castiron/core/sync';
import { normalizeSearchText, parseDecimal, tokenizeSearchText } from '@castiron/core/text';
import { getSettings, listAll, putMany, type CastironDb, type PutInput, type WriteOp } from '@/db';
import { checkWorkoutSize, searchExercises, type ExerciseRecord } from '@/features/training';
import { CSV_MAX_BYTES, CSV_MAX_ROWS, parseCsv, type CsvParseError } from './csv';

export type WorkoutCsvSource = 'strong' | 'hevy';

export type WorkoutCsvError = CsvParseError | 'unrecognizedFormat' | 'noWorkouts';

export interface ParsedCsvSet {
  readonly rawExerciseName: string;
  readonly supersetGroup: string | null;
  readonly exerciseNotes: string;
  readonly kind: SetKind;
  readonly weight: { readonly value: number; readonly unit: MassUnit } | null;
  readonly reps: number | null;
  readonly rpe: number | null;
  readonly durationSec: number | null;
  readonly distance: { readonly value: number; readonly unit: DistanceUnit } | null;
  readonly note: string;
}

export interface ParsedCsvWorkout {
  readonly key: string;
  readonly title: string;
  readonly day: string;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly notes: string;
  readonly sets: readonly ParsedCsvSet[];
}

export type ExerciseResolution =
  | { readonly kind: 'catalogOrExisting'; readonly exerciseId: ExerciseId }
  | { readonly kind: 'createCustom'; readonly customName: string };

export interface ExerciseMatchEntry {
  readonly rawName: string;
  readonly occurrences: number;
  readonly autoMatched: { readonly id: ExerciseId; readonly name: string } | null;
}

export interface SkippedWorkoutNotice {
  readonly title: string;
  readonly day: string;
  readonly reason: 'over40Exercises' | 'recordTooLarge';
}

export type PreparedWorkoutCsvResult =
  | {
      readonly ok: true;
      readonly source: WorkoutCsvSource;
      readonly workouts: readonly ParsedCsvWorkout[];
      readonly duplicateCount: number;
      readonly exercises: readonly ExerciseMatchEntry[];
      readonly allExerciseOptions: readonly { readonly id: ExerciseId; readonly label: string }[];
    }
  | {
      readonly ok: false;
      readonly error: WorkoutCsvError;
    };

export interface CommitWorkoutCsvResult {
  readonly importedWorkouts: number;
  readonly importedSets: number;
  readonly createdCustomExercises: number;
  readonly skippedWorkouts: readonly SkippedWorkoutNotice[];
  readonly undo: () => Promise<void>;
}

const WORST_CASE_NODE = 'ffffffffffffffff';
const WORST_CASE_NOW = 9_999_999_999_999;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localDayFromMs(ms: number): string {
  const d = new Date(ms);
  const candidate = `${String(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return isDay(candidate) ? candidate : '2026-01-01';
}

function parseTimestampAndDay(
  raw: string,
): { readonly startedAt: number; readonly day: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoPrefix = trimmed.slice(0, 10);
  const directDay = isDay(isoPrefix) ? isoPrefix : null;

  // Normalize "YYYY-MM-DD HH:MM:SS" to local ISO "YYYY-MM-DDTHH:MM:SS" so all browsers parse consistently.
  const normalizedIso = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(/\s+/, 'T')
    : trimmed;

  const parsedMs = Date.parse(normalizedIso);
  if (!Number.isFinite(parsedMs) || parsedMs < 0) {
    if (directDay) {
      const fallbackMs = Date.parse(`${directDay}T12:00:00`);
      return {
        startedAt: Number.isFinite(fallbackMs) && fallbackMs >= 0 ? fallbackMs : 1_700_000_000_000,
        day: directDay,
      };
    }
    return null;
  }

  return {
    startedAt: Math.round(parsedMs),
    day: directDay ?? localDayFromMs(parsedMs),
  };
}

export function parseDurationMs(raw: string): number {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return 3_600_000;

  // Colon form HH:MM:SS or MM:SS
  if (/^\d+:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 3) {
      const [h = 0, m = 0, s = 0] = parts;
      return Math.max(60_000, (h * 3600 + m * 60 + s) * 1000);
    }
    const [m = 0, s = 0] = parts;
    return Math.max(60_000, (m * 60 + s) * 1000);
  }

  // Human form "1h 15m 30s", "45m", "2h"
  let totalSec = 0;
  let matchedUnit = false;
  const hourMatch = /(\d+(?:\.\d+)?)\s*h/.exec(trimmed);
  if (hourMatch?.[1]) {
    totalSec += Number(hourMatch[1]) * 3600;
    matchedUnit = true;
  }
  const minMatch = /(\d+(?:\.\d+)?)\s*m(?!s)/.exec(trimmed);
  if (minMatch?.[1]) {
    totalSec += Number(minMatch[1]) * 60;
    matchedUnit = true;
  }
  const secMatch = /(\d+(?:\.\d+)?)\s*s/.exec(trimmed);
  if (secMatch?.[1]) {
    totalSec += Number(secMatch[1]);
    matchedUnit = true;
  }
  if (matchedUnit && totalSec > 0) {
    return Math.max(60_000, Math.round(totalSec * 1000));
  }

  const plainNum = Number(trimmed);
  if (Number.isFinite(plainNum) && plainNum > 0) {
    return Math.max(60_000, Math.round(plainNum * 1000));
  }

  return 3_600_000;
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const decimalSeparator = trimmed.includes(',') && !trimmed.includes('.') ? ',' : '.';
  const parsed = parseDecimal(trimmed, { decimalSeparator, allowNegative: true });
  return parsed.ok ? parsed.value : null;
}

function workoutMinuteSignature(startedAt: number, name: string): string {
  return `${String(Math.floor(startedAt / 60_000))}:${normalizeText(name).toLowerCase()}`;
}

function clampRpe(raw: number | null): number | null {
  if (raw === null || raw < 1 || raw > 10) return null;
  return Math.round(raw * 2) / 2;
}

export function detectWorkoutCsvSource(headers: readonly string[]): WorkoutCsvSource | null {
  const norm = new Set(headers.map((h) => h.trim().toLowerCase()));
  if (
    norm.has('date') &&
    norm.has('workout name') &&
    norm.has('exercise name') &&
    norm.has('set order') &&
    norm.has('weight') &&
    norm.has('reps')
  ) {
    return 'strong';
  }
  if (
    norm.has('title') &&
    norm.has('start_time') &&
    norm.has('exercise_title') &&
    (norm.has('set_index') || norm.has('set_type')) &&
    norm.has('reps')
  ) {
    return 'hevy';
  }
  return null;
}

function colIndexMap(headers: readonly string[]): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  headers.forEach((h, idx) => {
    const key = h.trim().toLowerCase();
    if (!map.has(key)) map.set(key, idx);
  });
  return map;
}

function cell(row: readonly string[], cols: ReadonlyMap<string, number>, name: string): string {
  const idx = cols.get(name);
  return idx === undefined ? '' : (row[idx] ?? '');
}

function parseStrongRows(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  defaultMassUnit: MassUnit,
): ParsedCsvWorkout[] {
  const cols = colIndexMap(headers);
  const grouped = new Map<
    string,
    {
      title: string;
      day: string;
      startedAt: number;
      endedAt: number;
      notes: string;
      sets: ParsedCsvSet[];
    }
  >();

  for (const row of rows) {
    const setOrderRaw = cell(row, cols, 'set order').trim();
    if (setOrderRaw.toLowerCase() === 'rest timer') continue;

    const exerciseName = normalizeText(cell(row, cols, 'exercise name'));
    if (!exerciseName) continue;

    const parsedDate = parseTimestampAndDay(cell(row, cols, 'date'));
    if (!parsedDate) continue;

    const title = normalizeText(cell(row, cols, 'workout name')).slice(0, 120) || 'Workout';
    const durationMs = parseDurationMs(cell(row, cols, 'duration'));
    const workoutNotes = normalizeText(cell(row, cols, 'workout notes'));
    const key = `${String(parsedDate.startedAt)}::${title}`;

    let workout = grouped.get(key);
    if (!workout) {
      workout = {
        title,
        day: parsedDate.day,
        startedAt: parsedDate.startedAt,
        endedAt: parsedDate.startedAt + durationMs,
        notes: workoutNotes,
        sets: [],
      };
      grouped.set(key, workout);
    } else if (!workout.notes && workoutNotes) {
      workout.notes = workoutNotes;
    }

    const orderUpper = setOrderRaw.toUpperCase();
    const kind: SetKind =
      orderUpper === 'W'
        ? 'warmup'
        : orderUpper === 'D'
          ? 'drop'
          : orderUpper === 'F'
            ? 'failure'
            : 'working';

    const weightUnitCol = cell(row, cols, 'weight unit').trim().toLowerCase();
    const massUnit: MassUnit =
      weightUnitCol === 'lbs' || weightUnitCol === 'lb'
        ? 'lb'
        : weightUnitCol === 'kg'
          ? 'kg'
          : defaultMassUnit;

    const weightNum = parseOptionalNumber(cell(row, cols, 'weight'));
    const repsNum = parseOptionalNumber(cell(row, cols, 'reps'));
    const secondsNum = parseOptionalNumber(cell(row, cols, 'seconds'));
    const distNum = parseOptionalNumber(cell(row, cols, 'distance'));
    const distUnitRaw = cell(row, cols, 'distance unit').trim().toLowerCase();
    const distUnit: DistanceUnit =
      distUnitRaw === 'mi' || distUnitRaw === 'miles' ? 'mi' : distUnitRaw === 'km' ? 'km' : 'm';

    const rpe = clampRpe(parseOptionalNumber(cell(row, cols, 'rpe')));
    const note = normalizeText(cell(row, cols, 'notes'));

    workout.sets.push({
      rawExerciseName: exerciseName,
      supersetGroup: null,
      exerciseNotes: '',
      kind,
      weight: weightNum !== null ? { value: weightNum, unit: massUnit } : null,
      reps: repsNum !== null && repsNum >= 0 ? Math.min(SET_REPS_MAX, Math.round(repsNum)) : null,
      rpe,
      durationSec:
        secondsNum !== null && secondsNum >= 0 ? Math.min(SET_DURATION_SEC_MAX, secondsNum) : null,
      distance: distNum !== null && distNum > 0 ? { value: distNum, unit: distUnit } : null,
      note,
    });
  }

  return [...grouped.entries()].map(([key, w]) => ({ key, ...w }));
}

function parseHevyRows(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  defaultMassUnit: MassUnit,
): ParsedCsvWorkout[] {
  const cols = colIndexMap(headers);
  const hasLbs = cols.has('weight_lbs');
  const hasKg = cols.has('weight_kg');
  const hasMiles = cols.has('distance_miles');

  const grouped = new Map<
    string,
    {
      title: string;
      day: string;
      startedAt: number;
      endedAt: number;
      notes: string;
      sets: ParsedCsvSet[];
    }
  >();

  for (const row of rows) {
    const exerciseName = normalizeText(cell(row, cols, 'exercise_title'));
    if (!exerciseName) continue;

    const parsedStart = parseTimestampAndDay(cell(row, cols, 'start_time'));
    if (!parsedStart) continue;

    const parsedEnd = parseTimestampAndDay(cell(row, cols, 'end_time'));
    const endedAt =
      parsedEnd && parsedEnd.startedAt > parsedStart.startedAt
        ? parsedEnd.startedAt
        : parsedStart.startedAt + 3_600_000;

    const title = normalizeText(cell(row, cols, 'title')).slice(0, 120) || 'Workout';
    const description = normalizeText(cell(row, cols, 'description'));
    const key = `${String(parsedStart.startedAt)}::${title}`;

    let workout = grouped.get(key);
    if (!workout) {
      workout = {
        title,
        day: parsedStart.day,
        startedAt: parsedStart.startedAt,
        endedAt,
        notes: description,
        sets: [],
      };
      grouped.set(key, workout);
    }

    const setTypeRaw = cell(row, cols, 'set_type').trim().toLowerCase();
    const kind: SetKind =
      setTypeRaw === 'warmup'
        ? 'warmup'
        : setTypeRaw === 'dropset' || setTypeRaw === 'drop'
          ? 'drop'
          : setTypeRaw === 'failure'
            ? 'failure'
            : 'working';

    let weight: { readonly value: number; readonly unit: MassUnit } | null = null;
    if (hasKg) {
      const kgVal = parseOptionalNumber(cell(row, cols, 'weight_kg'));
      if (kgVal !== null) weight = { value: kgVal, unit: 'kg' };
    }
    if (weight === null && hasLbs) {
      const lbVal = parseOptionalNumber(cell(row, cols, 'weight_lbs'));
      if (lbVal !== null) weight = { value: lbVal, unit: 'lb' };
    }
    if (weight === null && cols.has('weight')) {
      const rawVal = parseOptionalNumber(cell(row, cols, 'weight'));
      if (rawVal !== null) weight = { value: rawVal, unit: defaultMassUnit };
    }

    const repsNum = parseOptionalNumber(cell(row, cols, 'reps'));
    const durationNum = parseOptionalNumber(cell(row, cols, 'duration_seconds'));
    const distRaw = hasMiles
      ? parseOptionalNumber(cell(row, cols, 'distance_miles'))
      : parseOptionalNumber(cell(row, cols, 'distance_km'));
    const distUnit: DistanceUnit = hasMiles ? 'mi' : 'km';

    const supersetRaw = normalizeText(cell(row, cols, 'superset_id')).slice(0, 40);
    const exerciseNotes = normalizeText(cell(row, cols, 'exercise_notes'));
    const rpe = clampRpe(parseOptionalNumber(cell(row, cols, 'rpe')));

    workout.sets.push({
      rawExerciseName: exerciseName,
      supersetGroup: supersetRaw || null,
      exerciseNotes,
      kind,
      weight,
      reps: repsNum !== null && repsNum >= 0 ? Math.min(SET_REPS_MAX, Math.round(repsNum)) : null,
      rpe,
      durationSec:
        durationNum !== null && durationNum >= 0
          ? Math.min(SET_DURATION_SEC_MAX, durationNum)
          : null,
      distance: distRaw !== null && distRaw > 0 ? { value: distRaw, unit: distUnit } : null,
      note: '',
    });
  }

  return [...grouped.entries()].map(([key, w]) => ({ key, ...w }));
}

function tokenSignature(text: string): string {
  const tokens = tokenizeSearchText(text)
    .map((t) => normalizeSearchText(t))
    .filter((t) => t.length > 0);
  return [...new Set(tokens)].sort().join(' ');
}

function findAutoMatch(
  rawName: string,
  allExercises: readonly ExerciseRecord[],
): { readonly id: ExerciseId; readonly name: string } | null {
  const normRaw = normalizeSearchText(rawName);
  if (!normRaw) return null;

  for (const ex of allExercises) {
    if (normalizeSearchText(ex.name) === normRaw) {
      return { id: ex.id, name: ex.name };
    }
    for (const alias of ex.aliases) {
      if (normalizeSearchText(alias) === normRaw) {
        return { id: ex.id, name: ex.name };
      }
    }
  }

  const rawSig = tokenSignature(rawName);
  if (!rawSig) return null;

  for (const ex of allExercises) {
    if (tokenSignature(ex.name) === rawSig) {
      return { id: ex.id, name: ex.name };
    }
    for (const alias of ex.aliases) {
      if (tokenSignature(alias) === rawSig) {
        return { id: ex.id, name: ex.name };
      }
    }
  }

  return null;
}

export async function prepareWorkoutCsvImport(
  text: string,
  options?: { readonly maxBytes?: number; readonly maxRows?: number; readonly db?: CastironDb },
): Promise<PreparedWorkoutCsvResult> {
  const parsed = parseCsv(text, {
    maxBytes: options?.maxBytes ?? CSV_MAX_BYTES,
    maxRows: options?.maxRows ?? CSV_MAX_ROWS,
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const source = detectWorkoutCsvSource(parsed.headers);
  if (!source) {
    return { ok: false, error: 'unrecognizedFormat' };
  }

  const settings = await getSettings(options?.db);
  const defaultMassUnit = settings.units.mass;

  const parsedWorkouts =
    source === 'strong'
      ? parseStrongRows(parsed.headers, parsed.rows, defaultMassUnit)
      : parseHevyRows(parsed.headers, parsed.rows, defaultMassUnit);

  if (parsedWorkouts.length === 0) {
    return { ok: false, error: 'noWorkouts' };
  }

  const existingWorkouts = await listAll('workouts', options?.db);
  const existingSignatures = new Set(
    existingWorkouts.map((w) => workoutMinuteSignature(w.startedAt, w.name)),
  );
  const workouts = parsedWorkouts.filter(
    (w) => !existingSignatures.has(workoutMinuteSignature(w.startedAt, w.title)),
  );
  const duplicateCount = parsedWorkouts.length - workouts.length;

  const allExercises = await searchExercises('');
  const countsByName = new Map<string, number>();
  for (const w of workouts) {
    for (const s of w.sets) {
      countsByName.set(s.rawExerciseName, (countsByName.get(s.rawExerciseName) ?? 0) + 1);
    }
  }

  const exercises: ExerciseMatchEntry[] = [];
  for (const [rawName, occurrences] of countsByName) {
    const autoMatched = findAutoMatch(rawName, allExercises);
    exercises.push({ rawName, occurrences, autoMatched });
  }

  const allExerciseOptions = allExercises.map((ex) => ({
    id: ex.id,
    label: ex.name,
  }));

  return {
    ok: true,
    source,
    workouts,
    duplicateCount,
    exercises,
    allExerciseOptions,
  };
}

function inferLoadTypeFromEquipment(equipment: Equipment): LoadType {
  switch (equipment) {
    case 'barbell':
    case 'ezBar':
    case 'smith':
      return 'barbell';
    case 'dumbbell':
      return 'dumbbell';
    case 'cable':
    case 'machine':
      return 'stack';
    case 'bodyweight':
      return 'bodyweight';
    default:
      return 'plateLoaded';
  }
}
function inferEquipmentFromName(rawName: string): Equipment {
  const lower = rawName.toLowerCase();
  if (lower.includes('barbell')) return 'barbell';
  if (lower.includes('ez bar') || lower.includes('ez-bar')) return 'ezBar';
  if (lower.includes('dumbbell')) return 'dumbbell';
  if (lower.includes('kettlebell')) return 'kettlebell';
  if (lower.includes('cable')) return 'cable';
  if (lower.includes('smith')) return 'smith';
  if (lower.includes('machine')) return 'machine';
  if (lower.includes('band')) return 'band';
  if (lower.includes('bodyweight')) return 'bodyweight';
  return 'other';
}

function fitsSetRecordLimit(candidate: PutInput<'sets'>): boolean {
  try {
    const stamped = stamp(
      'sets',
      null,
      candidate as unknown as Parameters<typeof stamp>[2],
      initialClock(WORST_CASE_NODE),
      WORST_CASE_NODE,
      WORST_CASE_NOW,
    );
    const parsed = parseRecord('sets', stamped.record);
    return parsed.ok && canonicalByteLength(stamped.record) <= MAX_RECORD_BYTES;
  } catch {
    return false;
  }
}

export async function commitWorkoutCsvImport(
  workouts: readonly ParsedCsvWorkout[],
  resolutions: ReadonlyMap<string, ExerciseResolution>,
  db?: CastironDb,
): Promise<CommitWorkoutCsvResult> {
  const customIdByRawName = new Map<
    string,
    { readonly recordId: string; readonly exerciseId: ExerciseId }
  >();
  const customExerciseInputs = new Map<string, PutInput<'customExercises'>>();

  for (const [rawName, res] of resolutions) {
    if (res.kind === 'createCustom') {
      const recordId = crypto.randomUUID();
      const exerciseId: ExerciseId = `custom:${recordId}`;
      const cleanName = normalizeText(res.customName || rawName).slice(0, 120) || 'Custom Exercise';
      const equipment = inferEquipmentFromName(cleanName);
      customIdByRawName.set(rawName, { recordId, exerciseId });
      customExerciseInputs.set(recordId, {
        id: recordId,
        name: cleanName,
        aliases: [],
        equipment,
        loadType: inferLoadTypeFromEquipment(equipment),
        trackingMode: 'reps',
        muscles: { primary: [], secondary: [] },
        unilateral: false,
        increment: null,
        bodyweightFraction: 0,
        restClass: 'compound',
        archived: false,
      });
    }
  }

  const skippedWorkouts: SkippedWorkoutNotice[] = [];
  const usedCustomRecordIds = new Set<string>();
  const workoutOps: WriteOp[] = [];
  const setOps: WriteOp[] = [];
  const createdRefs: { readonly table: TableName; readonly id: string }[] = [];

  for (const w of workouts) {
    interface SlotBuilder {
      readonly key: string;
      readonly exerciseId: ExerciseId;
      readonly rawName: string;
      readonly supersetGroup: string | null;
      notes: string;
      readonly plannedSets: PlannedSet[];
      readonly sets: PutInput<'sets'>[];
    }

    const slots: SlotBuilder[] = [];
    const workoutId = crypto.randomUUID();

    for (const s of w.sets) {
      const res = resolutions.get(s.rawExerciseName);
      if (!res) continue;

      let exerciseId: ExerciseId;
      if (res.kind === 'catalogOrExisting') {
        exerciseId = res.exerciseId;
      } else {
        const custom = customIdByRawName.get(s.rawExerciseName);
        if (!custom) continue;
        exerciseId = custom.exerciseId;
      }

      const prevSlot = slots[slots.length - 1];
      let slot: SlotBuilder;
      if (
        prevSlot &&
        prevSlot.exerciseId === exerciseId &&
        prevSlot.supersetGroup === s.supersetGroup
      ) {
        slot = prevSlot;
        if (!slot.notes && s.exerciseNotes) {
          slot.notes = s.exerciseNotes;
        }
      } else {
        slot = {
          key: crypto.randomUUID(),
          exerciseId,
          rawName: s.rawExerciseName,
          supersetGroup: s.supersetGroup,
          notes: s.exerciseNotes,
          plannedSets: [],
          sets: [],
        };
        slots.push(slot);
      }

      if (slot.plannedSets.length < PLANNED_SETS_MAX) {
        slot.plannedSets.push({
          kind: s.kind,
          reps: s.reps !== null ? { min: s.reps, max: s.reps } : null,
          load: s.weight,
          rir: null,
          durationSec: s.durationSec,
          distance: s.distance,
        });
      }

      const setInput: PutInput<'sets'> = {
        id: crypto.randomUUID(),
        workoutId,
        exerciseKey: slot.key,
        exerciseId,
        order: slot.sets.length + 1,
        kind: s.kind,
        weight: s.weight,
        reps: s.reps,
        rir: null,
        rpe: s.rpe,
        durationSec: s.durationSec,
        distance: s.distance,
        side: null,
        completedAt: w.endedAt,
        pain: false,
        note: s.note,
      };
      slot.sets.push(setInput);
    }

    if (slots.length === 0) continue;

    if (slots.length > WORKOUT_EXERCISES_MAX) {
      skippedWorkouts.push({
        title: w.title,
        day: w.day,
        reason: 'over40Exercises',
      });
      continue;
    }

    const workoutExercises: WorkoutExercise[] = slots.map((slot) => ({
      key: slot.key,
      exerciseId: slot.exerciseId,
      supersetGroup: slot.supersetGroup,
      restSec: null,
      notes: slot.notes,
      target: {
        sets: slot.plannedSets,
        suggestion: null,
      },
    }));

    const workoutCandidate: PutInput<'workouts'> = {
      id: workoutId,
      day: w.day,
      startedAt: w.startedAt,
      endedAt: w.endedAt,
      status: 'completed',
      name: w.title,
      routineId: null,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: w.notes,
      readiness: null,
      bodyweight: null,
      exercises: workoutExercises,
      gymAdapt: null,
    };

    const workoutCheck = checkWorkoutSize(workoutCandidate);
    const allSetsFit =
      w.notes.length <= NOTE_MAX &&
      slots.every(
        (slot) =>
          slot.notes.length <= SLOT_NOTE_MAX &&
          slot.sets.every((setRow) => fitsSetRecordLimit(setRow)),
      );

    if (!workoutCheck.ok || !allSetsFit) {
      skippedWorkouts.push({
        title: w.title,
        day: w.day,
        reason: 'recordTooLarge',
      });
      continue;
    }

    for (const slot of slots) {
      const custom = customIdByRawName.get(slot.rawName);
      if (custom) usedCustomRecordIds.add(custom.recordId);
    }

    workoutOps.push({ op: 'put', table: 'workouts', record: workoutCandidate });
    createdRefs.push({ table: 'workouts', id: workoutId });

    for (const slot of slots) {
      for (const setInput of slot.sets) {
        const setId = setInput.id;
        setOps.push({ op: 'put', table: 'sets', record: setInput });
        if (setId) createdRefs.push({ table: 'sets', id: setId });
      }
    }
  }

  const customOps: WriteOp[] = [];
  for (const recordId of usedCustomRecordIds) {
    const customInput = customExerciseInputs.get(recordId);
    if (customInput) {
      customOps.push({ op: 'put', table: 'customExercises', record: customInput });
      createdRefs.push({ table: 'customExercises', id: recordId });
    }
  }

  const allOps: WriteOp[] = [...customOps, ...workoutOps, ...setOps];
  if (allOps.length > 0) {
    await putMany(allOps, db);
  }

  const undo = async () => {
    if (createdRefs.length === 0) return;
    await putMany(
      createdRefs.map((ref) => ({
        op: 'remove' as const,
        table: ref.table,
        id: ref.id,
      })),
      db,
    );
  };

  return {
    importedWorkouts: workoutOps.length,
    importedSets: setOps.length,
    createdCustomExercises: customOps.length,
    skippedWorkouts,
    undo,
  };
}
