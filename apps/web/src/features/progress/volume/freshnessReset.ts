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
  /** The exact map that was stored before, for Undo. */
  readonly previous: FreshnessResets;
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
    const previous: FreshnessResets = { ...current.freshnessResets };
    await put('settings', { ...current, freshnessResets: withReset(previous, muscle, nowMs) });
    return { previous };
  });
}

/** Writes back exactly the map that was stored before a reset. */
export function restoreResets(previous: FreshnessResets): Promise<void> {
  return serialized(async () => {
    const current = await getSettings();
    await put('settings', { ...current, freshnessResets: { ...previous } });
  });
}
