/**
 * Derived data cache (ARCHITECTURE §6). Derived values are recomputed on each device and never synced.
 *
 * A cached row stores `{key, calcVersion, inputs, value, computedAt}`, where `inputs` holds the
 * `meta.tableVersions` of each input table read **before** the compute ran. A write that lands while a compute is
 * running therefore leaves the row looking stale, so the next read recomputes: the cache can be conservatively stale,
 * never wrongly fresh.
 *
 * Rules for compute functions: read through the database (never from React state), return a structured-cloneable
 * value, and bump `calcVersion` whenever the algorithm changes (the math lives in `packages/core`).
 */
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { errorCode, log } from '../lib/log.ts';
import { runWhenIdle } from '../lib/idle.ts';
import { getDb } from './open.ts';
import { getTableVersions } from './meta.ts';
import type { CastironDb, DerivedRow } from './schema.ts';

/** Computes a derived value from the database. */
export type DerivedCompute<V> = (db: CastironDb) => Promise<V>;

/** The input-table versions a value depends on (missing tables count as version 0). */
export function inputVersions(
  versions: Readonly<Record<string, number>>,
  inputTables: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const table of inputTables) out[table] = versions[table] ?? 0;
  return out;
}

/** True when `row` was computed by `calcVersion` from the current versions of every input table. */
export function isDerivedFresh(
  row: DerivedRow | undefined,
  calcVersion: number,
  inputTables: readonly string[],
  versions: Readonly<Record<string, number>>,
): row is DerivedRow {
  if (row?.calcVersion !== calcVersion) return false;
  for (const table of inputTables) {
    if (!Object.hasOwn(row.inputs, table) || row.inputs[table] !== (versions[table] ?? 0))
      return false;
  }
  return true;
}

async function readState(
  db: CastironDb,
  key: string,
): Promise<{
  key: string;
  row: DerivedRow | undefined;
  versions: Readonly<Record<string, number>>;
}> {
  return db.transaction('r', ['derived', 'meta'], async () => ({
    key,
    row: await db.derived.get(key),
    versions: await getTableVersions(db),
  }));
}

/** Computes that are running, by key and input signature, so concurrent callers share one compute. */
const inFlight = new Map<string, Promise<unknown>>();

function signature(
  key: string,
  calcVersion: number,
  inputs: Readonly<Record<string, number>>,
): string {
  return `${key}|${String(calcVersion)}|${JSON.stringify(inputs)}`;
}

/**
 * Returns the cached value of `key` when `calcVersion` and every input table's `meta.tableVersions` match;
 * otherwise runs `compute`, stores the result and returns it. Concurrent calls for the same key and versions share
 * one compute. A failing compute rejects and stores nothing.
 */
export async function getDerived<V>(
  key: string,
  inputTables: readonly string[],
  calcVersion: number,
  compute: DerivedCompute<V>,
  db: CastironDb = getDb(),
): Promise<V> {
  const { row, versions } = await readState(db, key);
  if (isDerivedFresh(row, calcVersion, inputTables, versions)) return row.value as V;
  const inputs = inputVersions(versions, inputTables);
  const sig = signature(key, calcVersion, inputs);
  const running = inFlight.get(sig);
  if (running !== undefined) return running as Promise<V>;
  const promise = (async () => {
    try {
      const value = await compute(db);
      const next: DerivedRow = { key, calcVersion, inputs, value, computedAt: Date.now() };
      await db.derived.put(next);
      return value;
    } finally {
      inFlight.delete(sig);
    }
  })();
  inFlight.set(sig, promise);
  return promise;
}

/** Drops cached values: one key, or every key when `key` is omitted. The next read recomputes. */
export async function clearDerived(key?: string, db: CastironDb = getDb()): Promise<void> {
  if (key === undefined) await db.derived.clear();
  else await db.derived.delete(key);
}

/** What {@link useDerived} returns. */
export interface DerivedState<V> {
  /** The stored value (possibly stale), or `undefined` before the first compute finished. */
  readonly value: V | undefined;
  /**
   * - `loading`: the cache row hasn't been read yet;
   * - `computing`: no stored value yet; one is being computed;
   * - `stale`: `value` is from older inputs or an older `calcVersion`; a recompute is scheduled at idle;
   * - `fresh`: `value` is current;
   * - `error`: the last compute failed (logged); `value` is the last stored value, if any.
   */
  readonly status: 'loading' | 'computing' | 'stale' | 'fresh' | 'error';
  /** True when `value` should be treated as provisional (`computing`, `stale` or `error`). */
  readonly stale: boolean;
}

/** Options of {@link useDerived}. */
export interface UseDerivedOptions {
  /**
   * `true` (default): every write to an input table schedules a recompute. `false`: recompute at most once per
   * mount, plus whenever there is no value to show. For screens that write an input table often while the value
   * cannot change (the workout logger ticks sets of the active workout, which `exerciseStats` ignores), so each
   * write doesn't re-read whole tables (K68). The value then stays `stale` until the next mount.
   */
  readonly revalidateOnWrite?: boolean;
  /**
   * `true`: the first compute of this mount starts at once, not at idle, because the screen waits for it before it
   * shows (Today's cards, TODAY-STILL). Later writes still recompute at idle. Default `false`.
   */
  readonly firstAtOnce?: boolean;
}

/**
 * Stale-while-revalidate access to a derived value (§6): renders the stored value at once, then recomputes at idle
 * (`requestIdleCallback`, `setTimeout` fallback) when `calcVersion` or an input table's version changed. Re-renders
 * when any tab stores a new value. `compute` may change identity between renders; the latest one is used.
 */
export function useDerived<V>(
  key: string,
  inputTables: readonly string[],
  calcVersion: number,
  compute: DerivedCompute<V>,
  options: UseDerivedOptions = {},
): DerivedState<V> {
  const revalidateOnWrite = options.revalidateOnWrite ?? true;
  const firstAtOnce = options.firstAtOnce ?? false;
  // The keys whose compute has started during this mount (not when it was only scheduled: a cancelled idle callback
  // must not count, or a write before idle would leave the value of an older mount for good). Kept per key, so a
  // `key` change (the logger's inspector follows the focused exercise) starts with the new key unset.
  const computedKeys = useRef(new Set<string>());
  // With `revalidateOnWrite: false`: the key whose compute has no stored value to show yet, so writes that land
  // meanwhile (the logger's ticks) don't each start another full read of the input tables (K96b). Cleared when the
  // stored value shows, or when the compute fails (the `failed` change then re-runs the effect for a retry). Another
  // key's compute never holds back this key's.
  const awaitingKey = useRef<string | null>(null);
  const computeRef = useRef(compute);
  useEffect(() => {
    computeRef.current = compute;
  });
  const inputsKey = inputTables.join(',');
  const live = useLiveQuery(() => readState(getDb(), key), [key]);
  // After a `key` change, useLiveQuery returns the previous key's state until the new read lands: that counts as
  // loading, so no frame shows the old key's value or marks the new key fresh.
  const state = live?.key === key ? live : undefined;
  const [failed, setFailed] = useState<string | null>(null);

  const fresh =
    state !== undefined && isDerivedFresh(state.row, calcVersion, inputTables, state.versions);
  const sig =
    state === undefined
      ? null
      : signature(key, calcVersion, inputVersions(state.versions, inputTables));

  const hasValue = state?.row?.calcVersion === calcVersion;

  useEffect(() => {
    // A compute of the previous key no longer holds anything back, and its late failure is not this key's.
    if (awaitingKey.current !== key) awaitingKey.current = null;
    if (sig === null) return;
    if (hasValue) awaitingKey.current = null;
    if (fresh) {
      // A current value counts as this mount's compute of the key.
      computedKeys.current.add(key);
      return;
    }
    if (failed === sig) return;
    if (
      !revalidateOnWrite &&
      (awaitingKey.current === key || (computedKeys.current.has(key) && hasValue))
    ) {
      return;
    }
    let active = true;
    const tables = inputsKey === '' ? [] : inputsKey.split(',');
    const schedule =
      firstAtOnce && !computedKeys.current.has(key)
        ? (run: () => void) => {
            run();
            return () => {};
          }
        : runWhenIdle;
    const cancel = schedule(() => {
      computedKeys.current.add(key);
      if (!revalidateOnWrite && !hasValue) awaitingKey.current = key;
      getDerived(key, tables, calcVersion, (db) => computeRef.current(db)).catch((err: unknown) => {
        log('error', 'derived', 'compute.failed', { key, error: errorCode(err) });
        if (awaitingKey.current === key) {
          // No other compute of this key was scheduled while this one ran, so this failure must re-run the effect.
          awaitingKey.current = null;
          setFailed(sig);
        } else if (active) setFailed(sig);
        // Otherwise the hook has moved on (another key, or newer versions that scheduled their own compute).
      });
    });
    return () => {
      active = false;
      cancel();
    };
  }, [sig, fresh, failed, key, calcVersion, inputsKey, revalidateOnWrite, hasValue, firstAtOnce]);

  if (state === undefined) return { value: undefined, status: 'loading', stale: true };
  // A value from another calcVersion may have another shape, so it is never shown.
  const value = state.row?.calcVersion === calcVersion ? (state.row.value as V) : undefined;
  if (fresh) return { value, status: 'fresh', stale: false };
  if (failed === sig) return { value, status: 'error', stale: true };
  return { value, status: value === undefined ? 'computing' : 'stale', stale: true };
}
