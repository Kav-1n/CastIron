/**
 * Pure 5/3/1 wave & cycle math and GZCLP stage transition math (PRD PG-2, PG-4, B6b-1 D3 & D5).
 *
 * Pure and deterministic: no Date, randomness, or IndexedDB access.
 * Deload sessions (`isDeload === true` or 5/3/1 Week 4) never advance either scheme.
 */
import {
  toKg,
  type ExerciseId,
  type MassUnit,
  type Measure,
  type PlannedSet,
  type Suggestion,
} from '@castiron/core/schema';
import { PROGRESSION_RULE, roundLoadDownOnTie } from '@castiron/core/training';

// ----------------------------------------------------------------------------------------------------------
// Main lift identifiers (shared by 5/3/1 and GZCLP)
// ----------------------------------------------------------------------------------------------------------

export const MAIN_LIFTS = ['squat', 'bench', 'deadlift', 'ohp'] as const;
export type MainLift = (typeof MAIN_LIFTS)[number];

export const MAIN_LIFT_EXERCISE_IDS: Readonly<Record<MainLift, ExerciseId>> = {
  squat: 'fx:Barbell_Squat',
  bench: 'fx:Barbell_Bench_Press_-_Medium_Grip',
  deadlift: 'fx:Barbell_Deadlift',
  ohp: 'fx:Barbell_Shoulder_Press',
};

export const MAIN_LIFT_LABELS: Readonly<Record<MainLift, string>> = {
  squat: 'Squat',
  bench: 'Bench Press',
  deadlift: 'Deadlift',
  ohp: 'Overhead Press',
};

const LOWER_BODY_LIFTS: ReadonlySet<MainLift> = new Set(['squat', 'deadlift']);

export function mainLiftForExerciseId(exerciseId: ExerciseId): MainLift | null {
  for (const lift of MAIN_LIFTS) {
    if (MAIN_LIFT_EXERCISE_IDS[lift] === exerciseId) return lift;
  }
  return null;
}

export type GzclpTier = 't1' | 't2';

/** Canonical 5/3/1 main lift per program day index modulo routine count (0..3). */
export const DAY_531_MAIN_LIFTS: readonly MainLift[] = ['squat', 'bench', 'deadlift', 'ohp'];

/** Canonical GZCLP T1/T2 lifts per program day index modulo routine count (0..3). */
export const DAY_GZCLP_TIERS: readonly { readonly t1: MainLift; readonly t2: MainLift }[] = [
  { t1: 'squat', t2: 'bench' },
  { t1: 'ohp', t2: 'deadlift' },
  { t1: 'bench', t2: 'squat' },
  { t1: 'deadlift', t2: 'ohp' },
];

/**
 * Matches a 5/3/1 slot by exercise against the program day's canonical main lift (never by slot index).
 * Returns `null` for assistance slots, swapped substitutes, or unmatched days.
 */
export function resolve531MainLiftForDay(
  programDayIndex: number | null,
  routinesCount: number,
  exerciseId: ExerciseId,
): MainLift | null {
  if (programDayIndex === null || routinesCount <= 0) return null;
  const daySlot = ((programDayIndex % routinesCount) + routinesCount) % routinesCount;
  const expected = DAY_531_MAIN_LIFTS[daySlot];
  if (!expected) return null;
  return mainLiftForExerciseId(exerciseId) === expected ? expected : null;
}

/**
 * Matches a GZCLP slot by exercise against the program day's canonical T1/T2 lifts (never by slot index).
 * Returns `null` for T3 accessories, swapped substitutes, or unmatched days.
 */
export function resolveGzclpTierForDay(
  programDayIndex: number | null,
  routinesCount: number,
  exerciseId: ExerciseId,
): { readonly tier: GzclpTier; readonly lift: MainLift } | null {
  if (programDayIndex === null || routinesCount <= 0) return null;
  const daySlot = ((programDayIndex % routinesCount) + routinesCount) % routinesCount;
  const expected = DAY_GZCLP_TIERS[daySlot];
  if (!expected) return null;
  const lift = mainLiftForExerciseId(exerciseId);
  if (!lift) return null;
  if (lift === expected.t1) return { tier: 't1', lift };
  if (lift === expected.t2) return { tier: 't2', lift };
  return null;
}

export function isLowerBodyMainLift(lift: MainLift): boolean {
  return LOWER_BODY_LIFTS.has(lift);
}

/** Standard increment for upper (+2.5 kg / +5 lb) vs lower (+5 kg / +10 lb). */
export function mainLiftIncrement(lift: MainLift, unit: MassUnit): number {
  if (unit === 'lb') return isLowerBodyMainLift(lift) ? 10 : 5;
  return isLowerBodyMainLift(lift) ? 5 : 2.5;
}

/** Rounds a load in its stored unit using core's `roundLoadDownOnTie`. */
export function roundUnitLoad(value: number, unit: MassUnit, stepOverride?: number): number {
  const step = stepOverride && stepOverride > 0 ? stepOverride : unit === 'lb' ? 5 : 2.5;
  const rounded = roundLoadDownOnTie(value, step, 0);
  if (rounded === null || rounded <= 0) {
    return Number(Math.max(step, value).toFixed(2));
  }
  return Number(rounded.toFixed(2));
}

/** Adds increment capped at +10% (`PROGRESSION_RULE.maxIncreaseFraction`) of current load. */
export function addCappedMainLiftIncrement(
  current: Measure<MassUnit>,
  lift: MainLift,
): Measure<MassUnit> {
  const rawInc = mainLiftIncrement(lift, current.unit);
  const maxInc = current.value * PROGRESSION_RULE.maxIncreaseFraction;
  const applied = Math.min(rawInc, maxInc);
  return {
    value: Number((current.value + applied).toFixed(2)),
    unit: current.unit,
  };
}

// ----------------------------------------------------------------------------------------------------------
// 5/3/1 wave & cycle progression
// ----------------------------------------------------------------------------------------------------------

export interface SchemeState531 {
  readonly kind: '531';
  readonly cycle: number;
  readonly trainingMaxes: Readonly<Record<MainLift, Measure<MassUnit>>>;
  /** Main lifts completed during Week 3 of the current cycle (non-deload). */
  readonly completedWeek3Lifts?: readonly MainLift[];
}

export const WAVE_531_WEEKS = {
  1: [
    { pct: 0.65, reps: 5, amrap: false },
    { pct: 0.75, reps: 5, amrap: false },
    { pct: 0.85, reps: 5, amrap: true },
  ],
  2: [
    { pct: 0.7, reps: 3, amrap: false },
    { pct: 0.8, reps: 3, amrap: false },
    { pct: 0.9, reps: 3, amrap: true },
  ],
  3: [
    { pct: 0.75, reps: 5, amrap: false },
    { pct: 0.85, reps: 3, amrap: false },
    { pct: 0.95, reps: 1, amrap: true },
  ],
  4: [
    { pct: 0.4, reps: 5, amrap: false },
    { pct: 0.5, reps: 5, amrap: false },
    { pct: 0.6, reps: 5, amrap: false },
  ],
} as const;

export type Wave531Week = 1 | 2 | 3 | 4;

/** Maps a `programDayIndex` and number of routines per week (default 4) to 5/3/1 week 1..4. */
export function week531ForDayIndex(programDayIndex: number, routinesPerWeek = 4): Wave531Week {
  const safeRoutines = Math.max(1, Math.floor(routinesPerWeek));
  const safeIndex = Math.max(0, Math.floor(programDayIndex));
  const weekOffset = Math.floor(safeIndex / safeRoutines) % 4;
  return (weekOffset + 1) as Wave531Week;
}

export interface Prescription531 {
  readonly week: Wave531Week;
  readonly isDeloadWeek: boolean;
  readonly sets: PlannedSet[];
  readonly suggestion: Suggestion;
}

/**
 * Computes the 3 working sets and top-set suggestion for a 5/3/1 main lift in a given week (1–4).
 * Uses `roundLoadDownOnTie` in the Training Max's stored unit.
 */
export function prescribe531Sets(
  trainingMax: Measure<MassUnit>,
  week: Wave531Week,
  stepOverride?: number,
): Prescription531 | null {
  if (!Number.isFinite(trainingMax.value) || trainingMax.value <= 0) return null;
  const spec = WAVE_531_WEEKS[week];
  const isDeloadWeek = week === 4;
  const sets: PlannedSet[] = spec.map((entry) => {
    const loadValue = roundUnitLoad(trainingMax.value * entry.pct, trainingMax.unit, stepOverride);
    return {
      kind: 'working',
      reps: { min: entry.reps, max: entry.reps },
      load: { value: loadValue, unit: trainingMax.unit },
      rir: isDeloadWeek ? 4 : entry.amrap ? 1 : 2,
      durationSec: null,
      distance: null,
    };
  });
  const topSet = sets[sets.length - 1];
  const suggestion: Suggestion = {
    load: topSet?.load ?? null,
    reps: topSet?.reps?.min ?? null,
    reason: isDeloadWeek ? 'deload' : 'wave531',
  };
  return { week, isDeloadWeek, sets, suggestion };
}

/**
 * Advances a 5/3/1 scheme state by one completed non-deload cycle:
 * +2.5 kg / +5 lb upper, +5 kg / +10 lb lower, each capped at +10% of current TM.
 */
export function advance531Cycle(state: SchemeState531): SchemeState531 {
  return {
    kind: '531',
    cycle: state.cycle + 1,
    trainingMaxes: {
      squat: addCappedMainLiftIncrement(state.trainingMaxes.squat, 'squat'),
      bench: addCappedMainLiftIncrement(state.trainingMaxes.bench, 'bench'),
      deadlift: addCappedMainLiftIncrement(state.trainingMaxes.deadlift, 'deadlift'),
      ohp: addCappedMainLiftIncrement(state.trainingMaxes.ohp, 'ohp'),
    },
    completedWeek3Lifts: [],
  };
}

/**
 * Updates 5/3/1 `schemeState` when a workout finishes.
 * Deload workouts (`isDeload === true` or Week 4) never advance the cycle.
 * Once all 4 main lifts have completed Week 3 in the current cycle, advances all TMs and increments `cycle`.
 */
export function advance531OnWorkoutComplete(
  state: SchemeState531,
  options: {
    readonly isDeload: boolean;
    readonly programDayIndex: number | null;
    readonly routinesPerWeek: number;
    readonly completedExerciseIds: readonly ExerciseId[];
  },
): { readonly next: SchemeState531; readonly changed: boolean } {
  if (options.isDeload || options.programDayIndex === null) {
    return { next: state, changed: false };
  }
  const week = week531ForDayIndex(options.programDayIndex, options.routinesPerWeek);
  if (week !== 3) {
    return { next: state, changed: false };
  }

  const seen = new Set<MainLift>(state.completedWeek3Lifts ?? []);
  let added = false;
  for (const exId of options.completedExerciseIds) {
    const lift = mainLiftForExerciseId(exId);
    if (lift && !seen.has(lift)) {
      seen.add(lift);
      added = true;
    }
  }
  if (!added) {
    return { next: state, changed: false };
  }
  if (MAIN_LIFTS.every((lift) => seen.has(lift))) {
    return { next: advance531Cycle(state), changed: true };
  }
  return {
    next: { ...state, completedWeek3Lifts: [...seen] },
    changed: true,
  };
}

// ----------------------------------------------------------------------------------------------------------
// GZCLP T1 / T2 stage progression
// ----------------------------------------------------------------------------------------------------------

export type GzclpStage = 0 | 1 | 2;

export interface GzclpLiftState {
  readonly load: Measure<MassUnit>;
  readonly stage: GzclpStage;
  /** Baseline stage-0 load used for T2 reset + increment. */
  readonly baseLoad?: Measure<MassUnit>;
}

export interface SchemeStateGzclp {
  readonly kind: 'gzclp';
  readonly t1: Readonly<Record<MainLift, GzclpLiftState>>;
  readonly t2: Readonly<Record<MainLift, GzclpLiftState>>;
}

export const GZCLP_T1_STAGES = [
  { sets: 5, reps: 3 },
  { sets: 6, reps: 2 },
  { sets: 10, reps: 1 },
] as const;

export const GZCLP_T2_STAGES = [
  { sets: 3, reps: 10 },
  { sets: 3, reps: 8 },
  { sets: 3, reps: 6 },
] as const;

export interface PrescriptionGzclp {
  readonly tier: 't1' | 't2';
  readonly stage: GzclpStage;
  readonly sets: PlannedSet[];
  readonly suggestion: Suggestion;
}

/** Builds the planned sets and suggestion for a GZCLP T1 or T2 lift at its current stage. */
export function prescribeGzclpSets(
  tier: 't1' | 't2',
  liftState: GzclpLiftState,
): PrescriptionGzclp | null {
  if (!Number.isFinite(liftState.load.value) || liftState.load.value <= 0) return null;
  const spec = tier === 't1' ? GZCLP_T1_STAGES[liftState.stage] : GZCLP_T2_STAGES[liftState.stage];
  const sets: PlannedSet[] = Array.from({ length: spec.sets }, () => ({
    kind: 'working',
    reps: { min: spec.reps, max: spec.reps },
    load: { value: liftState.load.value, unit: liftState.load.unit },
    rir: tier === 't1' ? 1 : 2,
    durationSec: null,
    distance: null,
  }));
  const suggestion: Suggestion = {
    load: { value: liftState.load.value, unit: liftState.load.unit },
    reps: spec.reps,
    reason: 'gzclpStage',
  };
  return { tier, stage: liftState.stage, sets, suggestion };
}

/**
 * Transitions a single GZCLP lift after a completed non-deload session:
 * - T1 success: +increment (capped at +10%), same stage.
 * - T1 miss: stage 0 (5×3+) → 1 (6×2+) → 2 (10×1+) → 85% reset back to stage 0.
 * - T2 success: +increment (capped at +10%), same stage (updating `baseLoad` when on stage 0).
 * - T2 miss: stage 0 (3×10) → 1 (3×8) → 2 (3×6) → reset to stage 0 at `baseLoad + inc` (or 85% + inc).
 */
export function advanceGzclpLift(
  tier: 't1' | 't2',
  lift: MainLift,
  current: GzclpLiftState,
  succeeded: boolean,
): GzclpLiftState {
  if (succeeded) {
    const nextLoad = addCappedMainLiftIncrement(current.load, lift);
    return {
      load: nextLoad,
      stage: current.stage,
      ...(tier === 't2'
        ? { baseLoad: current.stage === 0 ? current.load : (current.baseLoad ?? current.load) }
        : {}),
    };
  }

  if (current.stage === 0) {
    return {
      load: current.load,
      stage: 1,
      ...(tier === 't2' ? { baseLoad: current.baseLoad ?? current.load } : {}),
    };
  }
  if (current.stage === 1) {
    return {
      load: current.load,
      stage: 2,
      ...(tier === 't2' ? { baseLoad: current.baseLoad ?? current.load } : {}),
    };
  }

  // Stage 2 miss → reset back to stage 0.
  if (tier === 't1') {
    const resetVal = roundUnitLoad(current.load.value * 0.85, current.load.unit);
    return {
      load: { value: resetVal, unit: current.load.unit },
      stage: 0,
    };
  }

  // T2 reset + increment from last successful stage-0 baseLoad (or 85% + increment fallback).
  const base = current.baseLoad;
  if (base && Number.isFinite(base.value) && base.value > 0) {
    const nextFromBase = addCappedMainLiftIncrement(base, lift);
    const rounded = roundUnitLoad(nextFromBase.value, nextFromBase.unit);
    return {
      load: { value: rounded, unit: nextFromBase.unit },
      stage: 0,
      baseLoad: { value: rounded, unit: nextFromBase.unit },
    };
  }
  const fallbackReset = roundUnitLoad(
    current.load.value * 0.85 + mainLiftIncrement(lift, current.load.unit),
    current.load.unit,
  );
  return {
    load: { value: fallbackReset, unit: current.load.unit },
    stage: 0,
    baseLoad: { value: fallbackReset, unit: current.load.unit },
  };
}

export interface CompletedGzclpSlot {
  readonly tier: 't1' | 't2';
  readonly lift: MainLift;
  readonly workingSets: readonly {
    readonly load: Measure<MassUnit> | null;
    readonly reps: number | null;
  }[];
}

/**
 * Evaluates whether a GZCLP T1 or T2 slot met its stage target:
 * requires at least `spec.sets` completed working sets, each with `reps >= spec.reps`
 * and load ≥ prescribed load (within 0.1 kg tolerance for unit conversion).
 */
export function evaluateGzclpSlotSuccess(
  tier: 't1' | 't2',
  liftState: GzclpLiftState,
  workingSets: CompletedGzclpSlot['workingSets'],
): boolean {
  const spec = tier === 't1' ? GZCLP_T1_STAGES[liftState.stage] : GZCLP_T2_STAGES[liftState.stage];
  if (workingSets.length < spec.sets) return false;
  const targetKg = toKg(liftState.load);
  return workingSets.slice(0, spec.sets).every((s) => {
    if (s.reps === null || s.reps < spec.reps) return false;
    if (s.load === null) return false;
    return toKg(s.load) + 0.1 >= targetKg;
  });
}

/**
 * Advances GZCLP `schemeState` after a completed workout.
 * Deload workouts (`isDeload === true`) never advance GZCLP.
 */
export function advanceGzclpOnWorkoutComplete(
  state: SchemeStateGzclp,
  options: {
    readonly isDeload: boolean;
    readonly slots: readonly CompletedGzclpSlot[];
  },
): { readonly next: SchemeStateGzclp; readonly changed: boolean } {
  if (options.isDeload || options.slots.length === 0) {
    return { next: state, changed: false };
  }
  const nextT1: Record<MainLift, GzclpLiftState> = { ...state.t1 };
  const nextT2: Record<MainLift, GzclpLiftState> = { ...state.t2 };
  let changed = false;

  for (const slot of options.slots) {
    if (slot.workingSets.length === 0) continue;
    if (slot.tier === 't1') {
      const current = nextT1[slot.lift];
      const ok = evaluateGzclpSlotSuccess('t1', current, slot.workingSets);
      nextT1[slot.lift] = advanceGzclpLift('t1', slot.lift, current, ok);
      changed = true;
    } else {
      const current = nextT2[slot.lift];
      const ok = evaluateGzclpSlotSuccess('t2', current, slot.workingSets);
      nextT2[slot.lift] = advanceGzclpLift('t2', slot.lift, current, ok);
      changed = true;
    }
  }

  return {
    next: changed ? { kind: 'gzclp', t1: nextT1, t2: nextT2 } : state,
    changed,
  };
}

// ----------------------------------------------------------------------------------------------------------
// Runtime parsers for loose `program.schemeState`
// ----------------------------------------------------------------------------------------------------------

function isValidMeasure(val: unknown): val is Measure<MassUnit> {
  if (typeof val !== 'object' || val === null) return false;
  const rec = val as Record<string, unknown>;
  return (
    typeof rec['value'] === 'number' &&
    Number.isFinite(rec['value']) &&
    rec['value'] > 0 &&
    (rec['unit'] === 'kg' || rec['unit'] === 'lb')
  );
}

function parseGzclpLiftState(val: unknown): GzclpLiftState | null {
  if (typeof val !== 'object' || val === null) return null;
  const rec = val as Record<string, unknown>;
  if (!isValidMeasure(rec['load'])) return null;
  const stage = rec['stage'];
  if (stage !== 0 && stage !== 1 && stage !== 2) return null;
  const baseLoad = isValidMeasure(rec['baseLoad']) ? rec['baseLoad'] : undefined;
  return {
    load: rec['load'],
    stage,
    ...(baseLoad ? { baseLoad } : {}),
  };
}

export function readSchemeState531(
  schemeState: Readonly<Record<string, unknown>> | null | undefined,
): SchemeState531 | null {
  if (!schemeState || schemeState['kind'] !== '531') return null;
  const rawCycle = schemeState['cycle'];
  const cycle =
    typeof rawCycle === 'number' && Number.isInteger(rawCycle) && rawCycle >= 1 ? rawCycle : 1;
  const rawTms = schemeState['trainingMaxes'];
  if (typeof rawTms !== 'object' || rawTms === null) return null;
  const tms = rawTms as Record<string, unknown>;
  const squat = tms['squat'];
  const bench = tms['bench'];
  const deadlift = tms['deadlift'];
  const ohp = tms['ohp'];
  if (
    !isValidMeasure(squat) ||
    !isValidMeasure(bench) ||
    !isValidMeasure(deadlift) ||
    !isValidMeasure(ohp)
  ) {
    return null;
  }
  const rawCompleted = schemeState['completedWeek3Lifts'];
  const completedWeek3Lifts = Array.isArray(rawCompleted)
    ? rawCompleted.filter(
        (x): x is MainLift =>
          typeof x === 'string' && (MAIN_LIFTS as readonly string[]).includes(x),
      )
    : [];
  return {
    kind: '531',
    cycle,
    trainingMaxes: { squat, bench, deadlift, ohp },
    completedWeek3Lifts,
  };
}

export function readSchemeStateGzclp(
  schemeState: Readonly<Record<string, unknown>> | null | undefined,
): SchemeStateGzclp | null {
  if (!schemeState || schemeState['kind'] !== 'gzclp') return null;
  const rawT1 = schemeState['t1'];
  const rawT2 = schemeState['t2'];
  if (typeof rawT1 !== 'object' || rawT1 === null || typeof rawT2 !== 'object' || rawT2 === null) {
    return null;
  }
  const t1Map = rawT1 as Record<string, unknown>;
  const t2Map = rawT2 as Record<string, unknown>;
  const t1Squat = parseGzclpLiftState(t1Map['squat']);
  const t1Bench = parseGzclpLiftState(t1Map['bench']);
  const t1Deadlift = parseGzclpLiftState(t1Map['deadlift']);
  const t1Ohp = parseGzclpLiftState(t1Map['ohp']);
  const t2Squat = parseGzclpLiftState(t2Map['squat']);
  const t2Bench = parseGzclpLiftState(t2Map['bench']);
  const t2Deadlift = parseGzclpLiftState(t2Map['deadlift']);
  const t2Ohp = parseGzclpLiftState(t2Map['ohp']);
  if (
    !t1Squat ||
    !t1Bench ||
    !t1Deadlift ||
    !t1Ohp ||
    !t2Squat ||
    !t2Bench ||
    !t2Deadlift ||
    !t2Ohp
  ) {
    return null;
  }
  return {
    kind: 'gzclp',
    t1: { squat: t1Squat, bench: t1Bench, deadlift: t1Deadlift, ohp: t1Ohp },
    t2: { squat: t2Squat, bench: t2Bench, deadlift: t2Deadlift, ohp: t2Ohp },
  };
}

/** Default starting Training Maxes for 5/3/1 (in the user's mass unit). */
export function default531TrainingMaxes(unit: MassUnit): Record<MainLift, Measure<MassUnit>> {
  return unit === 'lb'
    ? {
        squat: { value: 185, unit: 'lb' },
        bench: { value: 135, unit: 'lb' },
        deadlift: { value: 225, unit: 'lb' },
        ohp: { value: 95, unit: 'lb' },
      }
    : {
        squat: { value: 85, unit: 'kg' },
        bench: { value: 60, unit: 'kg' },
        deadlift: { value: 100, unit: 'kg' },
        ohp: { value: 42.5, unit: 'kg' },
      };
}

/** Default starting T1 and T2 loads for GZCLP (in the user's mass unit). */
export function defaultGzclpState(unit: MassUnit): SchemeStateGzclp {
  const t1Loads: Record<MainLift, number> =
    unit === 'lb'
      ? { squat: 135, bench: 95, deadlift: 155, ohp: 65 }
      : { squat: 60, bench: 42.5, deadlift: 70, ohp: 30 };
  const t2Loads: Record<MainLift, number> =
    unit === 'lb'
      ? { squat: 95, bench: 65, deadlift: 115, ohp: 45 }
      : { squat: 42.5, bench: 30, deadlift: 50, ohp: 20 };

  const make = (val: number): GzclpLiftState => ({
    load: { value: val, unit },
    stage: 0,
    baseLoad: { value: val, unit },
  });

  return {
    kind: 'gzclp',
    t1: {
      squat: make(t1Loads.squat),
      bench: make(t1Loads.bench),
      deadlift: make(t1Loads.deadlift),
      ohp: make(t1Loads.ohp),
    },
    t2: {
      squat: make(t2Loads.squat),
      bench: make(t2Loads.bench),
      deadlift: make(t2Loads.deadlift),
      ohp: make(t2Loads.ohp),
    },
  };
}
