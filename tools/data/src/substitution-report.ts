/**
 * Pure report computations for exercise apparatus breakdowns, template substitution previews, and
 * ranked automatic-fallback diagnostics across gym presets (PRD PG-8, ON-3, TR-8; B2b §9).
 *
 * Pure and deterministic: no `Date`, randomness, I/O or input mutation.
 */
import {
  APPARATUS,
  MOVEMENT_PATTERNS,
  type Apparatus,
  type MovementPattern,
} from '@castiron/core/schema';
import {
  SUBSTITUTE_MIN_SCORE,
  TEMPLATE_EXERCISE_IDS,
  fitsGym,
  gymFromPreset,
  rankSubstitutes,
  substituteFor,
  type GymLike,
  type SubstitutionCandidate,
  type SubstitutionResult,
} from '@castiron/core/training';

export const REPORT_GYM_IDS = [
  'fullGym',
  'homeGym',
  'dumbbellsBench',
  'bodyweight',
  'bodyweightPullUpBar',
] as const;
export type ReportGymId = (typeof REPORT_GYM_IDS)[number];

/** Canonical five gym profiles evaluated by `substitutionPreview` and `fallback` (B2b §9). */
export const REPORT_GYMS: Readonly<Record<ReportGymId, GymLike>> = Object.freeze({
  fullGym: gymFromPreset('fullGym', {
    id: '00000000-0000-4000-8000-000000000301',
    name: 'Full gym',
  }),
  homeGym: gymFromPreset('homeGym', {
    id: '00000000-0000-4000-8000-000000000302',
    name: 'Home gym',
  }),
  dumbbellsBench: gymFromPreset('dumbbellsBench', {
    id: '00000000-0000-4000-8000-000000000303',
    name: 'Dumbbells & bench',
  }),
  bodyweight: gymFromPreset('bodyweight', {
    id: '00000000-0000-4000-8000-000000000304',
    name: 'Bodyweight',
  }),
  bodyweightPullUpBar: gymFromPreset('bodyweight', {
    id: '00000000-0000-4000-8000-000000000305',
    name: 'Bodyweight + pull-up bar',
    extras: ['pullUpBar'],
  }),
});

export const SCORE_BUCKETS = ['30', '40', '50', '60', '70', '80', '90', '100'] as const;
export type ScoreBucket = (typeof SCORE_BUCKETS)[number];

export type SubstitutionPreviewCell = 'fits' | SubstitutionResult | null;

export type SubstitutionPreviewReport = Record<
  string,
  Record<ReportGymId, SubstitutionPreviewCell>
>;

export interface LowestAutomaticPick {
  readonly from: string;
  readonly to: string;
  readonly score: number;
}

export interface GymFallbackReport {
  readonly notFitting: number;
  readonly byReason: {
    readonly chain: number;
    readonly samePattern: number;
    readonly sharedPrimary: number;
    readonly null: number;
  };
  readonly scoreBuckets: Record<ScoreBucket, number>;
  readonly lowestPicks: readonly LowestAutomaticPick[];
}

export type FallbackReport = Record<ReportGymId, GymFallbackReport>;

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Maps an automatic substitute score to its 10-point histogram bucket (`"30"` holds `30–39.99`,
 * `"90"` holds `90–99.99`, `"100"` holds `100`), or `null` when below `SUBSTITUTE_MIN_SCORE` (30).
 */
export function scoreBucketFor(score: number): ScoreBucket | null {
  if (Number.isNaN(score) || score < SUBSTITUTE_MIN_SCORE) return null;
  if (score >= 100) return '100';
  const bucket = String(Math.floor(score / 10) * 10);
  return (SCORE_BUCKETS as readonly string[]).includes(bucket) ? (bucket as ScoreBucket) : null;
}

/** Counts exercises needing each `Apparatus`, plus `none` for exercises needing no apparatus. */
export function computeNeedsBreakdown(
  exercises: readonly { readonly needs?: readonly Apparatus[] | undefined }[],
): Record<Apparatus | 'none', number> {
  const counts: Record<Apparatus | 'none', number> = {
    rack: 0,
    bench: 0,
    pullUpBar: 0,
    dipBars: 0,
    none: 0,
  };
  for (const ex of exercises) {
    const needs = ex.needs ?? [];
    if (needs.length === 0) {
      counts.none++;
      continue;
    }
    for (const app of APPARATUS) {
      if (needs.includes(app)) {
        counts[app]++;
      }
    }
  }
  return counts;
}

/** Counts exercises per `MovementPattern`. */
export function computeMovementPatternBreakdown(
  exercises: readonly { readonly movementPattern: MovementPattern }[],
): Record<MovementPattern, number> {
  const counts = Object.fromEntries(MOVEMENT_PATTERNS.map((mp) => [mp, 0])) as Record<
    MovementPattern,
    number
  >;
  for (const ex of exercises) {
    if (Object.hasOwn(counts, ex.movementPattern)) {
      counts[ex.movementPattern]++;
    }
  }
  return counts;
}

/**
 * Computes `substitutionPreview` across all five report gyms for every id in `templateIds`:
 * `"fits"` when the exercise itself fits the gym, `{ id, reason }` when `substituteFor` finds a
 * substitute, or `null` when none fits.
 */
export function computeSubstitutionPreview(
  exercises: readonly SubstitutionCandidate[],
  templateIds: readonly string[] = TEMPLATE_EXERCISE_IDS,
): SubstitutionPreviewReport {
  const lookup = new Map<string, SubstitutionCandidate>(exercises.map((e) => [e.id, e]));
  const preview: SubstitutionPreviewReport = {};

  for (const templateId of templateIds) {
    const target = lookup.get(templateId);
    const perGym = {} as Record<ReportGymId, SubstitutionPreviewCell>;
    for (const gymId of REPORT_GYM_IDS) {
      const gym = REPORT_GYMS[gymId];
      if (target !== undefined && fitsGym(target, gym)) {
        perGym[gymId] = 'fits';
      } else {
        perGym[gymId] = substituteFor(templateId, gym, lookup);
      }
    }
    preview[templateId] = perGym;
  }

  return preview;
}

/**
 * Computes per-gym `fallback` statistics over every catalog exercise that does not fit the gym:
 * total `notFitting`, `substituteFor` counts per reason (`chain`, `samePattern`, `sharedPrimary`,
 * `null`), 10-point score buckets of automatic (non-chain) picks, and the `lowestLimit` (default 20)
 * lowest-scoring automatic picks in ascending score order.
 */
export function computeFallbackReport(
  exercises: readonly SubstitutionCandidate[],
  options: { readonly lowestLimit?: number } = {},
): FallbackReport {
  const lowestLimit = options.lowestLimit ?? 20;
  const lookup = new Map<string, SubstitutionCandidate>(exercises.map((e) => [e.id, e]));
  const report = {} as FallbackReport;

  for (const gymId of REPORT_GYM_IDS) {
    const gym = REPORT_GYMS[gymId];
    let notFitting = 0;
    let chainCount = 0;
    let samePatternCount = 0;
    let sharedPrimaryCount = 0;
    let nullCount = 0;
    const scoreBuckets: Record<ScoreBucket, number> = {
      '30': 0,
      '40': 0,
      '50': 0,
      '60': 0,
      '70': 0,
      '80': 0,
      '90': 0,
      '100': 0,
    };
    const autoPicks: LowestAutomaticPick[] = [];

    for (const ex of exercises) {
      if (fitsGym(ex, gym)) continue;
      notFitting++;

      const sub = substituteFor(ex.id, gym, lookup);
      if (sub === null) {
        nullCount++;
        continue;
      }
      if (sub.reason === 'chain') {
        chainCount++;
        continue;
      }

      if (sub.reason === 'samePattern') {
        samePatternCount++;
      } else {
        sharedPrimaryCount++;
      }

      const ranked = rankSubstitutes(ex, lookup.values(), gym, {
        limit: Number.POSITIVE_INFINITY,
        exclude: [ex.id],
        minScore: SUBSTITUTE_MIN_SCORE,
      });
      const matched = ranked.find((r) => r.id === sub.id);
      const score = matched?.score ?? SUBSTITUTE_MIN_SCORE;
      const bucket = scoreBucketFor(score);
      if (bucket !== null) {
        scoreBuckets[bucket]++;
      }
      autoPicks.push({ from: ex.id, to: sub.id, score });
    }

    autoPicks.sort(
      (a, b) =>
        a.score - b.score || compareCodeUnits(a.from, b.from) || compareCodeUnits(a.to, b.to),
    );

    report[gymId] = {
      notFitting,
      byReason: {
        chain: chainCount,
        samePattern: samePatternCount,
        sharedPrimary: sharedPrimaryCount,
        null: nullCount,
      },
      scoreBuckets,
      lowestPicks: autoPicks.slice(0, lowestLimit),
    };
  }

  return report;
}
