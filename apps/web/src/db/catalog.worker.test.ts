import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetLog } from '../lib/log.ts';
import { getMeta, getTableVersions } from './meta.ts';
import type { CastironDb } from './schema.ts';
import {
  makeRelease,
  serveRelease,
  TEST_RELEASE,
  type ServedRelease,
} from './test/catalogFixtures.ts';
import { freshDb, resetDatabase } from './test/helpers.ts';
import { DATA_CHANNEL } from '../lib/broadcast.ts';
import {
  handleCatalogWorkerMessage,
  missingWorkerApis,
  type CatalogWorkerHandlerOptions,
  type CatalogWorkerReply,
} from './catalog.worker.ts';

// Dexie relays every committed write on this BroadcastChannel; the page's live queries listen on it (PERF-K99).
const DEXIE_CHANNEL = 'x-storagemutated-1';

let db: CastironDb;
let replies: CatalogWorkerReply[];
let channels: BroadcastChannel[];

const post = (reply: CatalogWorkerReply): void => {
  replies.push(reply);
};

function listen(name: string): unknown[] {
  const received: unknown[] = [];
  const channel = new BroadcastChannel(name);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    received.push(event.data);
  };
  channels.push(channel);
  return received;
}

/** Waits until BroadcastChannel messages posted so far have been delivered (they arrive as macrotasks). */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

/** A worker scope with every API the load needs (jsdom has no Web Lock API of its own). */
function fullScope(): Record<string, unknown> {
  return {
    indexedDB: globalThis.indexedDB,
    crypto: globalThis.crypto,
    navigator: { locks: { request: () => Promise.resolve() } },
  };
}

function run(served: ServedRelease, ...message: [unknown?]) {
  const data = message.length === 0 ? { type: 'load' } : message[0];
  return handleCatalogWorkerMessage(data, post, {
    load: { db, fetch: serveRelease(served).fetch },
    scope: fullScope(),
  });
}

function runWith(options: CatalogWorkerHandlerOptions) {
  return handleCatalogWorkerMessage({ type: 'load' }, post, { scope: fullScope(), ...options });
}

beforeEach(async () => {
  db = await freshDb();
  replies = [];
  channels = [];
});

afterEach(async () => {
  for (const channel of channels) channel.close();
  resetLog();
  await resetDatabase();
});

describe('handleCatalogWorkerMessage', () => {
  it('honours a manual count check after verification', async () => {
    const served = await makeRelease();
    await run(served);
    await run(served);
    await db.catalogFoods.clear();
    expect(await run(served)).toBe('unchanged');
    expect(await run(served, { type: 'load', verifyCounts: true })).toBe('updated');
    expect(await db.catalogFoods.count()).toBe(3);
  });

  it('runs the load, relays its log lines, then posts done', async () => {
    const served = await makeRelease();
    expect(await run(served)).toBe('updated');
    expect(await db.catalogFoods.count()).toBe(3);
    expect(await db.catalogExercises.count()).toBe(2);
    expect(await getMeta(db, 'catalog')).toMatchObject({
      source: 'fixtures',
      release: TEST_RELEASE,
    });
    const versions = await getTableVersions(db);
    expect(versions.catalogFoods).toBe(1);
    expect(versions.catalogExercises).toBe(1);

    expect(replies.at(-1)).toEqual({ type: 'done', result: 'updated' });
    const logs = replies.flatMap((reply) => (reply.type === 'log' ? [reply.entry] : []));
    expect(logs.find((entry) => entry.code === 'updated')).toMatchObject({
      level: 'info',
      area: 'catalog',
      data: { validated: 2, foods: 3, exercises: 2, deleted: 0 },
    });
    expect(replies.filter((reply) => reply.type === 'done')).toHaveLength(1);
  });

  it('posts done unchanged on a second load of the same release', async () => {
    const served = await makeRelease();
    await run(served);
    replies = [];
    expect(await run(served)).toBe('unchanged');
    expect(replies.at(-1)).toEqual({ type: 'done', result: 'unchanged' });
    expect(replies.some((r) => r.type === 'log' && r.entry.code === 'unchanged')).toBe(true);
  });

  it('posts done failed and writes nothing for an invalid bundle', async () => {
    const served = await makeRelease({ foodsRaw: '{"format":1,"foods":"not rows"}' });
    expect(await run(served)).toBe('failed');
    expect(await db.catalogFoods.count()).toBe(0);
    expect(await db.catalogExercises.count()).toBe(0);
    expect(await getMeta(db, 'catalog')).toBeUndefined();
    expect(replies.at(-1)).toEqual({ type: 'done', result: 'failed' });
    expect(replies.some((r) => r.type === 'log' && r.entry.code === 'failed')).toBe(true);
  });

  it('ignores messages that are not a load request', async () => {
    const served = await makeRelease();
    for (const data of [null, undefined, 'load', 42, {}, { type: 'other' }]) {
      expect(await run(served, data)).toBeNull();
    }
    expect(replies).toEqual([]);
    expect(await db.catalogFoods.count()).toBe(0);
  });

  // If this fails, a load in the worker would no longer refresh the page's live queries (meta.catalog,
  // meta.tableVersions, catalog searches): the page learns of the worker's writes only through this channel.
  it("broadcasts its writes on Dexie's storage-mutated channel, which the page's live queries follow", async () => {
    const mutated = listen(DEXIE_CHANNEL);
    await run(await makeRelease());
    await settle();
    const keys = new Set(
      mutated.flatMap((parts) =>
        typeof parts === 'object' && parts !== null ? Object.keys(parts) : [],
      ),
    );
    expect(keys).toContain('idb://castiron/catalogFoods/');
    expect(keys).toContain('idb://castiron/catalogExercises/');
    expect(keys).toContain('idb://castiron/meta/');
  });

  it('posts castiron-data for the catalog stores after the swap, for the search worker', async () => {
    const data = listen(DATA_CHANNEL);
    await run(await makeRelease());
    await settle();
    expect(data).toContainEqual({ type: 'tables', tables: ['catalogFoods', 'catalogExercises'] });
  });
});

describe('worker prerequisites and failures (review m1, M1)', () => {
  it('lists the APIs a scope lacks', () => {
    expect(missingWorkerApis(fullScope())).toBe('');
    expect(missingWorkerApis({ ...fullScope(), indexedDB: undefined })).toBe('indexedDB');
    expect(missingWorkerApis({ ...fullScope(), crypto: {} })).toBe('crypto.subtle');
    expect(missingWorkerApis({ ...fullScope(), navigator: {} })).toBe('navigator.locks');
    expect(missingWorkerApis({})).toBe('indexedDB+crypto.subtle+navigator.locks');
    expect(missingWorkerApis(null)).toBe('indexedDB+crypto.subtle+navigator.locks');
  });

  it('posts unavailable, and loads nothing, when the scope lacks an API', async () => {
    const served = await makeRelease();
    const load = { db, fetch: serveRelease(served).fetch };
    for (const scope of [
      { ...fullScope(), indexedDB: undefined },
      { ...fullScope(), crypto: { subtle: {} } },
      { ...fullScope(), navigator: { locks: {} } },
    ]) {
      replies = [];
      expect(await handleCatalogWorkerMessage({ type: 'load' }, post, { load, scope })).toBeNull();
      expect(replies).toHaveLength(1);
      expect(replies[0]?.type).toBe('unavailable');
    }
    expect(await db.catalogFoods.count()).toBe(0);
    expect(await getMeta(db, 'catalog')).toBeUndefined();
  });

  it('keeps a network failure final: it posts done failed, not unavailable', async () => {
    const result = await runWith({
      load: { db, fetch: () => Promise.reject(new TypeError('Failed to fetch')) },
    });
    expect(result).toBe('failed');
    expect(replies.at(-1)).toEqual({ type: 'done', result: 'failed' });
    expect(replies.some((reply) => reply.type === 'unavailable' || reply.type === 'error')).toBe(
      false,
    );
  });

  it('turns a throw out of the load into an error reply', async () => {
    const load = Object.defineProperty({}, 'db', {
      enumerable: true,
      get() {
        throw new TypeError('boom');
      },
    });
    expect(await runWith({ load })).toBeNull();
    expect(replies).toEqual([{ type: 'error', error: 'TypeError' }]);
  });

  it('posts heartbeats while a slow load runs, and none after its result', async () => {
    const served = await makeRelease();
    const slow = serveRelease(served).fetch;
    const result = await runWith({
      heartbeatMs: 10,
      load: {
        db,
        fetch: async (...args: Parameters<typeof slow>) => {
          await new Promise((resolve) => setTimeout(resolve, 40));
          return slow(...args);
        },
      },
    });
    expect(result).toBe('updated');
    const beats = replies.filter((reply) => reply.type === 'heartbeat').length;
    expect(beats).toBeGreaterThanOrEqual(2);
    const doneAt = replies.findIndex((reply) => reply.type === 'done');
    expect(doneAt).toBe(replies.length - 1);
    await settle();
    expect(replies.filter((reply) => reply.type === 'heartbeat')).toHaveLength(beats);
  });
});
