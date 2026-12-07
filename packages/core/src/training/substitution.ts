/**
 * Curated exercise substitution chains, single-exercise substitution, routine adaptation and chain
 * validation helpers for the plan maker (PRD PG-8, TR-8).
 *
 * Pure and deterministic: no `Date`, randomness, I/O or globals.
 */
import { deepFreeze } from '../schema/define.ts';
import {
  fitsGym,
  rankSubstitutes,
  type ExerciseRequirement,
  type GymLike,
  type SubstituteReason,
  type SubstitutionCandidate,
} from './gym-fit.ts';

/**
 * The 22 catalog exercises used across the five built-in program templates (PPL, Upper/Lower, Full Body,
 * 5/3/1, GZCLP; PRD PG-2, PG-8). B6b-1 tests that its templates use this exact set; B2b fails the data
 * build if any id is missing from the catalog.
 */
export const TEMPLATE_EXERCISE_IDS: readonly string[] = deepFreeze([
  'fx:Barbell_Squat',
  'fx:Barbell_Bench_Press_-_Medium_Grip',
  'fx:Barbell_Deadlift',
  'fx:Barbell_Shoulder_Press',
  'fx:Bent_Over_Barbell_Row',
  'fx:Romanian_Deadlift',
  'fx:Front_Barbell_Squat',
  'fx:Barbell_Incline_Bench_Press_-_Medium_Grip',
  'fx:Close-Grip_Front_Lat_Pulldown',
  'fx:Pullups',
  'fx:Seated_Cable_Rows',
  'fx:Dumbbell_Bench_Press',
  'fx:Dumbbell_Shoulder_Press',
  'fx:Leg_Press',
  'fx:Lying_Leg_Curls',
  'fx:Leg_Extensions',
  'fx:Side_Lateral_Raise',
  'fx:Face_Pull',
  'fx:Barbell_Curl',
  'fx:EZ-Bar_Skullcrusher',
  'fx:Seated_Calf_Raise',
  'fx:Hanging_Leg_Raise',
] as const);

const DEADLIFT_CHAIN = [
  'fx:Smith_Machine_Stiff-Legged_Deadlift',
  'fx:cs-dumbbell-romanian-deadlift',
  'fx:Stiff-Legged_Dumbbell_Deadlift',
  'fx:Kettlebell_One-Legged_Deadlift',
  'fx:Pull_Through',
  'fx:Band_Good_Morning',
  'fx:Single_Leg_Glute_Bridge',
] as const;

/**
 * Curated fallback chains for every template exercise, ordered closest first (PRD PG-8).
 *
 * Construction order: same movement pattern first, then the variant needing the least extra kit (Smith,
 * machine, cable), then dumbbell and kettlebell, then band, then bodyweight. An exercise's requirement set
 * is its `equipment` (empty for `bodyweight`) plus its `needs`; `fitsGym` is true iff the gym has the whole
 * set. Any member whose requirement set contains the head's can never be picked (whenever it fits, the head
 * fits too), so such members are omitted — for example, front squat is omitted from back squat's chain
 * because both need a barbell and a rack. `Chin-Up` ends both row chains so a bodyweight gym with a pull-up
 * bar still trains the back.
 */
export const SUBSTITUTION_CHAINS: Readonly<Record<string, readonly string[]>> = deepFreeze({
  'fx:Barbell_Squat': [
    'fx:Smith_Machine_Squat',
    'fx:Hack_Squat',
    'fx:Leg_Press',
    'fx:Goblet_Squat',
    'fx:Dumbbell_Squat',
    'fx:Split_Squat_with_Dumbbells',
    'fx:Squats_-_With_Bands',
    'fx:Bodyweight_Squat',
    'fx:Bodyweight_Walking_Lunge',
  ],
  'fx:Front_Barbell_Squat': [
    'fx:Smith_Machine_Squat',
    'fx:Hack_Squat',
    'fx:Leg_Press',
    'fx:Goblet_Squat',
    'fx:Front_Squats_With_Two_Kettlebells',
    'fx:Dumbbell_Squat',
    'fx:Squats_-_With_Bands',
    'fx:Bodyweight_Squat',
  ],
  'fx:Barbell_Bench_Press_-_Medium_Grip': [
    'fx:Smith_Machine_Bench_Press',
    'fx:Dumbbell_Bench_Press',
    'fx:Machine_Bench_Press',
    'fx:Cable_Chest_Press',
    'fx:Bench_Press_-_With_Bands',
    'fx:Alternating_Floor_Press',
    'fx:Dips_-_Chest_Version',
    'fx:Pushups',
  ],
  'fx:Barbell_Incline_Bench_Press_-_Medium_Grip': [
    'fx:Smith_Machine_Incline_Bench_Press',
    'fx:Incline_Dumbbell_Press',
    'fx:Leverage_Incline_Chest_Press',
    'fx:Incline_Cable_Chest_Press',
    'fx:Bench_Press_-_With_Bands',
    'fx:Decline_Push-Up',
    'fx:Pushups',
  ],
  'fx:Dumbbell_Bench_Press': [
    'fx:Barbell_Bench_Press_-_Medium_Grip',
    'fx:Smith_Machine_Bench_Press',
    'fx:Machine_Bench_Press',
    'fx:Cable_Chest_Press',
    'fx:Bench_Press_-_With_Bands',
    'fx:Alternating_Floor_Press',
    'fx:Dips_-_Chest_Version',
    'fx:Pushups',
  ],
  'fx:Barbell_Deadlift': [...DEADLIFT_CHAIN],
  'fx:Romanian_Deadlift': [...DEADLIFT_CHAIN],
  'fx:Barbell_Shoulder_Press': [
    'fx:Smith_Machine_Overhead_Shoulder_Press',
    'fx:Machine_Shoulder_Military_Press',
    'fx:Dumbbell_Shoulder_Press',
    'fx:Two-Arm_Kettlebell_Military_Press',
    'fx:Cable_Shoulder_Press',
    'fx:Shoulder_Press_-_With_Bands',
    'fx:cs-pike-push-up',
  ],
  'fx:Dumbbell_Shoulder_Press': [
    'fx:Two-Arm_Kettlebell_Military_Press',
    'fx:Machine_Shoulder_Military_Press',
    'fx:Smith_Machine_Overhead_Shoulder_Press',
    'fx:Barbell_Shoulder_Press',
    'fx:Cable_Shoulder_Press',
    'fx:Shoulder_Press_-_With_Bands',
    'fx:cs-pike-push-up',
  ],
  'fx:Bent_Over_Barbell_Row': [
    'fx:Smith_Machine_Bent_Over_Row',
    'fx:Seated_Cable_Rows',
    'fx:cs-chest-supported-machine-row',
    'fx:Bent_Over_Two-Dumbbell_Row',
    'fx:One-Arm_Dumbbell_Row',
    'fx:Two-Arm_Kettlebell_Row',
    'fx:Inverted_Row',
    'fx:Suspended_Row',
    'fx:Chin-Up',
  ],
  'fx:Seated_Cable_Rows': [
    'fx:cs-chest-supported-machine-row',
    'fx:Leverage_High_Row',
    'fx:Bent_Over_Barbell_Row',
    'fx:cs-pendlay-row',
    'fx:One-Arm_Dumbbell_Row',
    'fx:Bent_Over_Two-Dumbbell_Row',
    'fx:One-Arm_Kettlebell_Row',
    'fx:Inverted_Row',
    'fx:Suspended_Row',
    'fx:Chin-Up',
  ],
  'fx:Close-Grip_Front_Lat_Pulldown': [
    'fx:cs-assisted-pull-up-machine',
    'fx:Pullups',
    'fx:Chin-Up',
    'fx:Band_Assisted_Pull-Up',
    'fx:One-Arm_Dumbbell_Row',
  ],
  'fx:Pullups': [
    'fx:cs-assisted-pull-up-machine',
    'fx:Wide-Grip_Lat_Pulldown',
    'fx:Close-Grip_Front_Lat_Pulldown',
    'fx:One-Arm_Dumbbell_Row',
    'fx:Inverted_Row',
  ],
  'fx:Leg_Press': [
    'fx:Smith_Machine_Squat',
    'fx:Barbell_Squat',
    'fx:Goblet_Squat',
    'fx:Dumbbell_Squat',
    'fx:cs-bulgarian-split-squat',
    'fx:Split_Squat_with_Dumbbells',
    'fx:Dumbbell_Lunges',
    'fx:Squats_-_With_Bands',
    'fx:Bodyweight_Squat',
    'fx:Bodyweight_Walking_Lunge',
  ],
  'fx:Lying_Leg_Curls': [
    'fx:Seated_Band_Hamstring_Curl',
    'fx:Ball_Leg_Curl',
    'fx:Stiff-Legged_Dumbbell_Deadlift',
    'fx:cs-dumbbell-romanian-deadlift',
    'fx:Kettlebell_One-Legged_Deadlift',
    'fx:Romanian_Deadlift',
    'fx:Single_Leg_Glute_Bridge',
  ],
  'fx:Leg_Extensions': [
    'fx:Split_Squat_with_Dumbbells',
    'fx:Goblet_Squat',
    'fx:cs-bulgarian-split-squat',
    'fx:Squats_-_With_Bands',
    'fx:Bodyweight_Squat',
    'fx:Bodyweight_Walking_Lunge',
  ],
  'fx:Side_Lateral_Raise': [
    'fx:Cable_Seated_Lateral_Raise',
    'fx:cs-machine-lateral-raise',
    'fx:Lateral_Raise_-_With_Bands',
  ],
  'fx:Face_Pull': [
    'fx:Reverse_Machine_Flyes',
    'fx:Band_Pull_Apart',
    'fx:Reverse_Flyes',
    'fx:Barbell_Rear_Delt_Row',
    'fx:cs-prone-y-t-w-raise',
  ],
  'fx:Barbell_Curl': [
    'fx:EZ-Bar_Curl',
    'fx:Dumbbell_Bicep_Curl',
    'fx:Hammer_Curls',
    'fx:Standing_Biceps_Cable_Curl',
    'fx:Machine_Bicep_Curl',
    'fx:Chin-Up',
  ],
  'fx:EZ-Bar_Skullcrusher': [
    'fx:Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head',
    'fx:Standing_Overhead_Barbell_Triceps_Extension',
    'fx:Lying_Dumbbell_Tricep_Extension',
    'fx:Standing_Dumbbell_Triceps_Extension',
    'fx:cs-overhead-cable-triceps-extension',
    'fx:Triceps_Pushdown_-_Rope_Attachment',
    'fx:Machine_Triceps_Extension',
    'fx:Kettlebell_Overhead_Triceps_Extension',
    'fx:Band_Skull_Crusher',
    'fx:Dips_-_Triceps_Version',
    'fx:Bench_Dips',
    'fx:Push-Ups_-_Close_Triceps_Position',
  ],
  'fx:Seated_Calf_Raise': [
    'fx:Barbell_Seated_Calf_Raise',
    'fx:Dumbbell_Seated_One-Leg_Calf_Raise',
    'fx:Smith_Machine_Calf_Raise',
    'fx:Standing_Dumbbell_Calf_Raise',
    'fx:Calf_Raises_-_With_Bands',
    'fx:Standing_Barbell_Calf_Raise',
    'fx:cs-single-leg-calf-raise',
  ],
  'fx:Hanging_Leg_Raise': [
    'fx:Knee_Hip_Raise_On_Parallel_Bars',
    'fx:Cable_Reverse_Crunch',
    'fx:Flat_Bench_Lying_Leg_Raise',
    'fx:Reverse_Crunch',
    'fx:Dead_Bug',
  ],
});

/**
 * Lowest `rankSubstitutes` score `substituteFor` accepts when no curated chain member fits, and the `minScore`
 * the swap sheet passes for "Suggested for <gym>". Estimate tuned on the v1 exercise catalog, where scores
 * below 30 were mostly unrelated movements (e.g. a clean scored 0 against a glute bridge) (PRD PG-8, TR-8).
 */
export const SUBSTITUTE_MIN_SCORE = 30;

/**
 * Difficulty ranking for exercise levels, used to guard `substituteFor`'s ranked fallback against suggesting a
 * harder movement than the target when both levels are known. Estimate from free-exercise-db's three levels.
 */
export const SUBSTITUTE_LEVEL_ORDER: Readonly<Record<string, number>> = deepFreeze({
  beginner: 0,
  intermediate: 1,
  expert: 2,
});

export type SubstitutionReason = 'chain' | SubstituteReason;

export interface SubstitutionResult {
  readonly id: string;
  readonly reason: SubstitutionReason;
}

export interface SubstituteForOptions {
  readonly avoid?: Iterable<string>;
}

export interface RoutineReplacement {
  readonly slotIndex: number;
  readonly from: string;
  readonly to: string;
  readonly reason: SubstitutionReason;
}

export interface FitRoutineResult {
  readonly replacements: RoutineReplacement[];
  readonly unfit: number[];
}

export interface UnreachableChainMember {
  readonly head: string;
  readonly member: string;
}

function levelRank(level: string | null | undefined): number | undefined {
  if (level == null || !Object.hasOwn(SUBSTITUTE_LEVEL_ORDER, level)) return undefined;
  return SUBSTITUTE_LEVEL_ORDER[level];
}

/**
 * Picks the closest substitute for `exerciseId` that fits `gym` and is not in `avoid`. Walks
 * `SUBSTITUTION_CHAINS` first, then falls back to `rankSubstitutes` (at or above `SUBSTITUTE_MIN_SCORE` and
 * no harder than the target when both levels are known). Never returns `exerciseId` itself and does not check
 * whether `exerciseId` fits.
 */
export function substituteFor(
  exerciseId: string,
  gym: GymLike | null,
  lookup: ReadonlyMap<string, SubstitutionCandidate>,
  options: SubstituteForOptions = {},
): SubstitutionResult | null {
  const avoidSet = new Set<string>(options.avoid ?? []);
  avoidSet.add(exerciseId);

  const chain = Object.hasOwn(SUBSTITUTION_CHAINS, exerciseId)
    ? SUBSTITUTION_CHAINS[exerciseId]
    : undefined;
  if (chain !== undefined) {
    for (const memberId of chain) {
      if (avoidSet.has(memberId)) continue;
      const candidate = lookup.get(memberId);
      if (candidate === undefined || !fitsGym(candidate, gym)) continue;
      return { id: memberId, reason: 'chain' };
    }
  }

  const target = lookup.get(exerciseId);
  if (target === undefined) return null;

  const ranked = rankSubstitutes(target, lookup.values(), gym, {
    limit: Number.POSITIVE_INFINITY,
    exclude: avoidSet,
    minScore: SUBSTITUTE_MIN_SCORE,
  });
  const targetRank = levelRank(target.level);

  for (const suggestion of ranked) {
    if (targetRank !== undefined) {
      const candidateRank = levelRank(lookup.get(suggestion.id)?.level);
      if (candidateRank !== undefined && candidateRank > targetRank) continue;
    }
    return { id: suggestion.id, reason: suggestion.reason };
  }

  return null;
}

/**
 * Adapts a routine's exercise slots to `gym` without mutating `slots`. Unknown exercises are left alone,
 * kept exercises are added to `avoid` so substitutes never duplicate them, repeated non-fitting exercises
 * reuse the same substitute (memoised by exercise id), and slots with no substitute are listed in `unfit`.
 */
export function fitRoutineToGym(
  slots: readonly { readonly exerciseId: string }[],
  gym: GymLike | null,
  lookup: ReadonlyMap<string, SubstitutionCandidate>,
): FitRoutineResult {
  if (gym === null) return { replacements: [], unfit: [] };

  const avoid = new Set<string>();
  const needsSwap: { readonly slotIndex: number; readonly exerciseId: string }[] = [];

  for (const [slotIndex, slot] of slots.entries()) {
    const candidate = lookup.get(slot.exerciseId);
    if (candidate === undefined) continue;
    if (fitsGym(candidate, gym)) {
      avoid.add(slot.exerciseId);
    } else {
      needsSwap.push({ slotIndex, exerciseId: slot.exerciseId });
    }
  }

  const memo = new Map<string, SubstitutionResult | null>();
  const replacements: RoutineReplacement[] = [];
  const unfit: number[] = [];

  for (const { slotIndex, exerciseId } of needsSwap) {
    const cached = memo.get(exerciseId);
    let sub: SubstitutionResult | null;
    if (cached !== undefined) {
      sub = cached;
    } else {
      sub = substituteFor(exerciseId, gym, lookup, { avoid });
      memo.set(exerciseId, sub);
      if (sub !== null) avoid.add(sub.id);
    }

    if (sub !== null) {
      replacements.push({ slotIndex, from: exerciseId, to: sub.id, reason: sub.reason });
    } else {
      unfit.push(slotIndex);
    }
  }

  return { replacements, unfit };
}

/** Returns the sorted, unique ids (heads and members) in `chains` for which `has(id)` is false. */
export function missingChainIds(
  chains: Readonly<Record<string, readonly string[]>>,
  has: (id: string) => boolean,
): string[] {
  const missing = new Set<string>();
  for (const [head, members] of Object.entries(chains)) {
    if (!has(head)) missing.add(head);
    for (const member of members) {
      if (!has(member)) missing.add(member);
    }
  }
  return [...missing].sort((a, b) => (a < b ? -1 : 1));
}

/**
 * Returns every `{ head, member }` pair in `chains` whose member's requirement set contains the head's
 * (making the member unreachable because whenever it fits a gym, the head fits too). Pairs with an id
 * absent from `lookup` are skipped (`missingChainIds` reports them).
 */
export function unreachableChainMembers(
  chains: Readonly<Record<string, readonly string[]>>,
  lookup: ReadonlyMap<string, ExerciseRequirement>,
): UnreachableChainMember[] {
  const unreachable: UnreachableChainMember[] = [];
  for (const [head, members] of Object.entries(chains)) {
    const headEx = lookup.get(head);
    if (headEx === undefined) continue;
    for (const member of members) {
      const memberEx = lookup.get(member);
      if (memberEx === undefined) continue;
      const memberMinimalGym: GymLike = {
        equipment: memberEx.equipment === 'bodyweight' ? [] : [memberEx.equipment],
        apparatus: memberEx.needs ?? [],
      };
      if (fitsGym(headEx, memberMinimalGym)) {
        unreachable.push({ head, member });
      }
    }
  }
  return unreachable;
}
