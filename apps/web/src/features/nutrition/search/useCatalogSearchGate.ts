/**
 * Search screens ask the worker again when the food database becomes ready (K65).
 *
 * A query typed while the catalog is still loading is answered from what the index held then (often nothing). The
 * worker re-indexes by itself when the load commits, but a screen only asks again when its own query changes. This
 * hook gives a screen the catalog's identity (`key`: its release once one is stored, else null) to depend on in its
 * search effect, and `prepare`, which that effect calls right before a search: when the catalog changed since the last
 * search, it tells the client to re-read `catalogFoods` first. The client holds the search back until that re-read has
 * finished, so the new answer always sees the new rows (see `refresh` in `client.ts`).
 */
import { useCallback, useRef } from 'react';
import { useCatalogStatus } from '@/db';
import type { SearchClient } from './client';

export interface CatalogSearchGate {
  /** The stored catalog's release, or null while there is none. A search effect depends on `prepare`, which follows it. */
  readonly key: string | null;
  /** Call right before `client.search` / `matchLines`: re-reads the catalog first when it changed since the last call. */
  readonly prepare: (client: SearchClient) => void;
}

export function useCatalogSearchGate(): CatalogSearchGate {
  const { status, release } = useCatalogStatus();
  const key = status === 'ready' ? (release ?? '') : null;
  // The key the last search ran under; `undefined` before the first one (its index build reads the catalog itself).
  const searchedUnder = useRef<string | null | undefined>(undefined);
  const prepare = useCallback(
    (client: SearchClient) => {
      const last = searchedUnder.current;
      searchedUnder.current = key;
      if (last !== undefined && last !== key) {
        void client.refresh(['catalogFoods']);
      }
    },
    [key],
  );
  return { key, prepare };
}
