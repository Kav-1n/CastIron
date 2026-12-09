import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
import { handleCatalogWorkerMessage, type CatalogWorkerReply } from './catalog.worker.ts';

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

function run(served: ServedRelease, ...message: [unknown?]) {
  const data = message.length === 0 ? { type: 'load' } : message[0];
  return handleCatalogWorkerMessage(data, post, { db, fetch: serveRelease(served).fetch });
}

beforeEach(async () => {
  db = await freshDb();
  replies = [];
  channels = [];
});

afterEach(async () => {
  for (const channel of channels) channel.close();
  await resetDatabase();
});

describe('handleCatalogWorkerMessage', () => {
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
