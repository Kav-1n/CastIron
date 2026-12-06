import type { Anchor } from '../schema/common.ts';
import { diffDays, type Day } from '../schema/common.ts';
import { e1rm, type LiftSet } from './e1rm.ts';

type DotsSex = 'male' | 'female';
export const DOTS = {
  male: {
    min: 40,
    max: 210,
    ref: 80,
    coefficients: [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093],
  },
  female: {
    min: 40,
    max: 150,
    ref: 60,
    coefficients: [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706],
  },
} as const;

/** Heuristic anchor conversion estimates (science.md §9). DB bench input uses the sum of both dumbbells. */
export const ANCHOR_VARIATIONS = {
  dumbbellBench: { anchor: 'bench', kx: 0.8 },
  inclineBench: { anchor: 'bench', kx: 0.85 },
  frontSquat: { anchor: 'squat', kx: 0.8 },
  romanianDeadlift: { anchor: 'deadlift', kx: 0.75 },
  latPulldown: { anchor: 'pullup', kx: 0.9 },
} as const;

/** Heuristic decay estimates, coverage weights and level points (science.md §9). */
export const STRENGTH_RULE = {
  windowDays: 180,
  graceDays: 21,
  weeklyDecay: 0.99,
  decayFloor: 0.85,
  levelPoints: 100,
  max: 600,
  weights: { legs: 0.4, back: 0.2, chest: 0.15, shoulders: 0.13, arms: 0.12 },
} as const;

type Group = keyof typeof STRENGTH_RULE.weights;
const GROUPS = ['legs', 'back', 'chest', 'shoulders', 'arms'] as const satisfies readonly Group[];
const GROUP_BY_ANCHOR: Readonly<Record<Anchor, Group>> = {
  squat: 'legs',
  deadlift: 'legs',
  bench: 'chest',
  ohp: 'shoulders',
  pullup: 'back',
  row: 'back',
  curl: 'arms',
};

/** Heuristic ratio thresholds (science.md §9). */
export const STRENGTH_THRESHOLDS = {
  male: {
    squat: [0.75, 1, 1.5, 2, 2.5],
    bench: [0.5, 0.75, 1.1, 1.5, 1.9],
    deadlift: [1, 1.25, 1.75, 2.25, 2.75],
    ohp: [0.35, 0.5, 0.7, 0.9, 1.15],
    pullup: [0.85, 1, 1.25, 1.5, 1.75],
    row: [0.5, 0.65, 0.9, 1.2, 1.5],
    curl: [0.25, 0.4, 0.55, 0.75, 0.95],
  },
  female: {
    squat: [0.5, 0.75, 1.1, 1.5, 1.9],
    bench: [0.25, 0.45, 0.65, 0.9, 1.15],
    deadlift: [0.6, 0.9, 1.3, 1.75, 2.2],
    ohp: [0.2, 0.3, 0.45, 0.6, 0.75],
    pullup: [0.6, 0.8, 1, 1.2, 1.4],
    row: [0.3, 0.4, 0.6, 0.8, 1],
    curl: [0.15, 0.25, 0.35, 0.5, 0.65],
  },
} as const;

export function dotsPolynomial(bodyweightKg: number, sex: DotsSex) {
  if (!Number.isFinite(bodyweightKg) || bodyweightKg <= 0) return null;
  const { min, max, coefficients } = DOTS[sex];
  const weight = Math.max(min, Math.min(max, bodyweightKg));
  return coefficients.reduceRight((value, coefficient) => value * weight + coefficient, 0);
}

export function dotsScore(totalKg: number, bodyweightKg: number, sex: DotsSex) {
  const polynomial = dotsPolynomial(bodyweightKg, sex);
  const score = polynomial ? totalKg * (500 / polynomial) : NaN;
  return Number.isFinite(score) && score >= 0 ? score : null;
}

export function strengthDecay(ageDays: number): number | null {
  if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays >= STRENGTH_RULE.windowDays) return null;
  const weeks = Math.max(0, ageDays - STRENGTH_RULE.graceDays) / 7;
  return Math.max(STRENGTH_RULE.decayFloor, STRENGTH_RULE.weeklyDecay ** weeks);
}

export function anchorScore(anchor: Anchor, e1rmKg: number, bodyweightKg: number, sex: DotsSex) {
  const current = dotsPolynomial(bodyweightKg, sex);
  const referenceKg = DOTS[sex].ref;
  if (!current || !Number.isFinite(e1rmKg) || e1rmKg < 0) return null;
  const reference = dotsPolynomial(referenceKg, sex);
  if (reference === null) return null;
  const ratio = (e1rmKg / referenceKg) * (reference / current);
  const thresholds = STRENGTH_THRESHOLDS[sex][anchor];
  const index = thresholds.findIndex((threshold) => ratio < threshold);
  const segment = index < 0 ? thresholds.length : index;
  const lower = thresholds[segment - 1] ?? 0;
  const width = (thresholds[segment] ?? 2 * thresholds[4] - thresholds[3]) - lower;
  return Math.min(
    STRENGTH_RULE.max,
    STRENGTH_RULE.levelPoints * (segment + (ratio - lower) / width),
  );
}

export type StrengthLevel = 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'elite';
export function strengthLevel(score: number): StrengthLevel | null {
  if (!Number.isFinite(score) || score < 0) return null;
  const levels = ['beginner', 'novice', 'intermediate', 'advanced', 'elite'] as const;
  return (
    levels[
      Math.max(0, Math.min(levels.length - 1, Math.floor(score / STRENGTH_RULE.levelPoints) - 1))
    ] ?? null
  );
}

export interface ScoredSet extends LiftSet {
  day: Day;
  /** Catalog-curated anchor mapping. Custom exercises and unapproved machine lifts supply null. */
  mapping: { anchor: Anchor; kx: number } | null;
}

export function strengthScore(input: {
  sets: readonly ScoredSet[];
  today: Day;
  bodyweightKg: number;
  equationSex: DotsSex | 'neither';
}) {
  const { sets, today, bodyweightKg, equationSex } = input;
  if (equationSex === 'neither' || dotsPolynomial(bodyweightKg, equationSex) === null) return null;
  const anchors: Partial<Record<Anchor, number>> = {};
  const groups = { legs: 0, back: 0, chest: 0, shoulders: 0, arms: 0 };
  const scored = { legs: false, back: false, chest: false, shoulders: false, arms: false };
  for (const set of sets) {
    if (!set.mapping || !(set.mapping.kx > 0 && Number.isFinite(set.mapping.kx))) continue;
    const decay = strengthDecay(diffDays(set.day, today));
    const estimate = e1rm(set);
    if (decay === null || estimate === null) continue;
    const { anchor, kx } = set.mapping;
    const score = anchorScore(anchor, estimate * decay * kx, bodyweightKg, equationSex);
    if (score === null) continue;
    const group = GROUP_BY_ANCHOR[anchor];
    anchors[anchor] = Math.max(anchors[anchor] ?? 0, score);
    groups[group] = Math.max(groups[group], score);
    scored[group] = true;
  }
  const count = GROUPS.filter((group) => scored[group]).length;
  const complete = count === GROUPS.length;
  const overall = Math.min(
    STRENGTH_RULE.max,
    GROUPS.reduce((sum, group) => sum + groups[group] * STRENGTH_RULE.weights[group], 0),
  );
  return {
    overall,
    level: complete ? strengthLevel(overall) : null,
    anchors,
    groups,
    scored,
    coverage: { scored: count, total: GROUPS.length },
    complete,
  };
}

type StrengthResult = ReturnType<typeof strengthScore>;

export function compareStrengthScores(before: StrengthResult, after: StrengthResult) {
  if (after === null) return null;
  return {
    overallDelta: after.overall - (before?.overall ?? 0),
    newGroups: GROUPS.filter((group) => after.scored[group] && !before?.scored[group]),
  };
}
