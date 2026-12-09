/**
 * The main-thread side of the food search worker (B5a spec "Search worker").
 *
 * One worker per tab, spawned lazily on the first search. Queries carry a sequence token: when a newer query has been
 * sent, an older answer resolves to `null` so a slow result never replaces a newer one ("stale-query cancellation").
 * When workers are unavailable or the worker fails to start, every call resolves to an empty answer and `onError`
 * listeners are told once, so the Add Food screen can fall back to Recent, My foods and Quick add.
 */
import * as Comlink from 'comlink';
import type { FoodUsageMap } from '@castiron/core/nutrition';
import type { FoodHit, SearchApi, SearchOptions, SearchResult } from '@/workers/search.worker';

export type {
  FoodHit,
  MealHit,
  SearchHit,
  SearchKind,
  SearchResult,
} from '@/workers/search.worker';

type AnyApi = Comlink.Remote<SearchApi> | SearchApi;

/** A started worker: its API, and a promise that rejects if the worker fails (pending calls would hang otherwise). */
export interface SearchConnection {
  readonly api: AnyApi;
  readonly failure?: Promise<never>;
  /** Releases the proxy and terminates the worker. */
  readonly close?: () => void;
}

/**
 * Max time `client.refresh()` waits for the worker's re-read before resolving `false` (matches `CATALOG_SYNC_WAIT_MS`
 * in `apps/web/src/workers/search.worker.ts`; kept local because `features/` may import only types from `workers/`).
 */
export const REFRESH_WAIT_MS = 4_000;

/** What `createSearchClient` needs to start a worker; tests pass a fake. */
export type SearchApiFactory = () => SearchConnection;

export interface SearchClient {
  /** Builds the index (idempotent). Resolves to the number of indexed items, or 0 when search is unavailable. */
  ready(): Promise<number>;
  /**
   * Runs a query. Resolves to `null` when a newer query was issued before this one answered. It waits for as long as
   * a refresh in flight takes (see `refresh`), so it sees the refreshed rows.
   */
  search(query: string, options?: SearchOptions): Promise<SearchResult | null>;
  /** Best loggable food per multi-add line. Waits for a refresh in flight, like `search`. */
  matchLines(queries: readonly string[]): Promise<(FoodHit | null)[]>;
  /** Re-ranks by personal use. */
  setUsage(usage: FoodUsageMap): Promise<void>;
  /**
   * Asks the worker to re-read tables now (it also hears every `castiron-data` message on its own). A `search` or
   * `matchLines` issued while a refresh is running waits for it, so it sees the refreshed rows. Resolves to `true`
   * when the worker's re-read succeeded, or `false` when it rejected or the worker failed (K65 r-2).
   */
  refresh(tables: readonly string[]): Promise<boolean>;
  /** True after the worker failed to start or crashed. */
  readonly failed: boolean;
  dispose(): void;
}

function defaultFactory(): SearchConnection {
  const worker = new Worker(new URL('../../../workers/search.worker.ts', import.meta.url), {
    type: 'module',
    name: 'castiron-search',
  });
  const failure = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (event) => {
      event.preventDefault();
      reject(new Error('Food search worker failed'));
    });
  });
  failure.catch(() => undefined);
  const api = Comlink.wrap<SearchApi>(worker);
  return {
    api,
    failure,
    close: () => {
      api[Comlink.releaseProxy]();
      worker.terminate();
    },
  };
}

export function createSearchClient(factory: SearchApiFactory = defaultFactory): SearchClient {
  let connection: SearchConnection | null = null;
  let readyPromise: Promise<number> | null = null;
  let failed = false;
  let sequence = 0;
  // Refreshes that have been sent and not answered yet. A query waits for them: the worker re-reads a table
  // asynchronously, and a query that overtook the re-read would answer from the old index.
  const refreshing = new Set<Promise<void>>();
  const refreshTimers = new Set<ReturnType<typeof setTimeout>>();
  // Per-connection disposal signal for the refresh wait (`refreshesDone()`) only: resolved in `dispose()` so calls
  // waiting on an in-flight refresh wake immediately instead of hanging on a terminated worker (K65 r-3, R2F nit-1).
  // Calls parked inside `ready()` or a remote RPC are not woken (`dispose()` is test-only).
  let resolveDisposed: () => void = () => undefined;
  let disposed = new Promise<void>((resolve) => {
    resolveDisposed = resolve;
  });

  function resetDisposed(): void {
    resolveDisposed();
    disposed = new Promise<void>((resolve) => {
      resolveDisposed = resolve;
    });
  }

  /** Waits for in-flight refreshes; returns `false` if woken by `dispose()` before they finished. */
  async function refreshesDone(): Promise<boolean> {
    const signal = disposed;
    while (refreshing.size > 0) {
      const outcome = await Promise.race([
        Promise.all([...refreshing]).then(() => 'done' as const),
        signal.then(() => 'disposed' as const),
      ]);
      if (outcome === 'disposed') return false;
    }
    return true;
  }

  function connect(): SearchConnection | null {
    if (failed) return null;
    if (connection) return connection;
    try {
      connection = factory();
      return connection;
    } catch {
      failed = true;
      return null;
    }
  }

  async function guarded<T>(run: (remote: AnyApi) => Promise<T> | T, fallback: T): Promise<T> {
    const current = connect();
    if (!current) return fallback;
    try {
      const work = Promise.resolve(run(current.api));
      return await (current.failure ? Promise.race([work, current.failure]) : work);
    } catch {
      failed = true;
      return fallback;
    }
  }

  const client: SearchClient = {
    get failed() {
      return failed;
    },
    ready() {
      readyPromise ??= guarded((remote) => remote.init(), 0);
      return readyPromise;
    },
    async search(query, options) {
      sequence += 1;
      const token = sequence;
      await client.ready();
      if (!(await refreshesDone())) return null;
      if (token !== sequence) return null;
      const result = await guarded<SearchResult | null>((remote) => remote.search(query, options), {
        query,
        hits: [],
        total: 0,
      });
      return token === sequence ? result : null;
    },
    async matchLines(queries) {
      await client.ready();
      if (!(await refreshesDone())) return queries.map(() => null);
      return guarded(
        (remote) => remote.matchLines(queries),
        queries.map(() => null),
      );
    },
    async setUsage(usage) {
      await guarded((remote) => remote.setUsage(usage), undefined);
    },
    refresh(tables) {
      // `guarded` never rejects, so neither does the promise kept in the set. A re-read the worker rejects (a lost
      // IndexedDB connection) or that hangs past `REFRESH_WAIT_MS` (R2F2 minor-1) is not a crash: the index in memory
      // is fine, so it must not set the sticky `failed`, and it resolves `false` so callers (the catalog search gate)
      // revert their key and retry on the next search (K65 r-2). A dead worker still trips `current.failure` in the
      // race inside `guarded` and resolves `false`.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const run = guarded((remote) => {
        const work = Promise.resolve(remote.refresh(tables)).then(
          () => true,
          () => false,
        );
        const timeout = new Promise<false>((resolve) => {
          const id = setTimeout(() => {
            refreshTimers.delete(id);
            resolve(false);
          }, REFRESH_WAIT_MS);
          timer = id;
          refreshTimers.add(id);
        });
        return Promise.race([work, timeout]);
      }, false);
      const settled = run.then(() => undefined);
      refreshing.add(settled);
      void settled.finally(() => {
        if (timer !== undefined) {
          clearTimeout(timer);
          refreshTimers.delete(timer);
        }
        refreshing.delete(settled);
      });
      return run;
    },
    dispose() {
      // A refresh sent to the worker that is being closed may never settle; clear the set for later connections
      // (K65 n-1) and wake calls parked in the refresh wait (`refreshesDone()`, K65 r-3, R2F nit-1). Calls already
      // inside `ready()` or a remote RPC are not woken (`dispose()` is test-only).
      for (const timer of refreshTimers) clearTimeout(timer);
      refreshTimers.clear();
      refreshing.clear();
      resetDisposed();
      connection?.close?.();
      connection = null;
      readyPromise = null;
    },
  };
  return client;
}

let shared: SearchClient | null = null;

/** The tab's search client, created on first use. */
export function getSearchClient(): SearchClient {
  shared ??= createSearchClient();
  return shared;
}

/** Test hook: replaces (or with no argument, clears) the shared client. */
export function setSearchClientForTests(client: SearchClient | null): void {
  shared?.dispose();
  shared = client;
}
