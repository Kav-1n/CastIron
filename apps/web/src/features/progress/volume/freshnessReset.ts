/**
 * The writer of `settings.freshnessResets` (B7b deliverable 5). One `put` of the settings singleton; the whole
 * record is the sync merge unit (K15: two devices resetting different muscles at once can lose one reset).
 */
import { FRESHNESS_RESETS_MAX, MUSCLES, MUSCLE_SLUG_RE } from '@castiron/core/schema';
import { getSettings, put } from '@/db';

export type FreshnessResets = Readonly<Record<string, number>>;

const KNOWN = new Set<string>(MUSCLES);

/**
 * `resets` with `slug` set to `at`, capped at 64 keys. When a new key would be the 65th, the oldest key that is not
 * a known muscle goes first (an unknown key can only be junk from a newer version), otherwise the oldest timestamp.
 */
export function withReset(
  resets: FreshnessResets,
  slug: string,
  at: number,
): Record<string, number> {
  const next: Record<string, number> = { ...resets, [slug]: at };
  const keys = Object.keys(next);
  if (keys.length <= FRESHNESS_RESETS_MAX) return next;
  const candidates = keys.filter((k) => k !== slug);
  const unknown = candidates.filter((k) => !KNOWN.has(k));
  const pool = unknown.length > 0 ? unknown : candidates;
  let oldest = pool[0];
  for (const key of pool) {
    if ((next[key] ?? 0) < (next[oldest ?? key] ?? 0)) oldest = key;
  }
  if (oldest === undefined) return next;
  return Object.fromEntries(Object.entries(next).filter(([key]) => key !== oldest));
}

export interface ResetOutcome {
  /** What the muscle's key held before this reset (`undefined` when it had none), for Undo. */
  readonly previousAt: number | undefined;
  /** The time this reset wrote. Undo only acts while the stored value is still this one. */
  readonly resetAt: number;
}

/**
 * Every write goes through this one chain: each reads the settings only after the one before it has stored, so two
 * quick resets both persist (a plain read-modify-write would let the second overwrite the first).
 */
let chain: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task);
  chain = run.catch(() => undefined);
  return run;
}

/** Marks a muscle 100% fresh now. Rejects (nothing written) for a name that is not a valid slug. */
export function resetMuscle(muscle: string, nowMs: number = Date.now()): Promise<ResetOutcome> {
  if (!MUSCLE_SLUG_RE.test(muscle)) {
    return Promise.reject(new Error(`Not a muscle name: ${muscle.slice(0, 40)}`));
  }
  return serialized(async () => {
    const current = await getSettings();
    const previousAt = current.freshnessResets[muscle];
    await put('settings', {
      ...current,
      freshnessResets: withReset(current.freshnessResets, muscle, nowMs),
    });
    return { previousAt, resetAt: nowMs };
  });
}

/**
 * Undoes one reset: puts back (or removes) only that muscle's key, and only while the stored value is still the one
 * this reset wrote. A later reset of another muscle is kept; a later reset of the same muscle wins, so the older Undo
 * changes nothing. Resolves `true` when it wrote, `false` when there was nothing to undo.
 */
export function undoMuscleReset(muscle: string, outcome: ResetOutcome): Promise<boolean> {
  return serialized(async () => {
    const current = await getSettings();
    if (current.freshnessResets[muscle] !== outcome.resetAt) return false;
    const others = Object.entries(current.freshnessResets).filter(([key]) => key !== muscle);
    const next: Record<string, number> =
      outcome.previousAt === undefined
        ? Object.fromEntries(others)
        : { ...Object.fromEntries(others), [muscle]: outcome.previousAt };
    await put('settings', { ...current, freshnessResets: next });
    return true;
  });
}
