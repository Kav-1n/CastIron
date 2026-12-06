import type { Equipment, MassUnit } from '../schema/common.ts';
import { lbToKg } from '../units/units.ts';
import { e1rm, effortLoadFraction, repsInReserve, type LiftSet } from './e1rm.ts';
import { roundLoadDownOnTie } from './warmups.ts';

/** Estimated increments, stall and fatigue criteria (science.md §§10, 13). */
export const PROGRESSION_RULE = {
  incrementFraction: 0.025,
  maxIncreaseFraction: 0.1,
  resetFraction: 0.9,
  doubleMisses: 2,
  linearMisses: 3,
  stallExposures: 3,
  stallGainFraction: 0.01,
  rpeAlpha: 0.5,
  adjustmentPerRpe: 0.04,
  fatigueDays: 14,
  fatigueDecline: 0.05,
  fatigueMinLifts: 2,
  fatigueRpeRise: 1,
  lowReadiness: 2,
  lowReadinessSessions: 3,
  requiredSignals: 2,
  deloadSetsFraction: 0.5,
  deloadRirIncrease: 3,
  deloadWeeks: 1,
  scheduleWeeks: [4, 6],
  bodyweightRepMax: 15,
  rirTolerance: 1,
} as const;

/** Estimated exercise increments in the selected equipment unit (science.md §10). */
export const EQUIPMENT_INCREMENT = {
  barbell: [2.5, 5],
  ezBar: [2.5, 5],
  dumbbell: [2, 5],
  kettlebell: [2, 5],
  cable: [2.5, 5],
  machine: [5, 10],
  smith: [2.5, 5],
  band: [2.5, 5],
  bodyweight: [2.5, 5],
  other: [2.5, 5],
} as const satisfies Record<Equipment, readonly [number, number]>;

export function defaultIncrementKg(equipment: Equipment, unit: MassUnit) {
  const [kg, lb] = EQUIPMENT_INCREMENT[equipment];
  return unit === 'kg' ? kg : lbToKg(lb);
}

export interface Exposure {
  /** The exercise’s working load for the session, in system kg for bodyweight movements. */
  loadKg: number;
  sets: readonly LiftSet[];
  expectedSets?: number;
  expectedRepMin?: number;
  isDeload?: boolean;
}
type ProgressionMode = 'double' | 'linear' | 'rpe' | 'none';

export interface ProgressionInput {
  rule: ProgressionMode;
  repMin: number;
  repMax: number;
  incrementKg: number;
  /** Origin of the load grid (e.g. the bar), in the same load convention as loadKg. */
  originKg?: number;
  targetRir?: number | null;
  targetRpe?: number | null;
  paused?: boolean;
  /** Oldest first, completed sessions only; include deliberate reset or deload markers. */
  history: readonly Exposure[];
  /** Actual available working loads, e.g. dumbbells per hand, in kg. */
  availableLoadsKg?: readonly number[];
}

function working(exposure: Exposure) {
  return exposure.sets.filter(
    (set): set is LiftSet & { reps: number } =>
      set.kind !== 'warmup' &&
      set.kind !== 'drop' &&
      set.reps != null &&
      Number.isInteger(set.reps) &&
      set.reps >= 0,
  );
}

function bestEstimate(exposure: Exposure) {
  return working(exposure).reduce((best, set) => Math.max(best, e1rm(set) ?? 0), 0);
}

export function exerciseStalled(exposures: readonly Exposure[]) {
  const recent = exposures.slice(-PROGRESSION_RULE.stallExposures);
  if (recent.length < PROGRESSION_RULE.stallExposures) return false;
  const estimates = recent.map(bestEstimate);
  const [baseline = 0] = estimates;
  return (
    estimates.every((estimate) => estimate > 0) &&
    Math.max(...estimates.slice(1)) < baseline * (1 + PROGRESSION_RULE.stallGainFraction)
  );
}

function suggestedLoad(input: ProgressionInput, proposed: number, current: number) {
  const max = current * (1 + PROGRESSION_RULE.maxIncreaseFraction);
  const { incrementKg, originKg = 0, availableLoadsKg } = input;
  if (availableLoadsKg) {
    const choices = availableLoadsKg
      .filter((load) => Number.isFinite(load) && load > 0 && load <= max)
      .sort((a, b) => Math.abs(a - proposed) - Math.abs(b - proposed) || a - b);
    return choices[0] ?? current;
  }
  const rounded = roundLoadDownOnTie(Math.min(proposed, max), incrementKg, originKg);
  return rounded !== null && rounded <= max && rounded > 0 ? rounded : current;
}

export function progression(input: ProgressionInput) {
  const {
    rule,
    history,
    repMin,
    repMax,
    incrementKg,
    paused,
    targetRir,
    targetRpe,
    availableLoadsKg,
  } = input;
  const last = history.at(-1);
  if (
    paused ||
    !last ||
    rule === 'none' ||
    !Number.isFinite(last.loadKg) ||
    last.loadKg <= 0 ||
    !Number.isInteger(repMin) ||
    !Number.isInteger(repMax) ||
    repMin < 1 ||
    repMax < repMin ||
    !Number.isFinite(incrementKg) ||
    incrementKg <= 0
  )
    return null;

  const sets = working(last);
  const load = last.loadKg;
  const expectedSets = last.expectedSets ?? sets.length;
  if (!expectedSets || !Number.isSafeInteger(expectedSets) || expectedSets < 1) return null;
  const repPlan = (reps: number) => Array.from({ length: expectedSets }, () => reps);
  const sameReps = () =>
    Array.from({ length: expectedSets }, (_, index) => sets[index]?.reps ?? repMin);
  const missed = (exposure: Exposure) => {
    const work = working(exposure);
    return (
      work.length < (exposure.expectedSets ?? work.length) ||
      work.some((set) => set.reps < (exposure.expectedRepMin ?? repMin))
    );
  };
  const boundary = history.findLastIndex(
    (entry, index) =>
      entry.isDeload || entry.loadKg !== (history[index - 1]?.loadKg ?? entry.loadKg),
  );
  const recent = history.slice(boundary < 0 ? 0 : boundary).filter((entry) => !entry.isDeload);
  const missLimit =
    rule === 'linear' ? PROGRESSION_RULE.linearMisses : PROGRESSION_RULE.doubleMisses;
  const lastMisses = recent.slice(-missLimit);
  const repsClimbing = (window: readonly Exposure[]) =>
    rule === 'double' &&
    window.every((entry, index) => {
      const prior = window[index - 1];
      if (!prior) return true;
      const previousSets = working(prior);
      const currentSets = working(entry);
      return (
        currentSets.length === previousSets.length &&
        currentSets.some((set, i) => set.reps > (previousSets[i]?.reps ?? set.reps)) &&
        currentSets.every((set, i) => set.reps >= (previousSets[i]?.reps ?? set.reps))
      );
    });
  const increase =
    rule === 'linear' ||
    (rule === 'double' &&
      sets.every(
        (set) =>
          set.reps >= repMax &&
          (repsInReserve(set) ?? Number.POSITIVE_INFINITY) >=
            (targetRir ?? 0) - PROGRESSION_RULE.rirTolerance,
      ));
  const missedStreak =
    lastMisses.length === missLimit && lastMisses.every(missed) && !repsClimbing(lastMisses);
  const stalled =
    !(rule === 'double' && increase && !missed(last)) &&
    !repsClimbing(recent.slice(-PROGRESSION_RULE.stallExposures)) &&
    exerciseStalled(recent);
  if (missedStreak || stalled) {
    return {
      loadKg: suggestedLoad(input, load * PROGRESSION_RULE.resetFraction, load),
      reps: repPlan(repMin),
      reason: 'reset' as const,
    };
  }
  if (rule === 'rpe') {
    if (targetRpe == null) return null;
    const fraction = effortLoadFraction(repMin, targetRpe);
    let estimate = 0;
    const lastReset = history.findLastIndex(
      (entry, index) =>
        entry.isDeload || entry.loadKg < (history[index - 1]?.loadKg ?? entry.loadKg),
    );
    for (const exposure of history.slice(Math.max(0, lastReset))) {
      if (exposure.isDeload) continue;
      const value = bestEstimate(exposure);
      if (value > 0)
        estimate += (value - estimate) * (estimate > 0 ? PROGRESSION_RULE.rpeAlpha : 1);
    }
    if (fraction === null || estimate === 0) return null;
    return {
      loadKg: suggestedLoad(input, estimate * fraction, load),
      reps: repPlan(repMin),
      reason: 'targetRpe' as const,
    };
  }
  if (missed(last)) return { loadKg: load, reps: sameReps(), reason: 'repeat' as const };
  if (increase) {
    const step = Math.max(
      incrementKg,
      roundLoadDownOnTie(PROGRESSION_RULE.incrementFraction * load, incrementKg) ?? incrementKg,
    );
    const next = availableLoadsKg
      ? availableLoadsKg
          .filter((value) => Number.isFinite(value) && value > load)
          .reduce((minimum, value) => Math.min(minimum, value), Infinity)
      : load + step;
    const loadKg = Number.isFinite(next) ? suggestedLoad(input, next, load) : load;
    if (loadKg > load) return { loadKg, reps: repPlan(repMin), reason: 'increaseLoad' as const };
    const blockedLoadKg = availableLoadsKg
      ? next
      : (roundLoadDownOnTie(load + incrementKg, incrementKg, input.originKg) ?? next);
    const blockedJumpPct = ((blockedLoadKg - load) / load) * 100;
    if (
      Number.isFinite(blockedJumpPct) &&
      blockedJumpPct > 100 * PROGRESSION_RULE.maxIncreaseFraction
    ) {
      return {
        loadKg: load,
        reps: sameReps(),
        reason: 'capped' as const,
        blockedLoadKg,
        blockedJumpPct,
      };
    }
  }
  const reps = sameReps().map((reps) => Math.min(repMax, reps + 1));
  return { loadKg: load, reps, reason: increase ? ('repeat' as const) : ('increaseReps' as const) };
}

export function rpeBackoff(
  input: ProgressionInput,
  topLoadKg: number,
  loggedRpe: number,
  targetRpe: number,
) {
  if (
    !Number.isFinite(topLoadKg) ||
    topLoadKg <= 0 ||
    !(loggedRpe >= 0 && loggedRpe <= 10) ||
    !(targetRpe >= 0 && targetRpe <= 10)
  )
    return null;
  const cap = PROGRESSION_RULE.maxIncreaseFraction;
  const delta = Math.max(
    -cap,
    Math.min(cap, -PROGRESSION_RULE.adjustmentPerRpe * (loggedRpe - targetRpe)),
  );
  return suggestedLoad(input, topLoadKg * (1 + delta), topLoadKg);
}

export interface FatigueSession {
  daysAgo: number;
  readiness?: number | null;
  lifts: readonly { id: string; loadKg: number; e1rmKg: number | null; rpe?: number | null }[];
}

export function deloadSignals(
  sessions: readonly FatigueSession[],
  weeksSinceDeload: number,
  scheduleWeeks?: number | null,
) {
  const rule = PROGRESSION_RULE;
  const recent = sessions
    .filter((session) => session.daysAgo >= 0 && session.daysAgo < rule.fatigueDays)
    .sort((a, b) => b.daysAgo - a.daysAgo);
  const firstEstimate = new Map<string, number>();
  const lastEstimate = new Map<string, number>();
  const matchedRpe = new Map<string, Map<number, { first: number; last: number; count: number }>>();
  for (const session of recent)
    for (const lift of session.lifts) {
      const { id, loadKg, e1rmKg, rpe } = lift;
      if (e1rmKg !== null && Number.isFinite(e1rmKg) && e1rmKg > 0) {
        if (!firstEstimate.has(id)) firstEstimate.set(id, e1rmKg);
        lastEstimate.set(id, e1rmKg);
      }
      if (rpe == null || !(rpe >= 0 && rpe <= 10) || !Number.isFinite(loadKg)) continue;
      const loads =
        matchedRpe.get(id) ?? new Map<number, { first: number; last: number; count: number }>();
      const seen = loads.get(loadKg);
      loads.set(loadKg, { first: seen?.first ?? rpe, last: rpe, count: (seen?.count ?? 0) + 1 });
      matchedRpe.set(id, loads);
    }
  const decliningLifts = [...firstEstimate].filter(
    ([id, first]) => (lastEstimate.get(id) ?? first) <= first * (1 - rule.fatigueDecline),
  ).length;
  const rpeChanges = [...matchedRpe.values()].flatMap((loads) =>
    [...loads.values()].flatMap((value) => (value.count >= 2 ? [value.last - value.first] : [])),
  );
  const avgMatchedRpeChange = rpeChanges.length
    ? rpeChanges.reduce((sum, value) => sum + value, 0) / rpeChanges.length
    : null;
  const lowReadinessSessions = recent.filter(
    (session) =>
      session.readiness != null && session.readiness >= 1 && session.readiness <= rule.lowReadiness,
  ).length;
  const signalCount =
    Number(decliningLifts >= rule.fatigueMinLifts) +
    Number((avgMatchedRpeChange ?? 0) >= rule.fatigueRpeRise) +
    Number(lowReadinessSessions >= rule.lowReadinessSessions);
  const scheduled =
    scheduleWeeks != null &&
    Number.isFinite(scheduleWeeks) &&
    scheduleWeeks > 0 &&
    Number.isFinite(weeksSinceDeload) &&
    weeksSinceDeload >= scheduleWeeks;
  return {
    suggest: scheduled || signalCount >= rule.requiredSignals,
    scheduled,
    signalCount,
    decliningLifts,
    avgMatchedRpeChange,
    lowReadinessSessions,
  };
}

export function deloadPrescription(
  sets: number,
  loadKg: number,
  incrementKg: number,
  targetRir?: number,
) {
  if (
    !Number.isSafeInteger(sets) ||
    sets < 1 ||
    !Number.isFinite(loadKg) ||
    loadKg < 0 ||
    (targetRir !== undefined && (!Number.isFinite(targetRir) || targetRir < 0))
  )
    return null;
  const reduced = roundLoadDownOnTie(loadKg * PROGRESSION_RULE.resetFraction, incrementKg);
  if (reduced === null) return null;
  const alternativeRir =
    targetRir === undefined ? null : targetRir + PROGRESSION_RULE.deloadRirIncrease;
  return {
    sets: Math.max(1, Math.round(sets * PROGRESSION_RULE.deloadSetsFraction)),
    loadKg: Math.min(loadKg, reduced),
    alternativeRir,
    weeks: PROGRESSION_RULE.deloadWeeks,
  };
}
