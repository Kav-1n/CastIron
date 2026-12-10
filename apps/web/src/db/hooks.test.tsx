import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SINGLETON_IDS, TARGETS_DEFAULTS, type DailyTargets } from '@castiron/core/schema';
import { fillBootSnapshot } from './bootSnapshot.ts';
import { useDbEvent } from './dbEvents.ts';
import {
  useByDay,
  useByDayRange,
  useByIndex,
  useMeta,
  usePhotos,
  useRecord,
  useSettings,
  useTargets,
} from './hooks.ts';
import { setMeta } from './meta.ts';
import { openDb } from './open.ts';
import { defaultSettings, defaultTargets } from './read/settings.ts';
import { deletePhoto, putPhoto, restorePhoto } from './photos.ts';
import type { CastironDb, PhotoRow } from './schema.ts';
import { useDayTargets } from './targets.ts';
import { put, remove, type PutInput } from './write.ts';
import { freshDb, resetDatabase, testId, water, weight } from './test/helpers.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

const ids = (rows: readonly { id: string }[] | undefined): string[] | undefined =>
  rows?.map((r) => r.id);

describe('record hooks', () => {
  it('useRecord: undefined while loading, null when missing or deleted, and live updates', async () => {
    const stored = await put('waterLogs', water());
    const initialProps: { id: string | null } = { id: stored.id };
    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => useRecord('waterLogs', id),
      { initialProps },
    );
    expect(result.current).toBeUndefined();
    await waitFor(() => {
      expect(result.current).toEqual(stored);
    });
    await act(async () => {
      await remove('waterLogs', stored.id);
    });
    await waitFor(() => {
      expect(result.current).toBeNull();
    });
    rerender({ id: null });
    await waitFor(() => {
      expect(result.current).toBeNull();
    });
  });

  it('useByDay, useByDayRange and useByIndex follow writes', async () => {
    const a = await put('waterLogs', water({ day: '2026-12-01' }));
    const day = renderHook(() => useByDay('waterLogs', '2026-12-01'));
    const range = renderHook(() =>
      useByDayRange('waterLogs', '2026-12-01', '2026-12-02', { limit: 5 }),
    );
    const byIndex = renderHook(() =>
      useByIndex(
        'bodyMetrics',
        'day',
        { between: ['2026-12-01', '2026-12-31'] },
        { reverse: true },
      ),
    );
    await waitFor(() => {
      expect(ids(day.result.current)).toEqual([a.id]);
      expect(ids(range.result.current)).toEqual([a.id]);
      expect(byIndex.result.current).toEqual([]);
    });
    let b = a;
    let m = a as { id: string };
    await act(async () => {
      b = await put('waterLogs', water({ day: '2026-12-02' }));
      m = await put('bodyMetrics', weight(80, { day: '2026-12-05' }));
    });
    await waitFor(() => {
      expect(ids(range.result.current)).toEqual([a.id, b.id]);
      expect(ids(byIndex.result.current)).toEqual([m.id]);
    });
    expect(ids(day.result.current)).toEqual([a.id]);
    const reversed = renderHook(() => useByDay('waterLogs', '2026-12-02', { reverse: true }));
    await waitFor(() => {
      expect(ids(reversed.result.current)).toEqual([b.id]);
    });
  });
});

describe('settings and targets hooks', () => {
  it('useSettings starts from the boot snapshot, then follows the stored row', async () => {
    await put('settings', {
      id: SINGLETON_IDS.settings,
      units: { mass: 'lb', length: 'in', volume: 'floz', energy: 'kcal' },
    } as unknown as PutInput<'settings'>);
    const snapshot = await fillBootSnapshot(db);
    const { result } = renderHook(() => useSettings());
    expect(result.current).toEqual(snapshot.settings);
    expect(result.current.units.mass).toBe('lb');
    await act(async () => {
      await put('settings', {
        id: SINGLETON_IDS.settings,
        units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kj' },
      } as unknown as PutInput<'settings'>);
    });
    await waitFor(() => {
      expect(result.current.units.energy).toBe('kj');
    });
    expect(defaultSettings().units.mass).toBe('kg');
  });

  it('useTargets starts from the defaults; useDayTargets follows check-ins', async () => {
    const targets: DailyTargets = {
      energyKcal: 2400,
      proteinG: 150,
      carbsG: 280,
      fatG: 75,
      fiberG: 30,
    };
    const all = renderHook(() => useTargets());
    const day = renderHook(() => useDayTargets('2026-12-06'));
    expect(all.result.current).toEqual(defaultTargets());
    await waitFor(() => {
      expect(day.result.current).toBeNull();
    });
    await act(async () => {
      await put('targets', {
        id: SINGLETON_IDS.targets,
        ...structuredClone(TARGETS_DEFAULTS),
        goal: 'lose',
      });
      await put('checkIns', {
        id: testId(),
        effectiveFrom: '2026-12-01',
        kind: 'manual',
        goal: 'lose',
        targets,
        tdee: null,
        inputs: { ruleVersion: 1 },
        note: '',
      });
    });
    await waitFor(() => {
      expect(all.result.current.goal).toBe('lose');
      expect(day.result.current?.targets).toEqual(targets);
    });
  });
});

describe('meta and event hooks', () => {
  it('useMeta follows a meta key', async () => {
    const { result } = renderHook(() => useMeta('housekeepingAt'));
    await waitFor(() => {
      expect(result.current).toBeUndefined();
    });
    await act(async () => {
      await setMeta(db, 'housekeepingAt', 123);
    });
    await waitFor(() => {
      expect(result.current).toBe(123);
    });
  });

  it('useDbEvent reports the last database event', async () => {
    const { result } = renderHook(() => useDbEvent());
    await act(async () => {
      await openDb();
    });
    expect(result.current).toEqual({ type: 'ready' });
  });
});

describe('usePhotos', () => {
  /** jsdom's Blob can't be structured-cloned into fake-indexeddb, so typed arrays stand in for images. */
  const photo = (day: string, takenAt: number, pose: PhotoRow['pose'] = 'front'): PhotoRow => ({
    id: testId(),
    day,
    takenAt,
    pose,
    blob: new Uint8Array([1]) as unknown as Blob,
    thumb: new Uint8Array([2]) as unknown as Blob,
    width: 1080,
    height: 1440,
  });

  it('lists photos newest first with the listPhotos filters, after put, delete and restore', async () => {
    const older = photo('2026-12-01', 1_000);
    const side = photo('2026-12-02', 2_000, 'side');
    const outside = photo('2026-11-01', 500);
    await putPhoto(older);
    await putPhoto(side);
    await putPhoto(outside);
    const all = renderHook(() => usePhotos());
    const filtered = renderHook(() =>
      usePhotos({ from: '2026-12-01', to: '2026-12-31', pose: 'front' }),
    );
    await waitFor(() => {
      expect(ids(all.result.current)).toEqual([side.id, older.id, outside.id]);
      expect(ids(filtered.result.current)).toEqual([older.id]);
    });

    const newest = photo('2026-12-03', 3_000);
    await act(async () => {
      await putPhoto(newest);
    });
    await waitFor(() => {
      expect(ids(filtered.result.current)).toEqual([newest.id, older.id]);
    });

    let snapshot: PhotoRow | null = null;
    await act(async () => {
      snapshot = await deletePhoto(older.id);
    });
    await waitFor(() => {
      expect(ids(filtered.result.current)).toEqual([newest.id]);
      expect(ids(all.result.current)).toEqual([newest.id, side.id, outside.id]);
    });

    await act(async () => {
      await restorePhoto(snapshot as unknown as PhotoRow);
    });
    await waitFor(() => {
      expect(ids(filtered.result.current)).toEqual([newest.id, older.id]);
    });
  });

  it('re-runs when the filters change', async () => {
    const front = photo('2026-12-01', 1_000);
    const back = photo('2026-12-01', 2_000, 'back');
    await putPhoto(front);
    await putPhoto(back);
    const initialProps: { pose: PhotoRow['pose'] } = { pose: 'front' };
    const { result, rerender } = renderHook(
      ({ pose }: { pose: PhotoRow['pose'] }) => usePhotos({ pose }),
      { initialProps },
    );
    await waitFor(() => {
      expect(ids(result.current)).toEqual([front.id]);
    });
    rerender({ pose: 'back' });
    await waitFor(() => {
      expect(ids(result.current)).toEqual([back.id]);
    });
  });
});
