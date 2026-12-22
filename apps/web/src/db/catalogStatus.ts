/**
 * The catalog's status for the UI and the entry points of the catalog loader (ARCHITECTURE §3.2, §11).
 *
 * Kept small on purpose: the loader and B2's bundle schemas (`catalog.ts`) load with a dynamic `import()` the first
 * time a load runs, at idle after the first render, so they never weigh on the initial route (§16).
 *
 * A default load runs in the catalog worker (`catalogWorker.ts`, PERF-K99), so it puts no long task on the main
 * thread; when the worker cannot run, the same load runs in-process. A load with options (tests) runs in-process.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { errorCode, log } from '../lib/log.ts';
import type { CatalogLoadOptions, CatalogLoadResult } from './catalog.ts';
import { getMeta, type CatalogMeta } from './meta.ts';
import { getDb } from './open.ts';

export type { CatalogLoadOptions, CatalogLoadResult } from './catalog.ts';

/**
 * - `loading`: no catalog has been loaded on this device yet, and a load is pending or running. Search shows "Food
 *   database is loading".
 * - `ready`: a catalog is stored and usable (a newer release may be loading in the background).
 * - `error`: no catalog is stored and the last load failed; `reloadCatalog()` retries.
 */
export type CatalogStatus = 'loading' | 'ready' | 'error';

export interface CatalogStatusValue {
  readonly status: CatalogStatus;
  /** The stored catalog's release (`manifest.upc.release`), or null before the first load. */
  readonly release: string | null;
  /** The stored catalog's source: `full` or `fixtures`; null before the first load. */
  readonly source: string | null;
  /** False while the `meta.catalog` live query has not answered yet; true once answered (K65 n-4). */
  readonly resolved: boolean;
}

/** This context's load state. Other tabs see the stored catalog through `meta.catalog`. */
export interface CatalogLoadState {
  readonly running: boolean;
  /** The last load's result in this context, or null before one finished. */
  readonly lastResult: CatalogLoadResult | null;
}

const INITIAL_STATE: CatalogLoadState = { running: false, lastResult: null };
let loadState: CatalogLoadState = INITIAL_STATE;
const listeners = new Set<() => void>();
let inflight: Promise<CatalogLoadResult> | null = null;

function setLoadState(next: CatalogLoadState): void {
  loadState = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** This context's load state, for code outside React. */
export function getCatalogLoadState(): CatalogLoadState {
  return loadState;
}

/**
 * Runs the catalog load (see `catalog.ts`) and resolves with its result. Never rejects. While a load is running in
 * this context, a second call joins it instead of starting another.
 */
export function loadCatalog(options: CatalogLoadOptions = {}): Promise<CatalogLoadResult> {
  if (inflight !== null) return inflight;
  setLoadState({ ...loadState, running: true });
  const run = runLoad(options)
    .catch((err: unknown): CatalogLoadResult => {
      // The loader chunk itself failed to load (offline before it was cached, or a stale deploy).
      log('error', 'catalog', 'failed', { reason: 'chunk', error: errorCode(err) });
      return 'failed';
    })
    .then((result) => {
      inflight = null;
      setLoadState({ running: false, lastResult: result });
      return result;
    });
  inflight = run;
  return run;
}

/**
 * Runs a default load in the catalog worker, falling back to an in-process load when the worker gives no result (no
 * `Worker` or `BroadcastChannel`, a failed start, a worker error, a timeout, a worker scope without the APIs the load
 * needs, or a client chunk that failed to load). A `failed` result from the worker is a data or network failure and
 * is final: it is not run twice.
 */
async function runLoad(options: CatalogLoadOptions): Promise<CatalogLoadResult> {
  if (Object.keys(options).every((key) => key === 'verifyCounts')) {
    const result = await import('./catalogWorker.ts')
      .then((client) => client.runCatalogLoadInWorker(undefined, options.verifyCounts))
      .catch((err: unknown) => {
        log('warn', 'catalog', 'worker.failed', { reason: 'import', error: errorCode(err) });
        return null;
      });
    if (result !== null) return result;
  }
  const loader = await import('./catalog.ts');
  return loader.runCatalogLoad(options);
}

/** B8's Diagnostics "Reload data bundles": waits for any startup load so it cannot skip verification. */
export function reloadCatalog(options: CatalogLoadOptions = {}): Promise<CatalogLoadResult> {
  if (inflight !== null) return inflight.then(() => reloadCatalog(options));
  return loadCatalog({ ...options, verifyCounts: true });
}

/** The status shown for a stored catalog row and this context's load state. Pure, for tests and the hook. */
export function catalogStatusOf(
  catalog: CatalogMeta | null | undefined,
  state: CatalogLoadState,
): CatalogStatusValue {
  if (catalog !== null && catalog !== undefined) {
    return { status: 'ready', release: catalog.release, source: catalog.source, resolved: true };
  }
  const failed = !state.running && state.lastResult === 'failed';
  return {
    status: failed ? 'error' : 'loading',
    release: null,
    source: null,
    resolved: catalog !== undefined,
  };
}

/** The catalog status, live: it follows `meta.catalog` in every tab and this context's load. */
export function useCatalogStatus(): CatalogStatusValue {
  const state = useSyncExternalStore(subscribe, getCatalogLoadState, getCatalogLoadState);
  const catalog = useLiveQuery(async () => (await getMeta(getDb(), 'catalog')) ?? null, []);
  return catalogStatusOf(catalog, state);
}

/** Forgets this context's load state. For tests. */
export function resetCatalogLoadState(): void {
  inflight = null;
  setLoadState(INITIAL_STATE);
}
