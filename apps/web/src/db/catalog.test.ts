import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogExercise, CatalogFood } from '@castiron/core/schema';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { CATALOG_LOCK, MANIFEST_URL, runCatalogLoad, type CatalogLoadOptions } from './catalog.ts';
import { getDerived } from './derived.ts';
import { getMeta, getTableVersions } from './meta.ts';
import type { CastironDb, CatalogExerciseRow, CatalogFoodRow } from './schema.ts';
import {
  EXERCISES_V1,
  makeRelease as release,
  noPause,
  serveRelease as serve,
  TEST_RELEASE as RELEASE,
  type ServedRelease as Served,
} from './test/catalogFixtures.ts';
import {
  catalogExercise,
  catalogFood,
  dumpStores,
  freshDb,
  resetDatabase,
} from './test/helpers.ts';

const CATALOG_STORES = ['catalogFoods', 'catalogExercises', 'meta'] as const;

let db: CastironDb;
let logs: LogEntry[];
let posts: { channel: string; message: unknown }[];

beforeEach(async () => {
  db = await freshDb();
  logs = [];
  setLogSink((entry) => {
    logs.push(entry);
  });
  posts = [];
  vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(function (
    this: BroadcastChannel,
    message: unknown,
  ) {
    if (this.name.startsWith('castiron-')) posts.push({ channel: this.name, message });
  });
});

afterEach(async () => {
  Reflect.deleteProperty(navigator, 'locks');
  vi.unstubAllGlobals();
  await resetDatabase();
});

function load(served: Served, extra: Partial<CatalogLoadOptions> = {}) {
  const server = serve(served);
  return {
    server,
    result: runCatalogLoad({ db, fetch: server.fetch, pause: noPause, ...extra }),
  };
}

/** The table object the loader writes through (`db.table()`, which spies must target). */
function foodsTable() {
  return db.table<CatalogFoodRow, string>('catalogFoods');
}

function catalogLogs(code: string): LogEntry[] {
  return logs.filter((e) => e.area === 'catalog' && e.code === code);
}

describe('test builders', () => {
  it('build rows that B2 schemas accept', () => {
    expect(CatalogFood.safeParse(catalogFood(7)).success).toBe(true);
    expect(CatalogExercise.safeParse(catalogExercise('fx:Deadlift')).success).toBe(true);
  });
});

describe('runCatalogLoad', () => {
  it('loads both bundles on first run, then swaps meta.catalog and bumps both stores', async () => {
    const served = await release();
    const { server, result } = load(served);
    expect(await result).toBe('updated');
    expect(server.requested).toHaveLength(3);
    expect(await db.catalogFoods.count()).toBe(3);
    expect(await db.catalogExercises.count()).toBe(2);
    const meta = await getMeta(db, 'catalog');
    expect(meta).toMatchObject({ source: 'fixtures', release: RELEASE });
    const manifest = served.manifest as {
      foods: { sha256: string };
      exercises: { sha256: string };
    };
    expect(meta?.hashes).toEqual({
      foods: manifest.foods.sha256,
      exercises: manifest.exercises.sha256,
    });
    const versions = await getTableVersions(db);
    expect(versions.catalogFoods).toBe(1);
    expect(versions.catalogExercises).toBe(1);
    expect(posts).toContainEqual({
      channel: 'castiron-data',
      message: { type: 'tables', tables: ['catalogFoods', 'catalogExercises'] },
    });
    expect(catalogLogs('updated')[0]?.data).toMatchObject({
      validated: 2,
      foods: 3,
      exercises: 2,
      deleted: 0,
      release: RELEASE,
    });
  });

  it('fetches only the manifest when no hash changed', async () => {
    const served = await release();
    await load(served).result;
    const versions = await getTableVersions(db);
    posts.length = 0;

    const { server, result } = load(served);
    expect(await result).toBe('unchanged');
    expect(server.requested).toEqual([MANIFEST_URL]);
    expect(await getTableVersions(db)).toEqual(versions);
    expect(posts).toEqual([]);
    expect(catalogLogs('unchanged')).toHaveLength(1);
  });

  it('fetches only the changed bundle and bumps only its store, so catalog-derived caches recompute', async () => {
    await load(await release()).result;
    let runs = 0;
    const compute = async (d: CastironDb): Promise<number> => {
      runs += 1;
      return d.catalogExercises.count();
    };
    expect(await getDerived('exerciseCount', ['catalogExercises'], 1, compute, db)).toBe(2);
    expect(await getDerived('exerciseCount', ['catalogExercises'], 1, compute, db)).toBe(2);
    expect(runs).toBe(1);
    const before = await getTableVersions(db);
    posts.length = 0;

    const v2 = await release({ exercises: [...EXERCISES_V1, catalogExercise('fx:Deadlift')] });
    const { server, result } = load(v2);
    expect(await result).toBe('updated');
    const exercisesUrl = (v2.manifest as { exercises: { url: string } }).exercises.url;
    expect(server.requested).toEqual([MANIFEST_URL, exercisesUrl]);
    const after = await getTableVersions(db);
    expect(after.catalogExercises).toBe((before.catalogExercises ?? 0) + 1);
    expect(after.catalogFoods).toBe(before.catalogFoods);
    expect(posts).toEqual([
      { channel: 'castiron-data', message: { type: 'tables', tables: ['catalogExercises'] } },
    ]);
    // No user write happened, yet the cache sees the new catalog.
    expect(await getDerived('exerciseCount', ['catalogExercises'], 1, compute, db)).toBe(3);
    expect(runs).toBe(2);
  });

  it('records a release-only change without fetching a bundle or bumping a store', async () => {
    await load(await release()).result;
    const before = await getTableVersions(db);
    posts.length = 0;

    const { server, result } = load(await release({ release: '2026-11-30', source: 'full' }));
    expect(await result).toBe('updated');
    expect(server.requested).toEqual([MANIFEST_URL]);
    expect(await getMeta(db, 'catalog')).toMatchObject({ release: '2026-11-30', source: 'full' });
    expect(await getTableVersions(db)).toEqual(before);
    expect(posts).toEqual([]);
  });

  it('deletes rows a new release dropped, after every new row is written and before the swap', async () => {
    await load(await release()).result;
    const order: string[] = [];
    const bulkPut = foodsTable().bulkPut.bind(foodsTable());
    const bulkDelete = foodsTable().bulkDelete.bind(foodsTable());
    const metaPut = db.meta.put.bind(db.meta);
    vi.spyOn(foodsTable(), 'bulkPut').mockImplementation((...args: Parameters<typeof bulkPut>) => {
      order.push('put');
      return bulkPut(...args);
    });
    vi.spyOn(foodsTable(), 'bulkDelete').mockImplementation((keys) => {
      order.push(`delete:${keys.join('|')}`);
      return bulkDelete(keys);
    });
    vi.spyOn(db.meta, 'put').mockImplementation((...args: Parameters<typeof metaPut>) => {
      order.push(`meta:${args[0].key}`);
      return metaPut(...args);
    });

    const foods = [catalogFood(1), catalogFood(3), catalogFood(4), catalogFood(5)];
    expect(await load(await release({ foods }), { chunkSize: 2 }).result).toBe('updated');
    expect(order).toEqual(['put', 'put', 'delete:usda:2', 'meta:catalog', 'meta:tableVersions']);
    expect(await db.catalogFoods.toCollection().primaryKeys()).toEqual([
      'usda:1',
      'usda:3',
      'usda:4',
      'usda:5',
    ]);
    expect(catalogLogs('updated').at(-1)?.data).toMatchObject({
      validated: 1,
      foods: 4,
      deleted: 1,
    });
  });

  it('swaps meta.catalog only after the last chunk', async () => {
    await load(await release()).result;
    const v1 = await getMeta(db, 'catalog');
    let release1: () => void = () => undefined;
    let paused: () => void = () => undefined;
    const pausedOnce = new Promise<void>((resolve) => {
      paused = resolve;
    });
    let calls = 0;
    const pause = (): Promise<void> => {
      calls += 1;
      if (calls > 1) return Promise.resolve();
      paused();
      return new Promise<void>((resolve) => {
        release1 = resolve;
      });
    };
    const foods = [catalogFood(1), catalogFood(2), catalogFood(3), catalogFood(8), catalogFood(9)];
    const { result } = load(await release({ foods }), { chunkSize: 2, pause });
    await pausedOnce;
    expect(await db.catalogFoods.count()).toBe(3);
    expect(await getMeta(db, 'catalog')).toEqual(v1);
    release1();
    expect(await result).toBe('updated');
    expect(await db.catalogFoods.count()).toBe(5);
    expect(await getMeta(db, 'catalog')).not.toEqual(v1);
  });

  it('keeps the previous catalog when a chunk write fails, deleting nothing', async () => {
    await load(await release()).result;
    const before = await dumpStores(db, CATALOG_STORES);
    const bulkPut = foodsTable().bulkPut.bind(foodsTable());
    let calls = 0;
    vi.spyOn(foodsTable(), 'bulkPut').mockImplementation((...args: Parameters<typeof bulkPut>) => {
      calls += 1;
      if (calls === 2) return Dexie.Promise.reject(new DOMException('full', 'QuotaExceededError'));
      return bulkPut(...args);
    });

    const foods = [catalogFood(1), catalogFood(3), catalogFood(4), catalogFood(5)];
    expect(await load(await release({ foods }), { chunkSize: 2 }).result).toBe('failed');
    expect(await db.catalogFoods.get('usda:2')).toBeDefined();
    const after = await dumpStores(db, ['meta', 'catalogExercises']);
    expect(after.meta).toEqual(before.meta);
    expect(after.catalogExercises).toEqual(before.catalogExercises);
    expect(catalogLogs('failed')[0]?.data).toMatchObject({
      reason: 'write',
      bundle: 'foods',
      error: 'QuotaExceededError',
    });
  });

  const invalid: readonly {
    readonly name: string;
    readonly reason: string;
    readonly make: () => Promise<Served>;
    readonly bundle?: string;
    readonly status?: number;
  }[] = [
    {
      name: 'a bundle whose bytes do not match the manifest hash',
      reason: 'bundle.hash',
      bundle: 'foods',
      make: () => release({ foods: [catalogFood(9)], foodsSha: 'd'.repeat(64) }),
    },
    {
      name: 'a bundle that is not JSON',
      reason: 'bundle.json',
      bundle: 'foods',
      make: () => release({ foodsRaw: '{"format":1,' }),
    },
    {
      name: 'a bundle that fails the schema',
      reason: 'bundle.invalid',
      bundle: 'foods',
      make: () =>
        release({
          foodsRaw: JSON.stringify({
            format: 1,
            release: RELEASE,
            count: 1,
            foods: [{ key: 'usda:9' }],
          }),
          foodsCount: 1,
        }),
    },
    {
      name: 'a bundle whose row count differs from the manifest',
      reason: 'bundle.count',
      bundle: 'foods',
      make: () => release({ foods: [catalogFood(9)], foodsCount: 2 }),
    },
    {
      name: 'a missing bundle',
      reason: 'fetch',
      bundle: 'foods',
      status: 404,
      make: async () => {
        const served = await release({ foods: [catalogFood(9)] });
        served.files.delete((served.manifest as { foods: { url: string } }).foods.url);
        return served;
      },
    },
    {
      name: 'an invalid manifest',
      reason: 'manifest.invalid',
      make: async () => {
        const served = await release({ foods: [catalogFood(9)] });
        served.manifest = { format: 2 };
        return served;
      },
    },
  ];

  for (const c of invalid) {
    it(`keeps the previous catalog for ${c.name}`, async () => {
      await load(await release()).result;
      const before = await dumpStores(db, CATALOG_STORES);
      posts.length = 0;

      expect(await load(await c.make()).result).toBe('failed');
      expect(await dumpStores(db, CATALOG_STORES)).toEqual(before);
      expect(posts).toEqual([]);
      const failed = catalogLogs('failed');
      expect(failed).toHaveLength(1);
      expect(failed[0]?.level).toBe('warn');
      expect(failed[0]?.data).toMatchObject({
        reason: c.reason,
        bundle: c.bundle ?? null,
        status: c.status ?? null,
      });
    });
  }

  it('validates every changed bundle before writing any', async () => {
    const served = await release({ foods: [catalogFood(9)], foodsCount: 2 });
    expect(await load(served).result).toBe('failed');
    expect(await db.catalogFoods.count()).toBe(0);
    expect(await db.catalogExercises.count()).toBe(0);
    expect(await getMeta(db, 'catalog')).toBeUndefined();
  });

  // Foods come first in CATALOG_BUNDLES, so only an invalid later bundle catches foods written before exercises
  // were validated (PERF-K99 review n3).
  it('writes no foods when the foods bundle is valid but the exercises bundle is not', async () => {
    const invalid = { ...catalogExercise('fx:Broken'), name: 42 } as unknown as CatalogExerciseRow;
    const served = await release({ exercises: [invalid] });
    expect(await load(served).result).toBe('failed');
    expect(await db.catalogFoods.count()).toBe(0);
    expect(await db.catalogExercises.count()).toBe(0);
    expect(await getMeta(db, 'catalog')).toBeUndefined();
    expect(catalogLogs('failed')[0]?.data).toMatchObject({ bundle: 'exercises' });
  });

  it('fails on a manifest that is not JSON or cannot be fetched', async () => {
    const notJson = (): Promise<Response> => Promise.resolve(new Response('<html>'));
    expect(await runCatalogLoad({ db, fetch: notJson, pause: noPause })).toBe('failed');
    const offline = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
    expect(await runCatalogLoad({ db, fetch: offline, pause: noPause })).toBe('failed');
    expect(catalogLogs('failed').map((e) => e.data?.reason)).toEqual(['manifest.json', 'fetch']);
  });

  it('reports an unexpected error as failed without rejecting', async () => {
    const served = await release();
    const broken = (url: string): Promise<Response> => {
      if (url === MANIFEST_URL)
        return Promise.resolve(new Response(JSON.stringify(served.manifest)));
      const response = new Response('x');
      vi.spyOn(response, 'arrayBuffer').mockRejectedValue(new RangeError('boom'));
      return Promise.resolve(response);
    };
    expect(await runCatalogLoad({ db, fetch: broken, pause: noPause })).toBe('failed');
    expect(catalogLogs('failed')[0]).toMatchObject({
      level: 'error',
      data: { reason: 'unexpected', error: 'RangeError' },
    });
  });

  it('uses the global fetch and the idle pause by default', async () => {
    const server = serve(await release());
    vi.stubGlobal('fetch', server.fetch);
    expect(await runCatalogLoad({ db })).toBe('updated');
    expect(server.requested[0]).toBe(MANIFEST_URL);
  });

  it('runs under the castiron-catalog Web Lock when the API exists', async () => {
    const names: string[] = [];
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (name: string, cb: () => Promise<unknown>) => {
          names.push(name);
          return cb();
        },
      },
    });
    expect(await load(await release()).result).toBe('updated');
    expect(names).toEqual([CATALOG_LOCK]);
  });

  it('fails without rejecting when the lock cannot be taken', async () => {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: () => Promise.reject(new DOMException('no', 'AbortError')) },
    });
    expect(await load(await release()).result).toBe('failed');
    expect(catalogLogs('failed')[0]?.data).toMatchObject({ reason: 'lock', error: 'AbortError' });
    expect(await db.catalogFoods.count()).toBe(0);
  });
});
