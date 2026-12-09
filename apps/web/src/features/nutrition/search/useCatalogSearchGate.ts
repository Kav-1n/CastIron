/**
 * Search screens ask the worker again when the food database becomes ready (K65).
 *
 * A query typed while the catalog is still loading is answered from what the index held then (often nothing). The
 * worker re-indexes by itself when the load commits, but a screen only asks again when its own query changes. This
 * hook returns `prepare`, whose function identity changes whenever the resolved catalog release changes, so a screen's
 * search effect depends on `prepare` and calls `prepare(client)` right before `client.search` / `matchLines`.
 *
 * - Per-client memory (r-1): the last resolved catalog key is tracked per `SearchClient` in a `WeakMap` instead of a
 *   component-local ref, so remounting a search screen while the shared worker is re-reading still triggers a refresh.
 * - Unresolved status (n-4): while `meta.catalog`'s live query has not answered (`resolved === false`), the gate treats
 *   the catalog as "no key yet" without blocking the search, avoiding a redundant re-read on mount when a catalog is
 *   already stored.
 * - Failed re-read retry (r-2): if `client.refresh` resolves `false` (for example a lost IndexedDB connection on an iOS
 *   resume), the stored key reverts so the next search retries once Dexie reopens.
 */
import { useCallback } from 'react';
import { useCatalogStatus, type CatalogStatusValue } from '@/db';
import type { SearchClient } from './client';

export interface CatalogSearchGate {
  /**
   * Call right before `client.search` / `matchLines`: re-reads `catalogFoods` first when the resolved catalog changed
   * since the last search on `client`. Its function identity follows the resolved catalog release (or `null` when none
   * is stored, or `undefined` before `meta.catalog` resolves), so search effects depend on `prepare`.
   */
  readonly prepare: (client: SearchClient) => void;
}

// Last resolved catalog key each client searched under (`null` = known empty/loading, string = stored release).
const searchedUnderByClient = new WeakMap<SearchClient, string | null>();

/** Builds a search gate from an already-read `CatalogStatusValue` so callers avoid a second `meta.catalog` live query. */
export function useCatalogSearchGateFor(
  // Widened so `catalog.resolved === false` stays legal under strict boolean-compare lint and accepts mocks without `resolved`.
  catalog: Omit<CatalogStatusValue, 'resolved'> & { readonly resolved?: boolean },
): CatalogSearchGate {
  // Unresolved (`resolved === false`) -> `undefined` ("no key yet").
  const key: string | null | undefined =
    catalog.resolved === false
      ? undefined
      : catalog.status === 'ready'
        ? (catalog.release ?? '')
        : null;

  const prepare = useCallback(
    (client: SearchClient) => {
      if (key === undefined) return;
      const last = searchedUnderByClient.get(client);
      searchedUnderByClient.set(client, key);
      if (last !== undefined && last !== key) {
        void client.refresh(['catalogFoods']).then((ok) => {
          if (!ok && searchedUnderByClient.get(client) === key) {
            searchedUnderByClient.set(client, last);
          }
        });
      }
    },
    [key],
  );
  return { prepare };
}

/** Subscribes to `useCatalogStatus()` and returns its search gate. */
export function useCatalogSearchGate(): CatalogSearchGate {
  return useCatalogSearchGateFor(useCatalogStatus());
}
