/**
 * React hooks over the read helpers (`useLiveQuery`, so they update when any tab writes: IndexedDB change
 * observation plus the `castiron-data` fallback, §19 #6). Hooks return `undefined` while the first read is pending,
 * except `useSettings`/`useTargets`, which start from the boot snapshot/defaults so the first render has values.
 */
import { useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { TableName, TableRecord } from '@castiron/core/schema';
import { getBootSnapshot } from './bootSnapshot.ts';
import { getDb, lastDbEvent, onDbEvent, type DbEvent } from './open.ts';
import {
  getRecord,
  listByDay,
  listByDayRange,
  listByIndex,
  type DayIndexedTable,
  type IndexRange,
  type ListOptions,
} from './read/records.ts';
import {
  defaultTargets,
  getSettings,
  getTargets,
  type SettingsValue,
  type TargetsValue,
} from './read/settings.ts';
import { getDayTargets, type DayTargets } from './targets.ts';
import { getMeta, type MetaKey, type MetaValues } from './meta.ts';
import { listPhotos, type ListPhotosOptions } from './photos.ts';
import type { PhotoRow } from './schema.ts';

/** One live record by id (`undefined` while loading, `null` when missing or tombstoned). */
export function useRecord<T extends TableName>(
  table: T,
  id: string | null | undefined,
): TableRecord<T> | null | undefined {
  return useLiveQuery(
    async () => (id == null ? null : ((await getRecord(table, id)) ?? null)),
    [table, id],
  );
}

/** Live records of one day (diary entries in `loggedAt` order). */
export function useByDay<T extends DayIndexedTable>(
  table: T,
  day: string,
  options: ListOptions = {},
): TableRecord<T>[] | undefined {
  const { reverse, limit } = options;
  return useLiveQuery(
    () => listByDay(table, day, optionsOf(reverse, limit)),
    [table, day, reverse, limit],
  );
}

/** Live records of the days `from`..`to` inclusive (one indexed query). */
export function useByDayRange<T extends DayIndexedTable>(
  table: T,
  from: string,
  to: string,
  options: ListOptions = {},
): TableRecord<T>[] | undefined {
  const { reverse, limit } = options;
  return useLiveQuery(
    () => listByDayRange(table, from, to, optionsOf(reverse, limit)),
    [table, from, to, reverse, limit],
  );
}

/**
 * Live records by index value or range. `range` is compared by value (JSON), so an inline object literal doesn't
 * re-run the query on every render.
 */
export function useByIndex<T extends TableName>(
  table: T,
  index: string,
  range: IndexRange,
  options: ListOptions = {},
): TableRecord<T>[] | undefined {
  const { reverse, limit } = options;
  const rangeKey = JSON.stringify(range);
  return useLiveQuery(
    () => listByIndex(table, index, range, optionsOf(reverse, limit)),
    // `range` is tracked by value through rangeKey.
    [table, index, rangeKey, reverse, limit],
  );
}

function optionsOf(reverse: boolean | undefined, limit: number | undefined): ListOptions {
  return {
    ...(reverse === undefined ? {} : { reverse }),
    ...(limit === undefined ? {} : { limit }),
  };
}

/** Settings with defaults applied (§3.5). The first render gets the boot snapshot, never `undefined`. */
export function useSettings(): SettingsValue {
  return useLiveQuery(() => getSettings(), [], getBootSnapshot().settings);
}

/** Targets with defaults applied. The first render gets the defaults until the row is read. */
export function useTargets(): TargetsValue {
  const [initial] = useState(defaultTargets);
  return useLiveQuery(() => getTargets(), [], initial);
}

/** The targets of a day (`undefined` while loading, `null` when none apply). See `getDayTargets`. */
export function useDayTargets(day: string): DayTargets | null | undefined {
  return useLiveQuery(() => getDayTargets(day), [day]);
}

/** One `meta` value, live (`undefined` while loading or unset). */
export function useMeta<K extends MetaKey>(key: K): MetaValues[K] | undefined {
  return useLiveQuery(() => getMeta(getDb(), key), [key]);
}

/**
 * Progress photos, live: the filters and newest-first order of `listPhotos`, re-rendering after `putPhoto`,
 * `deletePhoto` and `restorePhoto` (`undefined` while loading). The filters are compared by value.
 */
export function usePhotos(options: ListPhotosOptions = {}): PhotoRow[] | undefined {
  const { from, to, pose } = options;
  return useLiveQuery(
    () =>
      listPhotos({
        ...(from === undefined ? {} : { from }),
        ...(to === undefined ? {} : { to }),
        ...(pose === undefined ? {} : { pose }),
      }),
    [from, to, pose],
  );
}

/** The last database event (`blocked`, `versionchange`, `ready`), for the shell's banners. */
export function useDbEvent(): DbEvent | null {
  return useSyncExternalStore(subscribeDbEvents, lastDbEvent, lastDbEvent);
}

function subscribeDbEvents(onChange: () => void): () => void {
  const stop = onDbEvent(onChange);
  return () => {
    stop();
  };
}
