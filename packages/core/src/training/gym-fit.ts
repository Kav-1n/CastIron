/**
 * Gym profile helpers, presets, equipment-fit checks, ranked exercise substitution, and bodyweight rep
 * fallbacks for the plan maker (PRD PG-8, ON-3, TR-8).
 *
 * Pure and deterministic: no `Date`, randomness, I/O or globals. Structural input types accept catalog
 * exercises, custom exercises, `GymProfile` records and plain test fixtures without importing catalog schemas.
 */
import {
  APPARATUS,
  GYM_EQUIPMENT,
  type Apparatus,
  type Equipment,
  type GymEquipment,
  type LoadType,
  type MovementPattern,
  type Muscle,
} from '../schema/common.ts';
import { deepFreeze } from '../schema/define.ts';
import { SETTINGS_DEFAULTS, type GymProfile } from '../schema/tables/settings.ts';
import { PROGRESSION_RULE } from './progression.ts';

/** Any object describing what equipment and apparatus a gym has (`GymProfile` is one). */
export interface GymLike {
  readonly equipment: readonly GymEquipment[];
  readonly apparatus: readonly Apparatus[];
}

/** Equipment and fixed apparatus required to perform an exercise. */
export interface ExerciseRequirement {
  readonly equipment: Equipment;
  readonly needs?: readonly Apparatus[] | undefined;
}

/**
 * Structural exercise shape consumed by `fitsGym`, `rankSubstitutes`, `substituteFor` and `fitRoutineToGym`.
 * Accepts `CatalogExercise` (with or without `needs`), `customExerciseCandidate(...)` and test fixtures.
 */
export interface SubstitutionCandidate {
  readonly id: string;
  readonly name: string;
  readonly equipment: Equipment;
  readonly loadType: LoadType;
  readonly movementPattern: MovementPattern | null;
  readonly primaryMuscles: readonly Muscle[];
  readonly secondaryMuscles: readonly Muscle[];
  readonly unilateral: boolean;
  readonly mechanic?: string | null | undefined;
  readonly force?: string | null | undefined;
  readonly level?: string | null | undefined;
  readonly needs?: readonly Apparatus[] | undefined;
}

/** Structural subset of a `customExercises` record needed to build a {@link SubstitutionCandidate}. */
export interface CustomExerciseLike {
  readonly name: string;
  readonly equipment: Equipment;
  readonly loadType: LoadType;
  readonly muscles: {
    readonly primary: readonly Muscle[];
    readonly secondary: readonly Muscle[];
  };
  readonly unilateral: boolean;
}

/** Kit a gym lacks for a given exercise, in canonical enum order. */
export interface MissingKit {
  equipment: GymEquipment[];
  apparatus: Apparatus[];
}

/** Preset identifiers shown as UI shortcuts when creating or editing a gym profile (never stored). */
export const GYM_PRESET_IDS = deepFreeze([
  'fullGym',
  'homeGym',
  'dumbbellsBench',
  'bodyweight',
] as const);
export type GymPresetId = (typeof GYM_PRESET_IDS)[number];

/** One gym preset's default checklist plus optional apparatus ticks the UI may offer alongside it. */
export interface GymPreset {
  readonly equipment: readonly GymEquipment[];
  readonly apparatus: readonly Apparatus[];
  readonly offered: readonly Apparatus[];
}

/** UI presets that fill a gym's equipment and apparatus checklists (PRD PG-8, ON-3). */
export const GYM_PRESETS: Readonly<Record<GymPresetId, GymPreset>> = deepFreeze({
  fullGym: {
    equipment: [...GYM_EQUIPMENT],
    apparatus: [...APPARATUS],
    offered: [],
  },
  homeGym: {
    equipment: ['barbell', 'dumbbell', 'band'] as const,
    apparatus: ['rack', 'bench', 'pullUpBar'] as const,
    offered: [],
  },
  dumbbellsBench: {
    equipment: ['dumbbell'] as const,
    apparatus: ['bench'] as const,
    offered: [],
  },
  bodyweight: {
    equipment: [] as const,
    apparatus: [] as const,
    offered: ['pullUpBar'] as const,
  },
});

/** Kit required for barbell-centric templates such as 5/3/1 and GZCLP (PRD PG-8, PG-2). */
export const BARBELL_PROGRAM_REQUIREMENT: GymLike = deepFreeze({
  equipment: ['barbell'] as const,
  apparatus: ['rack', 'bench'] as const,
});

/**
 * Movement patterns treated as compound for substitute tiering: sharing one of these qualifies for the
 * `samePattern` tier without requiring a shared primary muscle. Isolation, `core`, `conditioning` and
 * `mobility` group unrelated exercises, so they require a shared primary muscle as well.
 * Estimate tuned by hand on the v1 exercise catalog (PRD PG-8, TR-8).
 */
export const COMPOUND_MOVEMENT_PATTERNS: readonly MovementPattern[] = deepFreeze([
  'squat',
  'hinge',
  'lunge',
  'horizontalPush',
  'verticalPush',
  'horizontalPull',
  'verticalPull',
  'carry',
] as const);

const COMPOUND_PATTERN_SET: ReadonlySet<MovementPattern> = new Set(COMPOUND_MOVEMENT_PATTERNS);

/**
 * Scoring weights (0–100 total) for `rankSubstitutes`. Estimate tuned by hand on the v1 exercise catalog
 * (PRD PG-8, TR-8; B2b reports how it behaves on the full catalog).
 */
export const SUBSTITUTE_WEIGHTS = deepFreeze({
  primaryMuscles: 40,
  secondaryMuscles: 15,
  mechanic: 15,
  unilateral: 10,
  force: 10,
  loadTypeSame: 10,
  loadTypeGroup: 5,
} as const);

export type LoadTypeGroup = 'freeWeight' | 'machine' | 'body';

/**
 * Load-type similarity groups for `rankSubstitutes`: a different `loadType` in the same group earns
 * `SUBSTITUTE_WEIGHTS.loadTypeGroup` points. Estimate tuned by hand on the v1 exercise catalog (PRD PG-8, TR-8).
 */
export const SUBSTITUTE_LOAD_TYPE_GROUPS: Readonly<Record<LoadType, LoadTypeGroup>> = deepFreeze({
  barbell: 'freeWeight',
  dumbbell: 'freeWeight',
  stack: 'machine',
  plateLoaded: 'machine',
  bodyweight: 'body',
  none: 'body',
});

/**
 * Lower bound of the rep target when a weighted slot becomes a reps-only bodyweight exercise: the bottom of
 * the default double-progression hypertrophy range (3×8–12). Estimate from `docs/research/science.md` §10
 * (line 409).
 */
export const BODYWEIGHT_REP_MIN = 8;

/**
 * Upper bound of the rep target when a weighted slot becomes a reps-only bodyweight exercise: matches
 * `PROGRESSION_RULE.bodyweightRepMax` ("+1 rep up to 12–15, then +2.5 kg"). Estimate from
 * `docs/research/science.md` §10 (line 403).
 */
export const BODYWEIGHT_REP_MAX = PROGRESSION_RULE.bodyweightRepMax;

export type SubstituteReason = 'samePattern' | 'sharedPrimary';

export interface SubstituteSuggestion {
  readonly id: string;
  readonly fits: boolean;
  readonly score: number;
  readonly reason: SubstituteReason;
}

export interface RankSubstitutesOptions {
  readonly limit?: number;
  readonly includeUnavailable?: boolean;
  readonly exclude?: Iterable<string>;
  readonly minScore?: number;
}

export interface GymFromPresetOptions {
  readonly id: string;
  readonly name: string;
  readonly extras?: readonly (Apparatus | GymEquipment)[] | undefined;
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Builds a {@link SubstitutionCandidate} for a `customExercises` record. */
export function customExerciseCandidate(
  id: string,
  record: CustomExerciseLike,
): SubstitutionCandidate {
  return {
    id: `custom:${id}`,
    name: record.name,
    equipment: record.equipment,
    loadType: record.loadType,
    movementPattern: null,
    primaryMuscles: [...record.muscles.primary],
    secondaryMuscles: [...record.muscles.secondary],
    unilateral: record.unilateral,
    mechanic: null,
    force: null,
    level: null,
    needs: [],
  };
}

/** True when `gym` supports `exercise` (a `null` gym means no filter and fits everything). */
export function fitsGym(exercise: ExerciseRequirement, gym: GymLike | null): boolean {
  if (gym === null) return true;
  if (exercise.equipment !== 'bodyweight' && !gym.equipment.includes(exercise.equipment)) {
    return false;
  }
  const needs = exercise.needs;
  if (needs === undefined || needs.length === 0) return true;
  return needs.every((item) => gym.apparatus.includes(item));
}

/** Equipment and apparatus `gym` lacks for `exercise`, in canonical order. Empty iff `fitsGym` is true. */
export function missingFor(exercise: ExerciseRequirement, gym: GymLike | null): MissingKit {
  if (gym === null) return { equipment: [], apparatus: [] };
  const equipment: GymEquipment[] =
    exercise.equipment !== 'bodyweight' && !gym.equipment.includes(exercise.equipment)
      ? [exercise.equipment]
      : [];
  const needs = exercise.needs;
  if (needs === undefined || needs.length === 0) return { equipment, apparatus: [] };
  const needSet = new Set<Apparatus>(needs);
  const hasApparatus = new Set<Apparatus>(gym.apparatus);
  const apparatus = APPARATUS.filter((item) => needSet.has(item) && !hasApparatus.has(item));
  return { equipment, apparatus };
}

function cloneGymProfile(profile: {
  readonly id: string;
  readonly name: string;
  readonly equipment: readonly GymEquipment[];
  readonly apparatus: readonly Apparatus[];
}): GymProfile {
  return {
    ...profile,
    equipment: [...profile.equipment],
    apparatus: [...profile.apparatus],
  };
}

/**
 * Total selector for the active gym profile: matches `activeId`, else `list[0]`, else the default profile
 * from `SETTINGS_DEFAULTS`. Returns a fresh copy so callers cannot mutate inputs or shared defaults.
 */
export function activeGym(
  gyms: Readonly<{ activeId?: string; list?: readonly GymProfile[] }> | null | undefined,
): GymProfile {
  const chosen = gyms?.list?.find((profile) => profile.id === gyms.activeId) ?? gyms?.list?.[0];
  return cloneGymProfile(chosen ?? SETTINGS_DEFAULTS.gyms.list[0]);
}

/** Returns a copy of `gym` with deduplicated lists in canonical enum order, preserving unknown keys. */
export function canonicalGym<T extends GymLike>(gym: T): T {
  const eqSet = new Set<GymEquipment>(gym.equipment);
  const appSet = new Set<Apparatus>(gym.apparatus);
  return {
    ...gym,
    equipment: GYM_EQUIPMENT.filter((item) => eqSet.has(item)),
    apparatus: APPARATUS.filter((item) => appSet.has(item)),
  };
}

/**
 * Builds a `GymProfile` from a preset plus any `extras` listed in the preset's `offered` array.
 * Throws `RangeError` for an unknown preset id.
 */
export function gymFromPreset(presetId: GymPresetId, options: GymFromPresetOptions): GymProfile {
  if (!Object.hasOwn(GYM_PRESETS, presetId)) {
    throw new RangeError(`Unknown gym preset: ${presetId}`);
  }
  const preset = GYM_PRESETS[presetId];
  const offeredSet = new Set<string>(preset.offered);
  const extraApparatus: Apparatus[] = [];
  for (const extra of options.extras ?? []) {
    if (offeredSet.has(extra)) extraApparatus.push(extra as Apparatus);
  }
  return canonicalGym({
    id: options.id,
    name: options.name,
    equipment: [...preset.equipment],
    apparatus: [...preset.apparatus, ...extraApparatus],
  });
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Returns the preset matching `gym`'s equipment and apparatus (for `bodyweight`, apparatus may be any subset
 * of its `offered` list), or `null` if no preset matches.
 */
export function presetOf(gym: GymLike): GymPresetId | null {
  const normalized = canonicalGym(gym);
  for (const id of GYM_PRESET_IDS) {
    const preset = GYM_PRESETS[id];
    if (!sameList(normalized.equipment, preset.equipment)) continue;
    const allowedApparatus = new Set<Apparatus>([...preset.apparatus, ...preset.offered]);
    const hasRequired = preset.apparatus.every((item) => normalized.apparatus.includes(item));
    const onlyAllowed = normalized.apparatus.every((item) => allowedApparatus.has(item));
    if (hasRequired && onlyAllowed) return id;
  }
  return null;
}

/** True when `gym` contains every equipment and apparatus item in `requirement` (`null` gym always passes). */
export function meetsRequirement(gym: GymLike | null, requirement: GymLike): boolean {
  if (gym === null) return true;
  return (
    requirement.equipment.every((item) => gym.equipment.includes(item)) &&
    requirement.apparatus.every((item) => gym.apparatus.includes(item))
  );
}

function jaccard(a: ReadonlySet<Muscle>, b: ReadonlySet<Muscle>, bothEmptyValue: number): number {
  if (a.size === 0 && b.size === 0) return bothEmptyValue;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return intersection / union;
}

function shareAny(a: ReadonlySet<Muscle>, b: ReadonlySet<Muscle>): boolean {
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

function loadTypePoints(target: LoadType, candidate: LoadType): number {
  if (target === candidate) return SUBSTITUTE_WEIGHTS.loadTypeSame;
  if (
    Object.hasOwn(SUBSTITUTE_LOAD_TYPE_GROUPS, target) &&
    Object.hasOwn(SUBSTITUTE_LOAD_TYPE_GROUPS, candidate) &&
    SUBSTITUTE_LOAD_TYPE_GROUPS[target] === SUBSTITUTE_LOAD_TYPE_GROUPS[candidate]
  ) {
    return SUBSTITUTE_WEIGHTS.loadTypeGroup;
  }
  return 0;
}

interface ScoredSuggestion extends SubstituteSuggestion {
  readonly name: string;
}

/**
 * Ranks substitute candidates for `target` against `gym` by tier (`samePattern` then `sharedPrimary`), score
 * descending (0–100 rounded to 2 decimals), `name` ascending, then `id` ascending (UTF-16 code-unit order).
 */
export function rankSubstitutes(
  target: SubstitutionCandidate,
  candidates: Iterable<SubstitutionCandidate>,
  gym: GymLike | null,
  options: RankSubstitutesOptions = {},
): SubstituteSuggestion[] {
  const { limit = 10, includeUnavailable = false, exclude = [], minScore = 0 } = options;
  if (Number.isNaN(limit) || limit < 1 || Number.isNaN(minScore)) return [];
  const maxResults = Math.floor(limit);

  const excludeSet = new Set<string>(exclude);
  const seen = new Set<string>([target.id]);
  const targetPrimary = new Set<Muscle>(target.primaryMuscles);
  const targetSecondary = new Set<Muscle>(target.secondaryMuscles);
  const scored: ScoredSuggestion[] = [];

  for (const candidate of candidates) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    if (excludeSet.has(candidate.id)) continue;

    const fits = fitsGym(candidate, gym);
    if (!includeUnavailable && !fits) continue;

    const candPrimary = new Set<Muscle>(candidate.primaryMuscles);
    const sharesPrimary = shareAny(targetPrimary, candPrimary);
    const sameNonNullPattern =
      target.movementPattern !== null &&
      candidate.movementPattern !== null &&
      target.movementPattern === candidate.movementPattern;

    let reason: SubstituteReason | null = null;
    if (sameNonNullPattern && (COMPOUND_PATTERN_SET.has(target.movementPattern) || sharesPrimary)) {
      reason = 'samePattern';
    } else if (
      sharesPrimary &&
      candidate.movementPattern !== 'conditioning' &&
      candidate.movementPattern !== 'mobility'
    ) {
      reason = 'sharedPrimary';
    }
    if (reason === null) continue;

    const candSecondary = new Set<Muscle>(candidate.secondaryMuscles);
    let rawScore =
      jaccard(targetPrimary, candPrimary, 0) * SUBSTITUTE_WEIGHTS.primaryMuscles +
      jaccard(targetSecondary, candSecondary, 1) * SUBSTITUTE_WEIGHTS.secondaryMuscles +
      loadTypePoints(target.loadType, candidate.loadType);
    if (
      target.mechanic != null &&
      candidate.mechanic != null &&
      target.mechanic === candidate.mechanic
    ) {
      rawScore += SUBSTITUTE_WEIGHTS.mechanic;
    }
    if (target.unilateral === candidate.unilateral) {
      rawScore += SUBSTITUTE_WEIGHTS.unilateral;
    }
    if (target.force != null && candidate.force != null && target.force === candidate.force) {
      rawScore += SUBSTITUTE_WEIGHTS.force;
    }

    const score = Math.round(rawScore * 100) / 100;
    if (score < minScore) continue;

    scored.push({ id: candidate.id, name: candidate.name, fits, score, reason });
  }

  scored.sort(
    (a, b) =>
      (a.reason === b.reason ? 0 : a.reason === 'samePattern' ? -1 : 1) ||
      b.score - a.score ||
      compareCodeUnits(a.name, b.name) ||
      compareCodeUnits(a.id, b.id),
  );

  return scored.slice(0, maxResults).map(({ id, fits, score, reason }) => ({
    id,
    fits,
    score,
    reason,
  }));
}

/**
 * Rep range for a weighted slot adapted into a reps-only bodyweight exercise: rounds `slotMin` to the nearest
 * whole rep (`null`, `undefined` and `NaN` read as `BODYWEIGHT_REP_MIN`), clamps `min` to
 * `[BODYWEIGHT_REP_MIN, BODYWEIGHT_REP_MAX]`, and sets `max = BODYWEIGHT_REP_MAX`.
 */
export function bodyweightRepTarget(slotMin: number | null | undefined): {
  min: number;
  max: number;
} {
  const raw = slotMin == null || Number.isNaN(slotMin) ? BODYWEIGHT_REP_MIN : Math.round(slotMin);
  const min = Math.min(BODYWEIGHT_REP_MAX, Math.max(BODYWEIGHT_REP_MIN, raw));
  return { min, max: BODYWEIGHT_REP_MAX };
}
