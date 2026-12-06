import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  PullResponse,
  PushResponse,
  type PushChange,
  type PushRequest,
} from '@castiron/core/sync';
import { runDailyJob } from '../jobs/daily.ts';
import type { Db } from '../db/types.ts';
import { BACKENDS, useDb } from '../test/backends.ts';
import {
  DAY,
  blobOfBytes,
  makeBlob,
  makeHarness,
  signedIn,
  uuid,
  type Client,
} from '../test/harness.ts';
import { pull } from '../sync/pull.ts';

const change = (id: string, baseSeq = 0, blob = makeBlob(), deleted = false): PushChange => ({
  id,
  baseSeq,
  deleted,
  blob,
});

const pushBody = (changes: PushChange[], dekGen = 1, batchId = uuid()): PushRequest => ({
  batchId,
  dekGen,
  changes,
});

const push = (client: Client, body: unknown) =>
  client.call<PushResponse>('POST', '/api/sync/push', body);

const pullSince = (client: Client, since: number | string) =>
  client.call<PullResponse & { minValidSeq?: number }>(
    'GET',
    `/api/sync/pull?since=${String(since)}`,
  );

async function userRow(db: Db, userId: string) {
  return db.first<{ seq: number; bytes_used: number; min_valid_seq: number }>(
    'SELECT seq, bytes_used, min_valid_seq FROM users WHERE id = ?1',
    [userId],
  );
}

/** Pushes `count` new small records in batches of `perBatch`; returns their ids in push order. */
async function seed(
  client: Client,
  count: number,
  perBatch = LIMITS.maxChanges,
): Promise<string[]> {
  const ids: string[] = [];
  for (let done = 0; done < count; done += perBatch) {
    const changes = Array.from({ length: Math.min(perBatch, count - done) }, () => change(uuid()));
    const res = await push(client, pushBody(changes));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    ids.push(...changes.map((c) => c.id));
  }
  return ids;
}

describe.each(BACKENDS)('POST /api/sync/push (%s)', (backend) => {
  const db = useDb(backend);

  it('applies new records with consecutive seqs, in request order', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    const [a, b] = [uuid(), uuid()];
    const res = await push(client, pushBody([change(a), change(b)]));
    expect(res.status).toBe(200);
    expect(PushResponse.safeParse(res.body).success).toBe(true);
    expect(res.body.results).toEqual([
      { id: a, status: 'ok', seq: 1 },
      { id: b, status: 'ok', seq: 2 },
    ]);
    expect(await userRow(h.db, userId)).toMatchObject({
      seq: 2,
      bytes_used: 2 * makeBlob().length,
    });
  });

  it('updates a record against its current seq and stores tombstones', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const id = uuid();
    await push(client, pushBody([change(id)]));
    const update = await push(client, pushBody([change(id, 1)]));
    expect(update.body.results).toEqual([{ id, status: 'ok', seq: 2 }]);
    const tomb = await push(client, pushBody([change(id, 2, makeBlob(), true)]));
    expect(tomb.body.results).toEqual([{ id, status: 'ok', seq: 3 }]);
    const pulled = await pullSince(client, 0);
    expect(pulled.body.changes).toEqual([expect.objectContaining({ id, seq: 3, deleted: true })]);
  });

  it('returns a conflict with the current row when baseSeq does not match', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const id = uuid();
    const first = change(id);
    await push(client, pushBody([first]));
    const res = await push(client, pushBody([change(id, 7)]));
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([
      { id, status: 'conflict', current: { seq: 1, deleted: false, blob: first.blob } },
    ]);
  });

  it('treats baseSeq = 0 on an existing record as a conflict', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const id = uuid();
    const first = change(id);
    await push(client, pushBody([first]));
    const res = await push(client, pushBody([change(id, 0)]));
    expect(res.body.results).toEqual([
      { id, status: 'conflict', current: { seq: 1, deleted: false, blob: first.blob } },
    ]);
  });

  it('reports current: null for an update of a record the server does not have', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const id = uuid();
    const res = await push(client, pushBody([change(id, 3)]));
    expect(res.body.results).toEqual([{ id, status: 'conflict', current: null }]);
  });

  it('applies the rest of a batch around a conflict; the conflict keeps its reserved seq unused', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    const existing = uuid();
    await push(client, pushBody([change(existing)]));
    const [a, b] = [uuid(), uuid()];
    const res = await push(client, pushBody([change(a), change(existing, 0), change(b)]));
    expect(res.body.results).toEqual([
      { id: a, status: 'ok', seq: 2 },
      expect.objectContaining({ id: existing, status: 'conflict' }),
      { id: b, status: 'ok', seq: 4 },
    ]);
    expect((await userRow(h.db, userId))?.seq).toBe(4);
  });

  it('replays a repeated batch with the same hash without applying it again', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    const existing = uuid();
    await push(client, pushBody([change(existing)]));
    const body = pushBody([change(uuid()), change(existing, 0)]);
    const first = await push(client, body);
    const again = await push(client, body);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect((await userRow(h.db, userId))?.seq).toBe(3);
  });

  it('rejects a reused batchId with a different request (422 batch_id_reused)', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const body = pushBody([change(uuid())]);
    await push(client, body);
    const res = await push(client, { ...body, changes: [change(uuid())] });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: { code: 'batch_id_reused' } });
  });

  it('answers a concurrent duplicate batch as a replay of the copy that committed first', async () => {
    const inner = db();
    let raced = false;
    // Simulates the other copy of the same request committing between this copy's checks and its batch.
    const racing: Db = {
      all: (sql, params) => inner.all(sql, params),
      first: (sql, params) => inner.first(sql, params),
      run: (sql, params) => inner.run(sql, params),
      batch: async (stmts) => {
        if (!raced && stmts.some((s) => s.sql.includes('INSERT INTO push_batches'))) {
          raced = true;
          await inner.batch(stmts);
        }
        return inner.batch(stmts);
      },
    };
    const h = makeHarness(racing);
    const { client, userId } = await signedIn(h);
    const [a, b] = [uuid(), uuid()];
    const res = await push(client, pushBody([change(a), change(b)]));
    expect(raced).toBe(true);
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([
      { id: a, status: 'ok', seq: 1 },
      { id: b, status: 'ok', seq: 2 },
    ]);
    // The losing copy rolled back completely: its seq reservation is gone.
    expect((await userRow(inner, userId))?.seq).toBe(2);
  });

  it('accepts a blob of exactly maxBlobBytes', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await push(client, pushBody([change(uuid(), 0, blobOfBytes(LIMITS.maxBlobBytes))]));
    expect(res.status).toBe(200);
  });

  it.each([
    [
      'a blob over maxBlobBytes',
      () => pushBody([change(uuid(), 0, blobOfBytes(LIMITS.maxBlobBytes + 1))]),
    ],
    [
      'more than maxChanges changes',
      () => pushBody(Array.from({ length: LIMITS.maxChanges + 1 }, () => change(uuid()))),
    ],
  ])('rejects %s with 413', async (_name, body) => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await push(client, body());
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ error: { code: 'payload_too_large' } });
  });

  it('rejects a body over maxBodyBytes with 413 before parsing it', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const raw = JSON.stringify({ pad: 'x'.repeat(LIMITS.maxBodyBytes) });
    const res = await client.call('POST', '/api/sync/push', undefined, { raw });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ error: { code: 'payload_too_large' } });
  });

  it('enforces the soft quota: growth is refused once over it (507), shrinking and deleting still work', async () => {
    const small = makeBlob().length;
    const h = makeHarness(db(), { quotaBytes: small + 1 });
    const { client, userId } = await signedIn(h);
    const [a, b] = [uuid(), uuid()];
    // Under the quota when it starts, so this push may cross it.
    expect((await push(client, pushBody([change(a), change(b)]))).status).toBe(200);
    expect((await userRow(h.db, userId))?.bytes_used).toBe(2 * small);

    const grow = await push(client, pushBody([change(uuid())]));
    expect(grow.status).toBe(507);
    expect(grow.body).toMatchObject({ error: { code: 'quota_exceeded' } });

    const shrink = await push(client, pushBody([change(a, 1, blobOfBytes(40))]));
    expect(shrink.body.results).toEqual([{ id: a, status: 'ok', seq: 3 }]);
    const remove = await push(client, pushBody([change(b, 2, makeBlob(), true)]));
    expect(remove.status).toBe(200);
  });

  it.each([
    ['the request dekGen is not current', () => pushBody([change(uuid())], 2)],
    ['a blob header carries another dekGen', () => pushBody([change(uuid(), 0, makeBlob(2))])],
  ])('rejects a push when %s (409 stale_key)', async (_name, body) => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await push(client, body());
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: 'stale_key' } });
  });

  it.each([
    [
      'duplicate ids',
      () => {
        const id = uuid();
        return pushBody([change(id), change(id)]);
      },
    ],
    ['no changes', () => pushBody([])],
    ['an id that is not a UUID', () => pushBody([change('not-a-uuid')])],
    ['an unknown field', () => ({ ...pushBody([change(uuid())]), extra: true })],
  ])('rejects %s with 400', async (_name, body) => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await push(client, body());
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
  });

  it('rejects malformed JSON and a missing JSON content type with 400', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const bad = await client.call('POST', '/api/sync/push', undefined, { raw: '{"batchId":' });
    expect(bad.status).toBe(400);
    const untyped = await client.call('POST', '/api/sync/push', undefined, {
      raw: JSON.stringify(pushBody([change(uuid())])),
      headers: { 'Content-Type': undefined },
    });
    expect(untyped.status).toBe(400);
  });

  it('needs a session (401)', async () => {
    const h = makeHarness(db());
    const res = await push(h.client(), pushBody([change(uuid())]));
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('rate-limits sync requests per user (429 with Retry-After)', async () => {
    const h = makeHarness(db(), { syncRatePerMin: 2 });
    const { client } = await signedIn(h);
    expect((await pullSince(client, 0)).status).toBe(200);
    expect((await pullSince(client, 0)).status).toBe(200);
    const limited = await pullSince(client, 0);
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({ error: { code: 'rate_limited' } });
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
  });
});

describe.each(BACKENDS)('GET /api/sync/pull (%s)', (backend) => {
  const db = useDb(backend);

  it('returns an empty page for a new account', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await pullSince(client, 0);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ changes: [], nextSeq: 0, hasMore: false });
  });

  it('pages at pullLimit rows, in seq order', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const ids = await seed(client, 600);
    const first = await pullSince(client, 0);
    expect(PullResponse.safeParse(first.body).success).toBe(true);
    expect(first.body.changes).toHaveLength(LIMITS.pullLimit);
    expect(first.body.hasMore).toBe(true);
    expect(first.body.nextSeq).toBe(500);
    expect(first.body.changes.map((c) => c.id)).toEqual(ids.slice(0, 500));
    const second = await pullSince(client, first.body.nextSeq);
    expect(second.body.changes.map((c) => c.seq)).toEqual(
      Array.from({ length: 100 }, (_, i) => 501 + i),
    );
    expect(second.body).toMatchObject({ nextSeq: 600, hasMore: false });
    const done = await pullSince(client, 600);
    expect(done.body).toEqual({ changes: [], nextSeq: 600, hasMore: false });
  });

  it('caps a page at pullPageBytes of blob text', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    // Ten maximum-size blobs fit in one push body; three pushes give 30.
    for (let i = 0; i < 3; i++) {
      const changes = Array.from({ length: 10 }, () =>
        change(uuid(), 0, blobOfBytes(LIMITS.maxBlobBytes)),
      );
      expect((await push(client, pushBody(changes))).status).toBe(200);
    }
    const blobLength = blobOfBytes(LIMITS.maxBlobBytes).length;
    const perPage = Math.floor(LIMITS.pullPageBytes / blobLength);
    const first = await pullSince(client, 0);
    expect(first.body.changes).toHaveLength(perPage);
    expect(first.body).toMatchObject({ nextSeq: perPage, hasMore: true });
    const second = await pullSince(client, first.body.nextSeq);
    expect(second.body.changes).toHaveLength(30 - perPage);
    expect(second.body.hasMore).toBe(false);
  });

  it("never shows one user's records to another", async () => {
    const h = makeHarness(db());
    const alice = await signedIn(h, 'alice');
    const bob = await signedIn(h, 'bob');
    await seed(alice.client, 3);
    expect((await pullSince(bob.client, 0)).body.changes).toEqual([]);
  });

  it('answers a cursor below min_valid_seq with 410 gone; since=0 always works', async () => {
    const h = makeHarness(db());
    const { client, creds, userId } = await signedIn(h);
    const [a, b, c] = await seed(client, 3);
    if (a === undefined || b === undefined || c === undefined) throw new Error('seed');
    // b becomes a tombstone at seq 4, then ages past the tombstone TTL and is purged.
    await push(client, pushBody([change(b, 2, makeBlob(), true)]));
    h.clock.advance(91 * DAY);
    await runDailyJob(h.db, h.clock.now);
    expect((await userRow(h.db, userId))?.min_valid_seq).toBe(4);

    const device = h.client();
    expect((await device.login(creds)).status).toBe(200);
    const gone = await pullSince(device, 3);
    expect(gone.status).toBe(410);
    expect(gone.body).toMatchObject({ error: { code: 'gone' }, minValidSeq: 4 });
    const fresh = await pullSince(device, 0);
    expect(fresh.status).toBe(200);
    expect(fresh.body.changes.map((x) => x.id)).toEqual([a, c]);
    expect((await pullSince(device, 4)).status).toBe(200);
  });

  it.each(['-1', 'abc', '1.5', '01', ''])('rejects since=%j with 400', async (since) => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await pullSince(client, since);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
  });

  it('rejects a missing since and unknown query parameters with 400', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    expect((await client.call('GET', '/api/sync/pull')).status).toBe(400);
    expect((await client.call('GET', '/api/sync/pull?since=0&limit=5')).status).toBe(400);
  });

  it('needs a session (401)', async () => {
    const h = makeHarness(db());
    expect((await pullSince(h.client(), 0)).status).toBe(401);
  });
});

describe('pull paging (unit)', () => {
  /** A Db that serves fixed rows, to reach sizes a real push can't produce. */
  function rowsDb(rows: { id: string; seq: number; deleted: number; blob: string }[]): Db {
    return {
      first: <T>() => Promise.resolve({ min_valid_seq: 0 } as T),
      all: <T>() => Promise.resolve(rows as T[]),
      run: () => Promise.reject(new Error('unused')),
      batch: () => Promise.reject(new Error('unused')),
    };
  }

  it('returns a single row larger than a page on its own, so a client can always progress', async () => {
    const huge = 'A'.repeat(LIMITS.pullPageBytes + 10);
    const page = await pull(
      rowsDb([
        { id: uuid(), seq: 1, deleted: 0, blob: huge },
        { id: uuid(), seq: 2, deleted: 0, blob: 'AAAA' },
      ]),
      'user',
      { since: '0' },
    );
    expect(page.changes).toHaveLength(1);
    expect(page).toMatchObject({ nextSeq: 1, hasMore: true });
  });

  it('stops before a row that would overflow the page', async () => {
    const half = 'A'.repeat(LIMITS.pullPageBytes / 2);
    const page = await pull(
      rowsDb([
        { id: uuid(), seq: 1, deleted: 0, blob: half },
        { id: uuid(), seq: 2, deleted: 0, blob: half },
        { id: uuid(), seq: 3, deleted: 0, blob: 'AAAA' },
      ]),
      'user',
      { since: '0' },
    );
    expect(page.changes.map((c) => c.seq)).toEqual([1, 2]);
    expect(page.hasMore).toBe(true);
  });
});
