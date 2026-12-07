import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { log, setLogSink, type LogEntry } from '../lib/log.ts';
import {
  clearDiagnostics,
  DIAGNOSTICS_MAX,
  flushDiagnostics,
  readDiagnostics,
  registerDiagnosticsSink,
  trimDiagnostics,
} from './diagnostics.ts';
import { getMeta, getTableVersions } from './meta.ts';
import {
  deletePhoto,
  getPhoto,
  isQuotaError,
  listPhotos,
  photoCount,
  putPhoto,
  restorePhoto,
  StorageFullError,
  withQuotaGuard,
} from './photos.ts';
import type { CastironDb, PhotoRow } from './schema.ts';
import { dumpStores, freshDb, resetDatabase, signIn, testId } from './test/helpers.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
  await signIn(db);
});

afterEach(async () => {
  setLogSink(null);
  vi.useRealTimers();
  await resetDatabase();
});

/** Stand-ins for image blobs: jsdom's Blob can't be structured-cloned into fake-indexeddb. */
function fakeBlob(n: number): Blob {
  return new Uint8Array([n]) as unknown as Blob;
}

function photo(
  day: string,
  takenAt: number,
  pose: PhotoRow['pose'] = 'front',
  id: string = testId(),
): PhotoRow {
  return {
    id,
    day,
    takenAt,
    pose,
    blob: fakeBlob(1),
    thumb: fakeBlob(2),
    width: 1080,
    height: 1440,
  };
}

/** What a local-only write must never touch. */
async function syncFootprint(): Promise<unknown> {
  return {
    outbox: await db.outbox.toArray(),
    clock: await getMeta(db, 'clock'),
    versions: await getTableVersions(db),
  };
}

/** Cloned typed arrays come back from another realm, so compare everything but the image bytes. */
function meta(p: PhotoRow | null | undefined): unknown {
  if (p === null || p === undefined) return p;
  const rest: Record<string, unknown> = { ...p };
  delete rest.blob;
  delete rest.thumb;
  return rest;
}

function quotaError(): DOMException {
  return new DOMException('The quota has been exceeded.', 'QuotaExceededError');
}

describe('photos', () => {
  it('stores, lists, deletes and restores photos without touching sync state', async () => {
    const before = await syncFootprint();
    const a = photo('2026-11-01', 1, 'front');
    const b = photo('2026-11-15', 3, 'side');
    const c = photo('2026-12-01', 2, 'front');
    for (const p of [a, b, c]) await putPhoto(p);

    expect(await photoCount()).toBe(3);
    expect((await listPhotos()).map((p) => p.id)).toEqual([b.id, c.id, a.id]);
    expect((await listPhotos({ from: '2026-11-10' })).map((p) => p.id)).toEqual([b.id, c.id]);
    expect((await listPhotos({ to: '2026-11-15', pose: 'front' })).map((p) => p.id)).toEqual([
      a.id,
    ]);
    expect(meta(await getPhoto(a.id))).toEqual(meta(a));

    const snapshot = await deletePhoto(a.id);
    expect(meta(snapshot)).toEqual(meta(a));
    expect(await getPhoto(a.id)).toBeUndefined();
    expect(await deletePhoto(a.id)).toBeNull();
    if (snapshot === null) throw new Error('unreachable');
    await restorePhoto(snapshot);
    expect(meta(await getPhoto(a.id))).toEqual(meta(a));

    expect(await syncFootprint()).toEqual(before);
  });

  it('turns a full disk into StorageFullError with nothing written', async () => {
    const logs: LogEntry[] = [];
    setLogSink((e) => {
      logs.push(e);
    });
    const existing = photo('2026-11-01', 1);
    await putPhoto(existing);
    const before = await dumpStores(db, ['photos', 'meta', 'outbox']);
    const store = globalThis.IDBObjectStore.prototype;
    vi.spyOn(store, 'put').mockImplementation(() => {
      throw quotaError();
    });
    vi.spyOn(store, 'add').mockImplementation(() => {
      throw quotaError();
    });

    const error: unknown = await putPhoto(photo('2026-12-01', 2)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageFullError);
    expect((error as StorageFullError).name).toBe('StorageFullError');
    vi.restoreAllMocks();
    expect(await dumpStores(db, ['photos', 'meta', 'outbox'])).toEqual(before);
    expect(logs).toContainEqual(
      expect.objectContaining({ area: 'photos', code: 'quota.exceeded' }),
    );
  });

  it('recognizes quota errors raw, by Dexie name and wrapped', () => {
    expect(isQuotaError(quotaError())).toBe(true);
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaError({ name: 'AbortError', inner: quotaError() })).toBe(true);
    expect(isQuotaError(new Error('x', { cause: quotaError() }))).toBe(true);
    expect(isQuotaError(new Error('x'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
    expect(isQuotaError('QuotaExceededError')).toBe(false);
  });

  it('passes other failures through, logging their code', async () => {
    const logs: LogEntry[] = [];
    setLogSink((e) => {
      logs.push(e);
    });
    await expect(
      withQuotaGuard('photos', () => Promise.reject(new TypeError('no'))),
    ).rejects.toBeInstanceOf(TypeError);
    expect(logs).toContainEqual(
      expect.objectContaining({ code: 'write.failed', data: { error: 'TypeError' } }),
    );
    expect(await withQuotaGuard('photos', () => Promise.resolve(7))).toBe(7);
  });
});

describe('diagnostics', () => {
  it('keeps logged lines once the sink is registered, newest first, filtered by level and area', async () => {
    log('info', 'early', 'before.sink');
    const unregister = registerDiagnosticsSink(db);
    log('warn', 'sync', 'push.failed', { status: 503 });
    log('info', 'db', 'open');
    const rows = await readDiagnostics({ limit: 10 });
    expect(rows.map((r) => r.code)).toEqual(['open', 'push.failed', 'before.sink']);
    expect(rows[1]).toMatchObject({ level: 'warn', area: 'sync', data: { status: 503 } });
    expect((await readDiagnostics({ limit: 10, level: 'warn' })).map((r) => r.code)).toEqual([
      'push.failed',
    ]);
    expect((await readDiagnostics({ limit: 10, area: 'db' })).map((r) => r.code)).toEqual(['open']);
    expect(await readDiagnostics({ limit: 1 })).toHaveLength(1);
    expect(await readDiagnostics({ limit: -5 })).toHaveLength(0);
    unregister();
    log('info', 'db', 'after.unregister');
    await flushDiagnostics();
    expect((await readDiagnostics({ limit: 10 })).map((r) => r.code)).not.toContain(
      'after.unregister',
    );
  });

  it('flushes on a timer, outside the caller transaction, without touching sync state', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    registerDiagnosticsSink(db);
    const before = await syncFootprint();
    await db.transaction('rw', db.meta, async () => {
      log('info', 'test', 'inside.tx');
      await db.meta.get('clock');
    });
    expect(await db.diagnostics.count()).toBe(0);
    await vi.advanceTimersByTimeAsync(300);
    await flushDiagnostics();
    expect(await db.diagnostics.count()).toBe(1);
    expect(await syncFootprint()).toEqual(before);
  });

  it(`trims to the newest ${String(DIAGNOSTICS_MAX)} rows`, async () => {
    await db.diagnostics.bulkAdd(
      Array.from({ length: DIAGNOSTICS_MAX + 20 }, (_, i) => ({
        at: i,
        level: 'info' as const,
        area: 'test',
        code: `c${String(i)}`,
        data: null,
      })),
    );
    expect(await trimDiagnostics(db)).toBe(20);
    expect(await db.diagnostics.count()).toBe(DIAGNOSTICS_MAX);
    const oldest = await db.diagnostics.orderBy('seq').first();
    expect(oldest?.code).toBe('c20');
    expect(await trimDiagnostics(db)).toBe(0);
  });

  it('trims as it writes, every 50 lines', async () => {
    await db.diagnostics.bulkAdd(
      Array.from({ length: DIAGNOSTICS_MAX }, (_, i) => ({
        at: i,
        level: 'info' as const,
        area: 'test',
        code: 'old',
        data: null,
      })),
    );
    registerDiagnosticsSink(db);
    for (let i = 0; i < 50; i++) log('info', 'test', 'new');
    await flushDiagnostics();
    expect(await db.diagnostics.count()).toBe(DIAGNOSTICS_MAX);
  });

  it('swallows its own write failures', async () => {
    registerDiagnosticsSink(db);
    log('info', 'test', 'line');
    db.close();
    await expect(flushDiagnostics()).resolves.toBeUndefined();
  });

  it('clears every line, pending ones included', async () => {
    registerDiagnosticsSink(db);
    log('info', 'test', 'stored');
    await flushDiagnostics();
    log('info', 'test', 'pending');
    await clearDiagnostics();
    expect(await readDiagnostics({ limit: 10 })).toEqual([]);
  });
});
