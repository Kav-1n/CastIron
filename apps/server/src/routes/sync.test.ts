import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  PullResponse,
  PushResponse,
  type PushChange,
  type PushRequest,
} from '@castiron/core/sync';
import { ERROR_MESSAGES } from '../errors.ts';
import { runDailyJob } from '../jobs/daily.ts';
import type { BatchResult, Db, Statement } from '../db/types.ts';
import { GUARD_PROBE } from '../sync/push.ts';
import { PULL_USER } from '../sync/pull.ts';
import { BACKENDS, useDb } from '../test/backends.ts';
import {
  DAY,
  b64,
  blobOfBytes,
  makeBlob,
  makeHarness,
  newCredentials,
  resetBody,
  signedIn,
  uuid,
  type Client,
  type Credentials,
  type Harness,
} from '../test/harness.ts';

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
  client.call<PullResponse>('GET', `/api/sync/pull?since=${String(since)}`);

/** One page of a full resync (B3 review F1): every page sends `mode=full`. */
const pullFull = (client: Client, since: number) =>
  client.call<PullResponse>('GET', `/api/sync/pull?since=${String(since)}&mode=full`);

async function userRow(db: Db, userId: string) {
  return db.first<{ seq: number; bytes_used: number; min_valid_seq: number; dek_gen: number }>(
    'SELECT seq, bytes_used, min_valid_seq, dek_gen FROM users WHERE id = ?1',
    [userId],
  );
}

/** Everything a push could change for `userId`, to compare before and after a push that must write nothing. */
async function accountState(db: Db, userId: string) {
  return {
    user: await userRow(db, userId),
    records: await db.all(
      'SELECT id, seq, deleted, blob FROM records WHERE user_id = ?1 ORDER BY seq',
      [userId],
    ),
    batches: await db.all(
      'SELECT batch_id, request_hash FROM push_batches WHERE user_id = ?1 ORDER BY batch_id',
      [userId],
    ),
  };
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

/** Pushes 30 maximum-size records (ten fit in one push body); returns their ids in seq order. */
async function seedMaxBlobs(client: Client): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const changes = Array.from({ length: 10 }, () =>
      change(uuid(), 0, blobOfBytes(LIMITS.maxBlobBytes)),
    );
    expect((await push(client, pushBody(changes))).status).toBe(200);
    ids.push(...changes.map((c) => c.id));
  }
  return ids;
}

const MAX_BLOB_CHARS = blobOfBytes(LIMITS.maxBlobBytes).length;
/** How many maximum-size blobs fit in one page: floor(2,097,152 / 87,382) = 23. */
const MAX_BLOBS_PER_PAGE = Math.floor(LIMITS.pullPageBytes / MAX_BLOB_CHARS);

/** A blob from raw bytes, to build headers the helpers won't. */
function rawBlob(length: number, edit: (bytes: Uint8Array, view: DataView) => void): string {
  const bytes = new Uint8Array(length).fill(0x5a);
  bytes[0] = 0x01;
  const view = new DataView(bytes.buffer);
  view.setUint32(1, 1);
  edit(bytes, view);
  return b64(bytes);
}

const blobChars = (rows: unknown[]): number =>
  rows.reduce<number>((sum, row) => {
    const blob = (row as { blob?: unknown }).blob;
    return sum + (typeof blob === 'string' ? blob.length : 0);
  }, 0);

/**
 * Wraps a Db and records, per adapter call, how many blob characters came back: the most blob text the server
 * held from one read (B3 review F5).
 */
function blobSpy(inner: Db): { db: Db; maxPerCall: () => number; reset: () => void } {
  let max = 0;
  const note = (chars: number) => {
    max = Math.max(max, chars);
  };
  const db: Db = {
    all: async <T>(sql: string, params?: unknown[]) => {
      const rows = await inner.all<T>(sql, params);
      note(blobChars(rows));
      return rows;
    },
    first: async <T>(sql: string, params?: unknown[]) => {
      const row = await inner.first<T>(sql, params);
      note(row === null ? 0 : blobChars([row]));
      return row;
    },
    run: (sql, params) => inner.run(sql, params),
    batch: async (stmts) => {
      const results: BatchResult[] = await inner.batch(stmts);
      note(results.reduce((sum, r) => sum + blobChars(r.rows), 0));
      return results;
    },
  };
  return {
    db,
    maxPerCall: () => max,
    reset: () => {
      max = 0;
    },
  };
}

/**
 * Wraps a Db so a competing request can commit exactly before or after one batch of the request under test
 * (fix round 2 M2). `arm` fires once, around the first batch that `match` accepts; the competitor's own
 * adapter calls pass straight through. `callsAfter` counts the adapter calls made after the competitor
 * finished: a request whose response comes only from guarded reads makes none.
 */
function gatedDb(inner: Db): {
  db: Db;
  arm: (
    when: 'before' | 'after',
    match: (stmts: Statement[]) => boolean,
    fn: () => Promise<unknown>,
  ) => void;
  fired: () => boolean;
  callsAfter: () => number;
} {
  let gate:
    | {
        when: 'before' | 'after';
        match: (stmts: Statement[]) => boolean;
        fn: () => Promise<unknown>;
      }
    | undefined;
  let competing = false;
  let done = false;
  let after = 0;
  const count = () => {
    if (done && !competing) after += 1;
  };
  const compete = async (fn: () => Promise<unknown>) => {
    competing = true;
    try {
      await fn();
    } finally {
      competing = false;
      done = true;
    }
  };
  const db: Db = {
    all: (sql, params) => {
      count();
      return inner.all(sql, params);
    },
    first: (sql, params) => {
      count();
      return inner.first(sql, params);
    },
    run: (sql, params) => {
      count();
      return inner.run(sql, params);
    },
    batch: async (stmts) => {
      count();
      const armed = !competing && gate !== undefined && gate.match(stmts) ? gate : undefined;
      if (armed === undefined) return inner.batch(stmts);
      gate = undefined;
      if (armed.when === 'before') await compete(armed.fn);
      const results = await inner.batch(stmts);
      if (armed.when === 'after') await compete(armed.fn);
      return results;
    },
  };
  return {
    db,
    arm: (when, match, fn) => {
      gate = { when, match, fn };
    },
    fired: () => done,
    callsAfter: () => after,
  };
}

const hasSql =
  (fragment: string) =>
  (stmts: Statement[]): boolean =>
    stmts.some((s) => s.sql.includes(fragment));

/** The id of the session `client` is signed in with. */
async function sessionIdOf(client: Client): Promise<string> {
  const res = await client.call<{ sessionId: string }>('GET', '/api/auth/session');
  expect(res.status).toBe(200);
  return res.body.sessionId;
}

/**
 * A competitor that revokes `client`'s session from a second device of the same account: logs the second
 * device in now, and returns the request to run later.
 */
async function revoker(h: Harness, client: Client, creds: Credentials) {
  const sid = await sessionIdOf(client);
  const device = h.client();
  expect((await device.login(creds)).status).toBe(200);
  return async () => {
    expect((await device.call('DELETE', `/api/account/sessions/${sid}`)).status).toBe(200);
  };
}

/** A competitor that resets the account (new key generation) from `client`'s own session. */
const resetter = (client: Client) => async () => {
  const res = await client.call(
    'POST',
    '/api/account/reset',
    resetBody('alice', newCredentials('alice')),
  );
  expect(res.status).toBe(200);
};

/** Writes a record row directly, with any `size`, to reach page sizes a real push can't produce. */
async function insertRecord(h: Harness, userId: string, seq: number, size: number): Promise<void> {
  await h.db.run(
    'INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6)',
    [userId, uuid(), seq, makeBlob(), size, h.clock.now],
  );
  await h.db.run('UPDATE users SET seq = MAX(seq, ?2) WHERE id = ?1', [userId, seq]);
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

  describe('A7: the request hash covers every protocol field', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const original = (): PushRequest => pushBody([change(id, 0, makeBlob())]);
    const variants: [string, (body: PushRequest) => PushRequest][] = [
      ['id', (b) => ({ ...b, changes: b.changes.map((c) => ({ ...c, id: uuid() })) })],
      ['baseSeq', (b) => ({ ...b, changes: b.changes.map((c) => ({ ...c, baseSeq: 1 })) })],
      ['deleted', (b) => ({ ...b, changes: b.changes.map((c) => ({ ...c, deleted: true })) })],
      ['blob', (b) => ({ ...b, changes: b.changes.map((c) => ({ ...c, blob: makeBlob() })) })],
      [
        'dekGen (with blobs re-headed for it)',
        (b) => ({ ...b, dekGen: 2, changes: b.changes.map((c) => ({ ...c, blob: makeBlob(2) })) }),
      ],
    ];
    it.each(variants)('a replay with a changed %s is 422 batch_id_reused', async (_name, edit) => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      const body = original();
      expect((await push(client, body)).status).toBe(200);
      const before = await accountState(h.db, userId);
      const res = await push(client, edit(body));
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ error: { code: 'batch_id_reused' } });
      expect(await accountState(h.db, userId)).toEqual(before);
    });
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

  describe('F3: concurrency', () => {
    it('a logout committed inside the push window wins: 401 and nothing written', async () => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      await seed(client, 2);
      const before = await accountState(h.db, userId);
      const other = h.client();
      other.cookie = client.cookie;
      h.onPause('push', async () => {
        expect((await other.call('POST', '/api/auth/logout')).status).toBe(200);
      });
      const res = await push(client, pushBody([change(uuid()), change(uuid())]));
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ error: { code: 'unauthorized' } });
      expect(await accountState(h.db, userId)).toEqual(before);
    });

    it('a reset committed inside the push window wins: 409 stale_key and the post-reset state', async () => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      await seed(client, 3);
      let afterReset: Awaited<ReturnType<typeof accountState>> | undefined;
      h.onPause('push', async () => {
        const reset = await client.call(
          'POST',
          '/api/account/reset',
          resetBody('alice', newCredentials('alice')),
        );
        expect(reset.status).toBe(200);
        afterReset = await accountState(h.db, userId);
      });
      const res = await push(client, pushBody([change(uuid())]));
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { code: 'stale_key' } });
      expect(afterReset?.user).toMatchObject({ dek_gen: 2, seq: 4, min_valid_seq: 4 });
      expect(await accountState(h.db, userId)).toEqual(afterReset);
    });

    it('a replay of a batch from before a reset is stale_key, not a replay', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const body = pushBody([change(uuid())]);
      expect((await push(client, body)).status).toBe(200);
      const reset = await client.call(
        'POST',
        '/api/account/reset',
        resetBody('alice', newCredentials('alice')),
      );
      expect(reset.status).toBe(200);
      const res = await push(client, body);
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { code: 'stale_key' } });
    });

    it('two concurrent batches with different batchIds on one record: exactly one applies', async () => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      const id = uuid();
      const [one, two] = await Promise.all([
        push(client, pushBody([change(id)])),
        push(client, pushBody([change(id)])),
      ]);
      expect([one.status, two.status]).toEqual([200, 200]);
      const statuses = [one.body.results[0]?.status, two.body.results[0]?.status].sort();
      expect(statuses).toEqual(['conflict', 'ok']);
      const records = await h.db.all('SELECT id FROM records WHERE user_id = ?1', [userId]);
      expect(records).toHaveLength(1);
    });

    it('the same batch sent twice at once applies once; both copies get the same answer', async () => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      const body = pushBody([change(uuid()), change(uuid())]);
      const [one, two] = await Promise.all([push(client, body), push(client, body)]);
      expect(one.status).toBe(200);
      expect(two.status).toBe(200);
      expect(two.body).toEqual(one.body);
      expect((await userRow(h.db, userId))?.seq).toBe(2);
    });
  });

  describe('M1: the session guard judges expiry at the time of each batch', () => {
    it.each(['pushHash', 'push'] as const)(
      'a session that expires at the %s pause is 401 and nothing is written',
      async (point) => {
        const h = makeHarness(db());
        const { client, userId } = await signedIn(h);
        await seed(client, 2);
        const before = await accountState(h.db, userId);
        h.onPause(point, () => {
          h.clock.advance(61 * DAY);
          return Promise.resolve();
        });
        const res = await push(client, pushBody([change(uuid()), change(uuid())]));
        expect(res.status).toBe(401);
        expect(res.body).toMatchObject({ error: { code: 'unauthorized' } });
        expect(await accountState(h.db, userId)).toEqual(before);
      },
    );

    it('a replay whose session expires while its request is hashed is 401', async () => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      const body = pushBody([change(uuid())]);
      expect((await push(client, body)).status).toBe(200);
      const before = await accountState(h.db, userId);
      h.onPause('pushHash', () => {
        h.clock.advance(61 * DAY);
        return Promise.resolve();
      });
      const res = await push(client, body);
      expect(res.status).toBe(401);
      expect(await accountState(h.db, userId)).toEqual(before);
    });

    it('over the quota, a session that expires between the snapshot and the quota read is 401', async () => {
      const gated = gatedDb(db());
      const h = makeHarness(gated.db, { quotaBytes: 1 });
      const { client, userId } = await signedIn(h);
      await seed(client, 1);
      const before = await accountState(h.db, userId);
      // Expires after the snapshot read the session as valid, so only the quota read's fresh time sees it.
      gated.arm('after', hasSql('SELECT request_hash'), () => {
        h.clock.advance(61 * DAY);
        return Promise.resolve();
      });
      const res = await push(client, pushBody([change(uuid())]));
      expect(gated.fired()).toBe(true);
      expect(res.status).toBe(401);
      expect(await accountState(h.db, userId)).toEqual(before);
    });
  });

  describe('M2: every response value comes from a read guarded with the authorization', () => {
    /** Seeds record `r` at seq 1 and returns it with the body of a push that conflicts on it. */
    async function setup(h: Harness, client: Client) {
      const seeded = change(uuid());
      expect((await push(client, pushBody([seeded]))).status).toBe(200);
      const fresh = uuid();
      return { seeded, fresh, body: pushBody([change(seeded.id, 0), change(fresh)]) };
    }

    const expected = (seeded: PushChange, fresh: string) => [
      { id: seeded.id, status: 'conflict', current: { seq: 1, deleted: false, blob: seeded.blob } },
      { id: fresh, status: 'ok', seq: 3 },
    ];

    it.each(['reset', 'revoke'] as const)(
      'a %s committed right after the write batch: the conflict rows come from inside that batch',
      async (kind) => {
        const gated = gatedDb(db());
        const h = makeHarness(gated.db);
        const { client, creds } = await signedIn(h);
        const { seeded, fresh, body } = await setup(h, client);
        const competitor = kind === 'reset' ? resetter(client) : await revoker(h, client, creds);
        gated.arm('after', hasSql('INSERT INTO push_batches'), competitor);
        const res = await push(client, body);
        expect(gated.fired()).toBe(true);
        expect(res.status).toBe(200);
        expect(res.body.results).toEqual(expected(seeded, fresh));
        expect(gated.callsAfter()).toBe(0);
      },
    );

    it.each(['reset', 'revoke'] as const)(
      'a %s committed right after a replay snapshot: the replay answers from that snapshot',
      async (kind) => {
        const gated = gatedDb(db());
        const h = makeHarness(gated.db);
        const { client, creds } = await signedIn(h);
        const { seeded, fresh, body } = await setup(h, client);
        const first = await push(client, body);
        expect(first.body.results).toEqual(expected(seeded, fresh));
        const competitor = kind === 'reset' ? resetter(client) : await revoker(h, client, creds);
        gated.arm('after', hasSql('SELECT request_hash'), competitor);
        const again = await push(client, body);
        expect(gated.fired()).toBe(true);
        expect(again.status).toBe(200);
        expect(again.body).toEqual(first.body);
        expect(gated.callsAfter()).toBe(0);
      },
    );

    it.each([
      ['reset', 409, 'stale_key'],
      ['revoke', 401, 'unauthorized'],
    ] as const)(
      'a %s committed right before a replay snapshot wins (%i)',
      async (kind, status, code) => {
        const gated = gatedDb(db());
        const h = makeHarness(gated.db);
        const { client, creds } = await signedIn(h);
        const { body } = await setup(h, client);
        expect((await push(client, body)).status).toBe(200);
        const competitor = kind === 'reset' ? resetter(client) : await revoker(h, client, creds);
        gated.arm('before', hasSql('SELECT request_hash'), competitor);
        const res = await push(client, body);
        expect(gated.fired()).toBe(true);
        expect(res.status).toBe(status);
        expect(res.body).toMatchObject({ error: { code } });
      },
    );

    it('a revoke committed right before the quota read is 401 and nothing is written', async () => {
      const gated = gatedDb(db());
      const h = makeHarness(gated.db, { quotaBytes: 1 });
      const { client, creds, userId } = await signedIn(h);
      await seed(client, 1);
      gated.arm(
        'before',
        (stmts) => stmts[0]?.sql === GUARD_PROBE,
        await revoker(h, client, creds),
      );
      const before = await accountState(h.db, userId);
      const res = await push(client, pushBody([change(uuid())]));
      expect(gated.fired()).toBe(true);
      expect(res.status).toBe(401);
      expect(await accountState(h.db, userId)).toEqual(before);
    });
  });

  describe('fix round 3 #2: after a failed guard, 401 comes before 409 stale_key', () => {
    /** A competitor that resets the account from a second device, logged in when the competitor runs. */
    const otherDeviceReset = (h: Harness, creds: Credentials) => async () => {
      const device = h.client();
      expect((await device.login({ ...creds, deviceName: 'Desktop' })).status).toBe(200);
      await resetter(device)();
    };
    const expire = (h: Harness) => () => {
      h.clock.advance(61 * DAY);
      return Promise.resolve();
    };

    type Scenario =
      | 'own reset'
      | 'other device reset'
      | 'own reset, then expiry'
      | 'expiry, then other device reset';
    const competitors: Record<
      Scenario,
      (h: Harness, client: Client, creds: Credentials) => () => Promise<void>
    > = {
      'own reset': (_h, client) => resetter(client),
      // The other device's reset deletes every other session, the pusher's included.
      'other device reset': (h, _client, creds) => otherDeviceReset(h, creds),
      'own reset, then expiry': (h, client) => async () => {
        await resetter(client)();
        await expire(h)();
      },
      'expiry, then other device reset': (h, _client, creds) => async () => {
        await expire(h)();
        await otherDeviceReset(h, creds)();
      },
    };

    describe.each([
      ['the write batch', Number.MAX_SAFE_INTEGER],
      ['the quota read', 1],
    ] as const)('between the snapshot and %s', (_where, quotaBytes) => {
      it.each([
        ['own reset', 409, 'stale_key'],
        ['other device reset', 401, 'unauthorized'],
        ['own reset, then expiry', 401, 'unauthorized'],
        ['expiry, then other device reset', 401, 'unauthorized'],
      ] as const)('%s: %i %s, and nothing is written', async (scenario, status, code) => {
        const gated = gatedDb(db());
        const h = makeHarness(gated.db, { quotaBytes });
        const { client, creds, userId } = await signedIn(h);
        await seed(client, 1);
        let afterCompetitor: Awaited<ReturnType<typeof accountState>> | undefined;
        const competitor = competitors[scenario](h, client, creds);
        gated.arm('after', hasSql('SELECT request_hash'), async () => {
          await competitor();
          afterCompetitor = await accountState(h.db, userId);
        });
        const res = await push(client, pushBody([change(uuid())]));
        expect(gated.fired()).toBe(true);
        expect(res.status).toBe(status);
        expect(res.body).toMatchObject({ error: { code } });
        expect(afterCompetitor?.user).toMatchObject({ dek_gen: 2 });
        expect(await accountState(h.db, userId)).toEqual(afterCompetitor);
      });
    });
  });

  it('m8: a replay that changes only the body dekGen is 400 (blob headers first), not 422 or 409', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    const body = pushBody([change(uuid())]);
    expect((await push(client, body)).status).toBe(200);
    const before = await accountState(h.db, userId);
    const res = await push(client, { ...body, dekGen: 2 });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: 'bad_request', message: `${ERROR_MESSAGES.bad_request} (changes.0.blob)` },
    });
    expect(await accountState(h.db, userId)).toEqual(before);
  });

  it('accepts a blob of exactly maxBlobBytes', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await push(client, pushBody([change(uuid(), 0, blobOfBytes(LIMITS.maxBlobBytes))]));
    expect(res.status).toBe(200);
  });

  it.each([
    [
      'a blob over maxBlobBytes (A4)',
      () => pushBody([change(uuid(), 0, blobOfBytes(LIMITS.maxBlobBytes + 1))]),
    ],
    [
      'more than maxChanges changes (A6)',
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

  it('A5: over quota, a batch applies when its net byte delta is 0 or below, and is 507 when above', async () => {
    const h = makeHarness(db(), { quotaBytes: 1 });
    const { client, userId } = await signedIn(h);
    const big = uuid();
    const bigBlob = blobOfBytes(1000);
    expect((await push(client, pushBody([change(big, 0, bigBlob)]))).status).toBe(200);
    const used = (await userRow(h.db, userId))?.bytes_used ?? 0;
    expect(used).toBeGreaterThan(h.config.quotaBytes);

    // A new small record plus a shrink of the big one: net delta below 0, so it applies.
    const fresh = uuid();
    const smallBlob = makeBlob();
    const shrinkTo = blobOfBytes(500);
    const mixed = await push(
      client,
      pushBody([change(fresh, 0, smallBlob), change(big, 1, shrinkTo)]),
    );
    expect(mixed.status, JSON.stringify(mixed.body)).toBe(200);
    expect(mixed.body.results.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect((await userRow(h.db, userId))?.bytes_used).toBe(smallBlob.length + shrinkTo.length);

    // Exactly 0 on net (same-size replacement) also applies.
    const same = await push(client, pushBody([change(fresh, 2, makeBlob())]));
    expect(same.status).toBe(200);

    const grow = await push(client, pushBody([change(big, 3, blobOfBytes(900))]));
    expect(grow.status).toBe(507);
    expect(grow.body).toMatchObject({ error: { code: 'quota_exceeded' } });

    const tomb = await push(client, pushBody([change(big, 3, makeBlob(), true)]));
    expect(tomb.status).toBe(200);
    expect(tomb.body.results).toEqual([{ id: big, status: 'ok', seq: 5 }]);
  });

  it('rejects a push whose request dekGen is not current (409 stale_key)', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await push(client, pushBody([change(uuid(), 0, makeBlob(2))], 2));
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: 'stale_key' } });
  });

  describe('A4: blob framing', () => {
    const blobError = `${ERROR_MESSAGES.bad_request} (changes.0.blob)`;
    it.each([
      ['does not decode as base64url', () => pushBody([change(uuid(), 0, `${makeBlob()}*`)])],
      [
        'is 32 bytes, one short of the minimum',
        () => pushBody([change(uuid(), 0, blobOfBytes(32))]),
      ],
      [
        'has format version 0x02',
        () =>
          pushBody([
            change(
              uuid(),
              0,
              rawBlob(57, (bytes) => {
                bytes[0] = 0x02;
              }),
            ),
          ]),
      ],
      [
        'carries header dekGen 2 under body dekGen 1',
        () => pushBody([change(uuid(), 0, makeBlob(2))]),
      ],
      [
        'carries header dekGen 1 under body dekGen 2 (a 400 even though 2 is not current)',
        () => pushBody([change(uuid(), 0, makeBlob(1))], 2),
      ],
      [
        'is truncated, under a body dekGen that is not current (400, not 409)',
        () => pushBody([change(uuid(), 0, blobOfBytes(20, 2))], 2),
      ],
    ])('a blob that %s is 400 bad_request', async (_name, body) => {
      const h = makeHarness(db());
      const { client, userId } = await signedIn(h);
      const res = await push(client, body());
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'bad_request', message: blobError } });
      expect((await userRow(h.db, userId))?.seq).toBe(0);
    });

    it('names the index of the first bad blob', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const res = await push(client, pushBody([change(uuid()), change(uuid(), 0, makeBlob(3))]));
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: { message: `${ERROR_MESSAGES.bad_request} (changes.1.blob)` },
      });
    });

    it('well-framed blobs for a key generation that is not current are 409 stale_key', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const res = await push(client, pushBody([change(uuid(), 0, makeBlob(2))], 2));
      expect(res.status).toBe(409);
    });
  });

  it.each([
    [
      'duplicate ids (A6)',
      () => {
        const id = uuid();
        return pushBody([change(id), change(id)]);
      },
    ],
    ['no changes (A6)', () => pushBody([])],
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

  describe('F5: conflict responses stay within one page of blob text', () => {
    it('carries current rows up to pullPageBytes, then refetch: true; a replay matches', async () => {
      const spy = blobSpy(db());
      const h = makeHarness(spy.db);
      const { client } = await signedIn(h);
      const ids = await seedMaxBlobs(client);
      const missing = uuid();
      const body = pushBody([change(missing, 5), ...ids.map((id) => change(id, 0))]);

      spy.reset();
      const res = await push(client, body);
      expect(res.status).toBe(200);
      expect(PushResponse.safeParse(res.body).success).toBe(true);
      const [first, ...rest] = res.body.results;
      expect(first).toEqual({ id: missing, status: 'conflict', current: null });
      const withBlob = rest.slice(0, MAX_BLOBS_PER_PAGE);
      const refetch = rest.slice(MAX_BLOBS_PER_PAGE);
      expect(withBlob).toHaveLength(MAX_BLOBS_PER_PAGE);
      for (const [i, result] of withBlob.entries()) {
        expect(result).toMatchObject({
          id: ids[i],
          status: 'conflict',
          current: { seq: i + 1, deleted: false },
        });
      }
      expect(refetch).toEqual(
        ids.slice(MAX_BLOBS_PER_PAGE).map((id) => ({ id, status: 'conflict', refetch: true })),
      );
      expect(spy.maxPerCall()).toBeLessThanOrEqual(LIMITS.pullPageBytes);

      spy.reset();
      const again = await push(client, body);
      expect(again.body).toEqual(res.body);
      expect(spy.maxPerCall()).toBeLessThanOrEqual(LIMITS.pullPageBytes);
    });

    it('X2: a missing row stays current: null after the blob budget is spent', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const ids = await seedMaxBlobs(client);
      const missing = uuid();
      const res = await push(
        client,
        pushBody([...ids.map((id) => change(id, 0)), change(missing, 5)]),
      );
      expect(res.status).toBe(200);
      expect(res.body.results).toHaveLength(31);
      expect(res.body.results[MAX_BLOBS_PER_PAGE]).toEqual({
        id: ids[MAX_BLOBS_PER_PAGE],
        status: 'conflict',
        refetch: true,
      });
      expect(res.body.results[30]).toEqual({ id: missing, status: 'conflict', current: null });
    });

    it('a pull of the same rows also reads at most one page of blob text per call', async () => {
      const spy = blobSpy(db());
      const h = makeHarness(spy.db);
      const { client } = await signedIn(h);
      await seedMaxBlobs(client);
      spy.reset();
      let since = 0;
      for (;;) {
        const page = await pullSince(client, since);
        since = page.body.nextSeq;
        if (!page.body.hasMore) break;
      }
      expect(since).toBe(30);
      expect(spy.maxPerCall()).toBeGreaterThan(0);
      expect(spy.maxPerCall()).toBeLessThanOrEqual(LIMITS.pullPageBytes);
    });
  });
});

describe.each(BACKENDS)('GET /api/sync/pull (%s)', (backend) => {
  const db = useDb(backend);

  it('returns an empty page for a new account, with the key generation and purge floor', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    const res = await pullSince(client, 0);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      changes: [],
      nextSeq: 0,
      hasMore: false,
      dekGen: 1,
      minValidSeq: 0,
    });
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
    expect(done.body).toEqual({
      changes: [],
      nextSeq: 600,
      hasMore: false,
      dekGen: 1,
      minValidSeq: 0,
    });
  });

  it('caps a page at pullPageBytes of blob text', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h);
    await seedMaxBlobs(client);
    const first = await pullSince(client, 0);
    expect(first.body.changes).toHaveLength(MAX_BLOBS_PER_PAGE);
    expect(first.body).toMatchObject({ nextSeq: MAX_BLOBS_PER_PAGE, hasMore: true });
    const second = await pullSince(client, first.body.nextSeq);
    expect(second.body.changes).toHaveLength(30 - MAX_BLOBS_PER_PAGE);
    expect(second.body.hasMore).toBe(false);
  });

  it('returns a single row larger than a page on its own, so a client can always progress', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    await insertRecord(h, userId, 1, LIMITS.pullPageBytes + 10);
    await insertRecord(h, userId, 2, 10);
    const page = await pullSince(client, 0);
    expect(page.body.changes.map((c) => c.seq)).toEqual([1]);
    expect(page.body).toMatchObject({ nextSeq: 1, hasMore: true });
    const next = await pullSince(client, 1);
    expect(next.body.changes.map((c) => c.seq)).toEqual([2]);
    expect(next.body).toMatchObject({ nextSeq: 2, hasMore: false });
  });

  it('stops before a row that would overflow the page', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    await insertRecord(h, userId, 1, LIMITS.pullPageBytes / 2);
    await insertRecord(h, userId, 2, LIMITS.pullPageBytes / 2);
    await insertRecord(h, userId, 3, 10);
    const page = await pullSince(client, 0);
    expect(page.body.changes.map((c) => c.seq)).toEqual([1, 2]);
    expect(page.body).toMatchObject({ nextSeq: 2, hasMore: true });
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
    expect(gone.body).toMatchObject({ error: { code: 'gone' }, minValidSeq: 4, reason: 'purged' });
    const fresh = await pullSince(device, 0);
    expect(fresh.status).toBe(200);
    expect(fresh.body.changes.map((x) => x.id)).toEqual([a, c]);
    expect(fresh.body).toMatchObject({ nextSeq: 4, minValidSeq: 4 });
    expect((await pullSince(device, 4)).status).toBe(200);
  });

  describe('F1: full resync and cursors', () => {
    it('continues a 501-row full resync across pages', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const ids = await seed(client, 501);
      const first = await pullFull(client, 0);
      expect(first.body).toMatchObject({ nextSeq: 500, hasMore: true });
      expect(first.body.changes).toHaveLength(500);
      const second = await pullFull(client, first.body.nextSeq);
      expect(second.body.changes.map((c) => c.id)).toEqual([ids[500]]);
      expect(second.body).toMatchObject({ nextSeq: 501, hasMore: false });
    });

    it('ends a full resync at the high-water mark, past a purged tombstone, so the next pull works', async () => {
      const h = makeHarness(db());
      const { client, creds, userId } = await signedIn(h);
      await seed(client, 501);
      const tomb = await push(client, pushBody([change(uuid(), 0, makeBlob(), true)]));
      expect(tomb.body.results).toEqual([expect.objectContaining({ status: 'ok', seq: 502 })]);
      h.clock.advance(91 * DAY);
      await runDailyJob(h.db, h.clock.now);
      expect((await userRow(h.db, userId))?.min_valid_seq).toBe(502);

      const device = h.client();
      expect((await device.login(creds)).status).toBe(200);
      const first = await pullFull(device, 0);
      expect(first.body).toMatchObject({ nextSeq: 500, hasMore: true });
      const second = await pullFull(device, 500);
      expect(second.body.changes.map((c) => c.seq)).toEqual([501]);
      expect(second.body).toMatchObject({ nextSeq: 502, hasMore: false, minValidSeq: 502 });
      const next = await pullSince(device, second.body.nextSeq);
      expect(next.status).toBe(200);
      expect(next.body).toMatchObject({ changes: [], nextSeq: 502, hasMore: false });
    });

    it('survives a purge between the pages of a full resync; the same cursor without full mode is 410', async () => {
      const h = makeHarness(db());
      const { client, creds } = await signedIn(h);
      const ids = await seed(client, 501);
      await push(client, pushBody([change(uuid(), 0, makeBlob(), true)]));
      const first = await pullFull(client, 0);
      expect(first.body).toMatchObject({ nextSeq: 500, hasMore: true });

      h.clock.advance(91 * DAY);
      await runDailyJob(h.db, h.clock.now);
      const device = h.client();
      expect((await device.login(creds)).status).toBe(200);
      const second = await pullFull(device, first.body.nextSeq);
      expect(second.status).toBe(200);
      expect(second.body.changes.map((c) => c.id)).toEqual([ids[500]]);
      expect(second.body).toMatchObject({ nextSeq: 502, hasMore: false });
      const incremental = await pullSince(device, first.body.nextSeq);
      expect(incremental.status).toBe(410);
      expect(incremental.body).toMatchObject({ reason: 'purged', minValidSeq: 502 });
    });

    it('after a reset, a full resync lands on the new floor and old cursors are 410 purged', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      await seed(client, 3);
      const reset = await client.call(
        'POST',
        '/api/account/reset',
        resetBody('alice', newCredentials('alice')),
      );
      expect(reset.status).toBe(200);
      const full = await pullFull(client, 0);
      expect(full.body).toEqual({
        changes: [],
        nextSeq: 4,
        hasMore: false,
        dekGen: 2,
        minValidSeq: 4,
      });
      const old = await pullSince(client, 3);
      expect(old.status).toBe(410);
      expect(old.body).toMatchObject({ reason: 'purged', minValidSeq: 4 });
    });

    it('accepts since = seq and answers since > seq with 410 cursorAhead in both modes', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      await seed(client, 3);
      expect((await pullSince(client, 3)).status).toBe(200);
      expect((await pullFull(client, 3)).status).toBe(200);
      for (const res of [await pullSince(client, 4), await pullFull(client, 4)]) {
        expect(res.status).toBe(410);
        expect(res.body).toMatchObject({ error: { code: 'gone' }, reason: 'cursorAhead' });
      }
    });

    it('rejects an unknown mode with 400', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const res = await client.call('GET', '/api/sync/pull?since=0&mode=bogus');
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
    });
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

  it('M1/M2: a revoke committed right before the page read is 401, with no rows', async () => {
    const gated = gatedDb(db());
    const h = makeHarness(gated.db);
    const { client, creds } = await signedIn(h);
    await seed(client, 2);
    gated.arm('before', (stmts) => stmts[0]?.sql === PULL_USER, await revoker(h, client, creds));
    const res = await pullSince(client, 0);
    expect(gated.fired()).toBe(true);
    expect(res.status).toBe(401);
    expect(res.body).not.toHaveProperty('changes');
  });

  it('needs a session (401)', async () => {
    const h = makeHarness(db());
    expect((await pullSince(h.client(), 0)).status).toBe(401);
  });
});
