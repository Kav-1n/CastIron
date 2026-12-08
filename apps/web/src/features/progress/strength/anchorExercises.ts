/** The catalog's anchor lifts (the exercises that feed the Strength Score), grouped by anchor. */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Anchor } from '@castiron/core/schema';
import { listCatalogExercises, useCatalogStatus } from '@/db';

export interface AnchorExercise {
  readonly id: string;
  readonly name: string;
  readonly anchor: Anchor;
  readonly kx: number;
}

/** Catalog exercises with a positive `(anchor, kx)` mapping, by anchor. Empty until the catalog has loaded. */
export function useAnchorExercises(): Readonly<Partial<Record<Anchor, readonly AnchorExercise[]>>> {
  const status = useCatalogStatus();
  const rows = useLiveQuery(() => listCatalogExercises(), [status.status]);
  return useMemo(() => {
    const out: Partial<Record<Anchor, AnchorExercise[]>> = {};
    for (const row of rows ?? []) {
      if (row.anchor === null || row.kx === null || !(row.kx > 0)) continue;
      const list = out[row.anchor] ?? [];
      list.push({ id: row.id, name: row.name, anchor: row.anchor, kx: row.kx });
      out[row.anchor] = list;
    }
    return out;
  }, [rows]);
}
