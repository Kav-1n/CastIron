/**
 * Multi-device sync scenarios against the in-memory reference server (ARCHITECTURE §7, §7.4 rows, §7.7, the B3
 * follow-ups): real engine, real transport, real crypto API, one fake-indexeddb database per device.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canonicalJson, initialClock, LIMITS, stamp, type StampInput } from '@castiron/core/sync';
import { defaultSettings } from '../db/read/settings.ts';
import { put, remove, type PutInput } from '../db/write.ts';
import { resetDatabase, testId, water, weight } from '../db/test/helpers.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from '../db/schema.ts';
import { pendingLogEntries } from '../lib/log.ts';
import { MAX_PUSH_ROUNDS, STATUS_COPY } from './engine.ts';
import {
  getCursor,
  getFlag,
  getHeld,
  getIdentity,
  getPendingBatch,
  setCursor,
  setPendingBatch,
  STATE,
} from './state.ts';
import { getSyncStatus, resetSyncStatusForTests } from './status.ts';
import {
  accountKey,
  disposeDevices,
  encryptRecord,
  engineFor,
  makeDevice,
  signInDirect,
  signUpDirect,
  sync,
  type Device,
  type DeviceOptions,
  type TestAccount,
} from './test/harness.ts';
import {
  createReferenceServer,
  errorResponse,
  type ReferenceServer,
  type ReferenceServerOptions,
  type ServerRequest,
} from './test/referenceServer.ts';

async function data(db: CastironDb): Promise<string> {
  const out: Record<string, unknown[]> = {};
  for (const table of SYNCED_TABLES) {
    const rows = await syncedTable(db, table).toArray();
    if (rows.length > 0) out[table] = rows.sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  return canonicalJson(out);
}

let devices: Device[] = [];

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
});
afterEach(async () => {
  vi.useRealTimers();
  await disposeDevices(devices);
  devices = [];
});

interface Setup {
  readonly server: ReferenceServer;
  readonly a: Device;
  readonly b: Device;
  readonly account: TestAccount;
}

/** A server, devices `a` (signed up as `lifter`) and `b` (not signed in). */
async function setup(
  options: ReferenceServerOptions = {},
  deviceOptions: DeviceOptions = {},
): Promise<Setup> {
  const server = createReferenceServer(options);
  const a = await makeDevice(server, 'a', deviceOptions);
  const b = await makeDevice(server, 'b');
  devices = [a, b];
  const account = await signUpDirect(a, 'lifter');
  return { server, a, b, account };
}

function isRoute(request: ServerRequest, method: string, path: string): boolean {
  return request.method === method && request.path === path;
}
const PULL = ['GET', '/api/sync/pull'] as const;
const PUSH = ['POST', '/api/sync/push'] as const;
const SESSION = ['GET', '/api/auth/session'] as const;

/** Answers matching requests with `respond` (`times` times, or always). Returns the remover. */
function fault(
  server: ReferenceServer,
  route: readonly [string, string],
  respond: (request: ServerRequest) => Response | 'offline' | null,
  times = Infinity,
): () => void {
  let left = times;
  const removeFault = server.intercept((request) => {
    if (left <= 0 || !isRoute(request, route[0], route[1])) return null;
    const response = respond(request);
    if (response !== null) left -= 1;
    return response;
  });
  return removeFault;
}

function statusesOf(server: ReferenceServer, route: readonly [string, string]): number[] {
  return server.log
    .filter((e) => e.method === route[0] && e.path === route[1])
    .map((e) => e.status);
}

/** A schema-valid error body with any code at any status (a misbehaving proxy or server). */
function coded(status: number, code: string): Response {
  return Response.json({ error: { code, message: 'Refused' } }, { status });
}

function amount(value: number): Pick<PutInput<'waterLogs'>, 'amount'> {
  return { amount: { value, unit: 'ml' } };
}

async function keyCount(device: Device): Promise<number> {
  return device.db.keys.count();
}

/** Pushes one raw change as `device`, bypassing the engine. */
async function pushRaw(
  device: Device,
  account: TestAccount,
  id: string,
  blob: string,
  baseSeq = 0,
): Promise<void> {
  const res = await device.transport.push({
    batchId: crypto.randomUUID(),
    dekGen: account.dekGen,
    changes: [{ id, baseSeq, deleted: false, blob }],
  });
  if (!res.ok) throw new Error(`push failed: ${JSON.stringify(res)}`);
}

/** A blob of `record` as `table` under the account's DEK; another `userId` gives a wrong AAD. */
async function blobFor(
  account: TestAccount,
  id: string,
  table: string,
  record: unknown,
  userId = account.userId,
): Promise<string> {
  const key = await accountKey(account.userId, account.dekGen);
  return encryptRecord(key, userId, account.dekGen, {
    id,
    table,
    record,
  });
}

describe('convergence', () => {
  it('converges two devices', async () => {
    const { server, a, b, account } = await setup();
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus().state).toBe('upToDate');
    expect(server.records('lifter').size).toBe(1);
    await signInDirect(b, account);
    await sync(b);
    expect(await data(b.db)).toBe(await data(a.db));
    expect(await b.db.outbox.count()).toBe(0);
  });

  it('converges concurrent offline edits and deletes on both devices', async () => {
    const { server, a, b, account } = await setup();
    const [w1, w2, w3] = [testId(), testId(), testId()];
    await put('waterLogs', water({}, w1), a.db);
    await put('waterLogs', water({}, w2), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);

    a.client.setOnline(false);
    b.client.setOnline(false);
    await put('waterLogs', water(amount(750), w1), a.db);
    await remove('waterLogs', w2, a.db);
    await put('waterLogs', water(amount(250), w2), b.db);
    await put('waterLogs', water(amount(900), w1), b.db);
    await put('waterLogs', water({}, w3), b.db);
    await sync(a);
    expect(getSyncStatus().state).toBe('offline');
    expect(getSyncStatus().pending).toBeGreaterThan(0);

    a.client.setOnline(true);
    b.client.setOnline(true);
    await sync(a);
    await sync(b);
    await sync(a);
    expect(await data(a.db)).toBe(await data(b.db));
    expect(await a.db.outbox.count()).toBe(0);
    expect(await b.db.outbox.count()).toBe(0);
    expect(await getCursor(a.db)).toBe(server.user('lifter')?.seq);
    // B's last pushes are past its cursor: a cursor never runs ahead of the data it applied (§7.7).
    expect(await getCursor(b.db)).toBeLessThanOrEqual(server.user('lifter')?.seq ?? 0);
    expect((await a.db.waterLogs.get(w3))?.deleted).toBe(false);
  });

  it.each([
    ['the current row', {}],
    ['refetch', { conflictBudget: 1 }],
  ])('resolves a push conflict with %s', async (_name, options: ReferenceServerOptions) => {
    const server = createReferenceServer(options);
    let beforePush: (() => Promise<void>) | null = null;
    const a = await makeDevice(server, 'a');
    const b = await makeDevice(server, 'b', {
      wrapFetch: (inner) => async (input, init) => {
        const hook = beforePush;
        if (hook !== null && input.startsWith('/api/sync/push')) {
          beforePush = null;
          await hook();
        }
        return inner(input, init);
      },
    });
    devices = [a, b];
    const account = await signUpDirect(a, 'lifter');
    const id = testId();
    await put('waterLogs', water({}, id), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    // A pushes between B's pull and B's push, so B's push conflicts with A's newer row.
    beforePush = async () => {
      await put('waterLogs', water(amount(600), id), a.db);
      await sync(a);
    };
    await put('waterLogs', water(amount(700), id), b.db);
    await sync(b);
    expect(beforePush).toBeNull();
    await sync(a);
    expect(await data(a.db)).toBe(await data(b.db));
    expect(await b.db.outbox.count()).toBe(0);
    // A's write is the later one.
    expect((await a.db.waterLogs.get(id))?.amount.value).toBe(600);
  });

  it('dedupes logical keys after a push conflict stores the server row', async () => {
    const server = createReferenceServer();
    let beforePush: (() => Promise<void>) | null = null;
    const a = await makeDevice(server, 'a');
    const b = await makeDevice(server, 'b', {
      wrapFetch: (inner) => async (input, init) => {
        const hook = beforePush;
        if (hook !== null && input.startsWith('/api/sync/push')) {
          beforePush = null;
          await hook();
        }
        return inner(input, init);
      },
    });
    devices = [a, b];
    const account = await signUpDirect(a, 'lifter');
    const [y, z] = [testId(), testId()];
    const day = (id: string, d: string, note = ''): PutInput<'dayStatus'> => ({
      id,
      day: d,
      complete: null,
      note,
    });
    await put('dayStatus', day(y, '2026-12-01'), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    // A moves Y to the 2nd between B's pull and B's push; B edits Y and logs Z for the 2nd.
    beforePush = async () => {
      await put('dayStatus', day(y, '2026-12-02'), a.db);
      await sync(a);
    };
    await put('dayStatus', day(z, '2026-12-02', 'rest day'), b.db);
    await put('dayStatus', day(y, '2026-12-01', 'edited'), b.db);
    await sync(b);
    expect(beforePush).toBeNull();
    const live = (await b.db.dayStatus.toArray()).filter((r) => !r.deleted);
    expect(live.map((r) => r.day)).toEqual(['2026-12-02']);
    await sync(a);
    await sync(b);
    expect(await data(a.db)).toBe(await data(b.db));
  });
});

describe('merge flow (§5.3)', () => {
  it('pushes the local data, and remote singletons replace the local ones', async () => {
    const { a, b, account } = await setup();
    const settings = defaultSettings();
    const remoteSettings = {
      ...settings,
      units: { ...settings.units, mass: settings.units.mass === 'kg' ? 'lb' : 'kg' },
    } as PutInput<'settings'>;
    await put('settings', remoteSettings, a.db);
    await put('waterLogs', water(), a.db);
    await sync(a);

    // B's local data, written signed out (not enqueued), and newer than A's settings.
    await put('waterLogs', water(amount(300)), b.db);
    await put('settings', { ...settings }, b.db);
    await signInDirect(b, account, { merge: true });
    await sync(b);
    expect(await getFlag(b.db, STATE.firstSyncPending)).toBe(false);
    expect((await b.db.settings.get(settings.id))?.units.mass).toBe(remoteSettings.units.mass);
    await sync(a);
    expect(await data(a.db)).toBe(await data(b.db));
    expect(await a.db.waterLogs.count()).toBe(2);
  });

  it('quarantines a server row whose id this device holds in another table, never applying it', async () => {
    const { a, b, account } = await setup();
    const sharedId = testId();
    // B's local record, written signed out: no recordSeq and no outbox row, only the bodyMetrics table has it.
    const local = await put('bodyMetrics', weight(80, {}, sharedId), b.db);
    const node = 'cccccccccccccccc';
    const forged = stamp(
      'waterLogs',
      null,
      water({}, sharedId) as unknown as StampInput,
      initialClock(node),
      node,
      Date.now(),
    ).record;
    await pushRaw(a, account, sharedId, await blobFor(account, sharedId, 'waterLogs', forged));
    await signInDirect(b, account, { merge: true });
    await sync(b);
    expect(await b.db.foreign.get(sharedId)).toMatchObject({ error: 'decrypt' });
    expect(await b.db.waterLogs.get(sharedId)).toBeUndefined();
    expect(await b.db.bodyMetrics.get(sharedId)).toEqual(local);
  });
});

describe('410 gone', () => {
  it('runs a full resync after a purge: tombstones go, live records are pushed again', async () => {
    const { server, a, b, account } = await setup();
    const [w1, w2] = [testId(), testId()];
    await put('waterLogs', water({}, w1), a.db);
    await put('waterLogs', water({}, w2), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    await remove('waterLogs', w2, b.db);
    await sync(b);
    // A deletes w1 but B doesn't hear of it before the tombstones are purged.
    await sync(a);
    await remove('waterLogs', w1, a.db);
    await sync(a);
    const seq = server.user('lifter')?.seq ?? 0;
    server.purgeTombstones('lifter', seq);

    await sync(b);
    expect(statusesOf(server, PULL)).toContain(410);
    expect(await b.db.waterLogs.get(w2)).toBeUndefined();
    expect(await b.db.recordSeq.get(w2)).toBeUndefined();
    // w1 is live on B and unknown to the server now: §7.4 pushes it again as new.
    expect(server.records('lifter').get(w1)?.deleted).toBe(false);
    expect(await getFlag(b.db, STATE.fullResync)).toBe(false);
    expect(await b.db.outbox.count()).toBe(0);
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it('moves the cursor to nextSeq past a purged tombstone, so the next pull is not 410', async () => {
    const { server, a, b, account } = await setup();
    const [live, gone] = [testId(), testId()];
    await put('waterLogs', water({}, live), a.db);
    await put('waterLogs', water({}, gone), a.db);
    await remove('waterLogs', gone, a.db);
    await sync(a);
    // One live row at seq 1 and one tombstone at seq 2, then the tombstone is purged (minValidSeq 2).
    expect(server.records('lifter').get(live)).toMatchObject({ seq: 1, deleted: false });
    expect(server.records('lifter').get(gone)).toMatchObject({ seq: 2, deleted: true });
    server.purgeTombstones('lifter', 2);
    expect(server.user('lifter')).toMatchObject({ seq: 2, minValidSeq: 2 });

    // B has no local rows: its first pull returns only seq 1, with nextSeq 2 (the high-water mark).
    await signInDirect(b, account);
    await sync(b);
    expect(await b.db.waterLogs.get(live)).toBeDefined();
    expect(await getCursor(b.db)).toBe(2);
    await sync(b);
    expect(statusesOf(server, PULL).at(-1)).toBe(200);
    expect(statusesOf(server, PULL)).not.toContain(410);
  });

  it('pushes a record again as new when the server answers current: null', async () => {
    const { server, a } = await setup();
    const id = testId();
    await put('waterLogs', water({}, id), a.db);
    await sync(a);
    // The server lost the row (a purged tombstone elsewhere): A's next push has baseSeq > 0.
    server.user('lifter')?.records.delete(id);
    await put('waterLogs', water(amount(800), id), a.db);
    await sync(a);
    expect(server.records('lifter').get(id)).toBeDefined();
    expect((await a.db.recordSeq.get(id))?.seq).toBeGreaterThan(0);
    expect(await a.db.outbox.count()).toBe(0);
  });

  it('recovers from a cursor ahead of the server', async () => {
    const { server, a, b, account } = await setup();
    await put('waterLogs', water(), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    await setCursor(b.db, 1000);
    await put('waterLogs', water(), a.db);
    await sync(a);
    await sync(b);
    expect(statusesOf(server, PULL)).toContain(410);
    expect(await data(b.db)).toBe(await data(a.db));
    expect(await getCursor(b.db)).toBe(server.user('lifter')?.seq);
  });

  it('treats a 410 after a reset elsewhere as a stale key', async () => {
    const { server, a } = await setup();
    await setCursor(a.db, 1000);
    const user = server.user('lifter');
    if (user !== undefined) user.dekGen = 2;
    await sync(a);
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.staleKey,
      attentionCode: 'stale_key',
    });
  });

  it('retries later when a full resync is gone again', async () => {
    const { server, a } = await setup();
    fault(server, PULL, () => errorResponse('gone', { minValidSeq: 5, reason: 'purged' }));
    await sync(a);
    expect(getSyncStatus().state).toBe('retrying');
  });

  it('reports a failed session check after a 410', async () => {
    const { server, a } = await setup();
    fault(server, PULL, () => errorResponse('gone', { minValidSeq: 5, reason: 'purged' }));
    fault(server, SESSION, () => errorResponse('unauthorized'));
    await sync(a);
    expect(getSyncStatus().state).toBe('signedOut');
  });
});

describe('stale key (reset elsewhere)', () => {
  it('stops at needsAttention when a pull page has another key generation', async () => {
    const { server, a } = await setup();
    const user = server.user('lifter');
    if (user !== undefined) user.dekGen = 2;
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.staleKey,
      attentionCode: 'stale_key',
    });
    expect(statusesOf(server, PUSH)).toEqual([]);
  });

  it('stops at needsAttention on a push stale_key', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, () => errorResponse('stale_key'));
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus().message).toBe(STATUS_COPY.staleKey);
  });

  it('drops a pending batch of another identity and rebuilds it', async () => {
    const { server, a } = await setup();
    const id = testId();
    await put('waterLogs', water({}, id), a.db);
    await setPendingBatch(a.db, {
      batchId: crypto.randomUUID(),
      userId: crypto.randomUUID(),
      dekGen: 1,
      changes: [{ id, table: 'waterLogs', baseSeq: 0, deleted: false, blob: 'AQ', rev: 1 }],
    });
    await sync(a);
    expect(server.records('lifter').has(id)).toBe(true);
    expect(await getPendingBatch(a.db)).toBeNull();
  });
});

describe('push faults', () => {
  it('stops pushing at the quota but keeps the outbox', async () => {
    const { a } = await setup({ quotaBytes: 10 });
    await put('waterLogs', water(), a.db);
    await sync(a);
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.quota,
      attentionCode: 'quota_exceeded',
    });
    expect(await a.db.outbox.count()).toBe(1);
  });

  it('replays a batch whose response was lost without a second sequence number', async () => {
    let lose = true;
    const { server, a } = await setup(
      {},
      {
        wrapFetch: (inner) => async (input, init) => {
          const response = await inner(input, init);
          if (lose && input.startsWith('/api/sync/push')) {
            lose = false;
            throw new TypeError('Failed to fetch');
          }
          return response;
        },
      },
    );
    await put('waterLogs', water(), a.db);
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(server.user('lifter')?.seq).toBe(2);
    expect(await a.db.outbox.count()).toBe(0);
    expect(await getPendingBatch(a.db)).toBeNull();
    expect(server.user('lifter')?.batches.size).toBe(1);
  });

  it('rebuilds a batch after batch_id_reused', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, () => errorResponse('batch_id_reused'), 1);
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(statusesOf(server, PUSH)).toEqual([422, 200]);
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it('halves a batch after a 413', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, (request) => {
      const body = request.body as { changes: unknown[] };
      return body.changes.length > 1 ? errorResponse('payload_too_large') : null;
    });
    for (let i = 0; i < 3; i += 1) await put('waterLogs', water(), a.db);
    await sync(a);
    expect(server.records('lifter').size).toBe(3);
    expect(statusesOf(server, PUSH)).toEqual([413, 200, 200, 200]);
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it.each([
    ['a JSON 413', () => errorResponse('payload_too_large')],
    ['a proxy 413 page', () => new Response('<html>Too large</html>', { status: 413 })],
  ])('holds one record as too large after %s until it is edited', async (_name, respond) => {
    const { server, a } = await setup();
    const removeFault = fault(server, PUSH, respond);
    const id = testId();
    await put('waterLogs', water({}, id), a.db);
    await sync(a);
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.tooLarge,
      attentionCode: 'payload_too_large',
    });
    expect((await getHeld(a.db))[id]?.reason).toBe('tooLarge');
    expect(await a.db.outbox.count()).toBe(1);
    // Held: the next run doesn't push it again.
    const pushes = statusesOf(server, PUSH).length;
    await sync(a);
    expect(statusesOf(server, PUSH)).toHaveLength(pushes);

    removeFault();
    await put('waterLogs', water(amount(100), id), a.db);
    await sync(a);
    expect(getSyncStatus().state).toBe('upToDate');
    expect(await getHeld(a.db)).toEqual({});
  });

  it('treats a 413 with an expired session as signed out, holding nothing', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, () => errorResponse('payload_too_large'));
    fault(server, SESSION, () => errorResponse('unauthorized'));
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus().state).toBe('signedOut');
    expect(await getHeld(a.db)).toEqual({});
    expect(await getPendingBatch(a.db)).not.toBeNull();
    expect((await getIdentity(a.db))?.signedIn).toBe(false);
    expect(await keyCount(a)).toBe(0);
  });

  it('keeps the batch when the results do not match it', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, () => Response.json({ results: [] }), 1);
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(await a.db.outbox.count()).toBe(0);
    expect(statusesOf(server, PUSH)).toEqual([200, 200]);
  });

  it('never pushes a record from a newer client, and drops orphan outbox rows', async () => {
    const { server, a } = await setup();
    const stored = await put('waterLogs', water(), a.db);
    await sync(a);
    const newer = { ...stored, id: testId(), v: 99 };
    await a.db.waterLogs.put(newer);
    await a.db.outbox.put({ id: newer.id, table: 'waterLogs', rev: 1, queuedAt: 1 });
    await a.db.outbox.put({ id: testId(), table: 'waterLogs', rev: 1, queuedAt: 2 });
    await sync(a);
    expect(server.records('lifter').has(newer.id)).toBe(false);
    expect((await a.db.outbox.toArray()).map((r) => r.id)).toEqual([newer.id]);
    expect(getSyncStatus().state).toBe('upToDate');
  });
});

describe('§7.4 error rows', () => {
  const cases: [string, readonly [string, string], () => Response | 'offline', string][] = [
    ['offline', PULL, () => 'offline', 'offline'],
    ['a 401', PULL, () => errorResponse('unauthorized'), 'signedOut'],
    ['a non-JSON 401', PULL, () => new Response('<html>', { status: 401 }), 'signedOut'],
    [
      'a 426',
      PULL,
      () => errorResponse('update_required', { minClientVersion: '9.0.0' }),
      'updateRequired',
    ],
    ['a 426 without minClientVersion', PULL, () => errorResponse('update_required'), 'retrying'],
    // A 426 must be `update_required` with `minClientVersion` (transport), so this one is unreadable: retry.
    ['a 426 with another code', PULL, () => coded(426, 'bad_request'), 'retrying'],
    ['a 507 with another code', PUSH, () => coded(507, 'server_error'), 'retrying'],
    ['a 500', PULL, () => errorResponse('server_error'), 'retrying'],
    ['a non-JSON 502', PULL, () => new Response('<html>', { status: 502 }), 'offline'],
    ['a non-JSON 400', PULL, () => new Response('<html>', { status: 400 }), 'retrying'],
    ['a 401 on push', PUSH, () => errorResponse('unauthorized'), 'signedOut'],
  ];
  it.each(cases)('maps %s', async (_name, route, respond, state) => {
    const { server, a } = await setup();
    fault(server, route, respond);
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus().state).toBe(state);
    expect(await a.db.outbox.count()).toBe(1);
    if (state === 'signedOut') {
      expect((await getIdentity(a.db))?.signedIn).toBe(false);
      expect(await keyCount(a)).toBe(0);
    }
  });

  it.each([
    ['a 400', () => errorResponse('bad_request')],
    ['a 403 signup_closed', () => errorResponse('signup_closed')],
    ['a forbidden code at 400', () => coded(400, 'forbidden')],
    ['a 404', () => errorResponse('not_found')],
    ['a 429 with another code', () => coded(429, 'bad_request')],
  ])(
    'shows badRequest for %s with a good session, without a retry loop',
    async (_name, respond) => {
      const { server, a } = await setup();
      fault(server, PUSH, respond);
      await put('waterLogs', water(), a.db);
      await sync(a);
      expect(getSyncStatus()).toMatchObject({
        state: 'needsAttention',
        message: STATUS_COPY.badRequest,
        attentionCode: 'bad_request',
      });
    },
  );

  it('shows the forbidden copy for a 403 forbidden, without a retry loop', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, () => errorResponse('forbidden'));
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.forbidden,
      attentionCode: 'forbidden',
    });
    const pushes = statusesOf(server, PUSH).length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(statusesOf(server, PUSH)).toHaveLength(pushes);
  });

  it('treats a 400 before an expired session as signed out', async () => {
    const { server, a } = await setup();
    fault(server, PUSH, () => errorResponse('bad_request'));
    fault(server, SESSION, () => errorResponse('unauthorized'));
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus().state).toBe('signedOut');
  });

  it('waits at least Retry-After after a 429', async () => {
    const { server, a } = await setup();
    fault(server, PULL, () => errorResponse('rate_limited', {}, { 'Retry-After': '60' }), 1);
    await sync(a);
    expect(getSyncStatus().state).toBe('retrying');
    const pulls = statusesOf(server, PULL).length;
    await engineFor(a).requestSync();
    expect(statusesOf(server, PULL)).toHaveLength(pulls);
  });

  it('halts after a 401: later runs do nothing', async () => {
    const { server, a } = await setup();
    fault(server, PULL, () => errorResponse('unauthorized'), 1);
    await sync(a);
    const requests = server.log.length;
    await engineFor(a).requestSync();
    expect(server.log).toHaveLength(requests);
  });

  it('flags a record stamped over 24 hours in the future', async () => {
    const { a, b, account } = await setup();
    const node = 'bbbbbbbbbbbbbbbb';
    const id = testId();
    const record = stamp(
      'waterLogs',
      null,
      water({}, id) as unknown as StampInput,
      initialClock(node),
      node,
      Date.now() + 3 * 86_400_000,
    ).record;
    await pushRaw(a, account, id, await blobFor(account, id, 'waterLogs', record));
    await signInDirect(b, account);
    await sync(b);
    expect(await b.db.waterLogs.get(id)).toBeDefined();
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.clock,
      attentionCode: 'clock_skew',
    });
    // The warning outlives the run that found the record.
    await engineFor(b).requestSync();
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.clock,
      attentionCode: 'clock_skew',
    });
  });
});

describe('foreign rows', () => {
  it('quarantines every unreadable row and never blocks the rest', async () => {
    const { a, b, account } = await setup();
    const good = await put('waterLogs', water(), a.db);
    await sync(a);
    const ids = [testId(), testId(), testId(), testId(), testId()];
    const [wrongUser, unknownTable, idMismatch, invalid, garbage] = ids as [
      string,
      string,
      string,
      string,
      string,
    ];
    await pushRaw(
      a,
      account,
      wrongUser,
      await blobFor(
        account,
        wrongUser,
        'waterLogs',
        { ...good, id: wrongUser },
        crypto.randomUUID(),
      ),
    );
    await pushRaw(
      a,
      account,
      unknownTable,
      await blobFor(account, unknownTable, 'nope', { ...good, id: unknownTable }),
    );
    await pushRaw(a, account, idMismatch, await blobFor(account, idMismatch, 'waterLogs', good));
    await pushRaw(
      a,
      account,
      invalid,
      await blobFor(account, invalid, 'waterLogs', { ...good, id: invalid, amount: 'x' }),
    );
    // Format version 1, the account's dekGen, then zeros: long enough for the server, unreadable by the client.
    await pushRaw(a, account, garbage, `AQAAAAEA${'A'.repeat(56)}`);
    await signInDirect(b, account);
    await sync(b);
    const foreign = await b.db.foreign.toArray();
    expect(Object.fromEntries(foreign.map((f) => [f.id, f.error]))).toEqual({
      [wrongUser]: 'decrypt',
      [unknownTable]: 'unknownTable',
      [idMismatch]: 'idMismatch',
      [invalid]: 'invalid',
      [garbage]: 'decrypt',
    });
    expect(foreign.every((f) => f.appVersion === '' || typeof f.appVersion === 'string')).toBe(
      true,
    );
    expect(await b.db.waterLogs.get(good.id)).toBeDefined();
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it('retries foreign rows: a readable one is applied, a stale one is dropped', async () => {
    const { a, account } = await setup();
    const stored = await put('waterLogs', water(), a.db);
    await sync(a);
    const fresh = { ...stored, id: testId() };
    const { fromBase64url } = await import('../db/keys.ts');
    await a.db.foreign.bulkPut([
      {
        id: fresh.id,
        seq: 50,
        deleted: false,
        blob: fromBase64url(await blobFor(account, fresh.id, 'waterLogs', fresh)),
        error: 'upcast',
        receivedAt: 1,
        appVersion: '0.9.0',
      },
      {
        id: stored.id,
        seq: 1,
        deleted: false,
        blob: new Uint8Array(8),
        error: 'decrypt',
        receivedAt: 1,
        appVersion: '0.9.0',
      },
    ]);
    await engineFor(a).retryForeign();
    expect(await a.db.foreign.count()).toBe(0);
    expect(await a.db.waterLogs.get(fresh.id)).toBeDefined();
    expect((await a.db.recordSeq.get(fresh.id))?.seq).toBe(50);
  });

  it('holds a record whose conflict row is unreadable instead of pushing it forever', async () => {
    const { server, a, b, account } = await setup();
    const stored = await put('waterLogs', water(), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    const bad = await blobFor(account, stored.id, 'waterLogs', stored, crypto.randomUUID());
    await pushRaw(a, account, stored.id, bad, 1);
    await put('waterLogs', water(amount(321), stored.id), b.db);
    await sync(b);
    expect((await getHeld(b.db))[stored.id]?.reason).toBe('unreadable');
    expect(await b.db.foreign.get(stored.id)).toBeDefined();
    const pushes = statusesOf(server, PUSH).length;
    await sync(b);
    expect(statusesOf(server, PUSH)).toHaveLength(pushes);
  });
});

/** Records the query string of every pull request (`since=…&mode=…`) without changing the response. */
function pullQueries(server: ReferenceServer): string[] {
  const seen: string[] = [];
  server.intercept((request) => {
    if (isRoute(request, PULL[0], PULL[1])) seen.push(request.query.toString());
    return null;
  });
  return seen;
}

/** A device whose next push runs `hook` first (once), or whose push responses are lost while `lose` says so. */
function hookedFetch(state: {
  beforePush: (() => Promise<void>) | null;
  losePush: number;
  cutPullAfter: number | null;
}): NonNullable<DeviceOptions['wrapFetch']> {
  return (inner) => async (input, init) => {
    if (input.startsWith('/api/sync/push')) {
      const hook = state.beforePush;
      if (hook !== null) {
        state.beforePush = null;
        await hook();
      }
      const response = await inner(input, init);
      if (state.losePush > 0) {
        state.losePush -= 1;
        throw new TypeError('Failed to fetch');
      }
      return response;
    }
    if (input.startsWith('/api/sync/pull') && state.cutPullAfter !== null) {
      if (state.cutPullAfter <= 0) {
        state.cutPullAfter = null;
        throw new TypeError('Failed to fetch');
      }
      state.cutPullAfter -= 1;
    }
    return inner(input, init);
  };
}

describe('engine and push branches', () => {
  it('keeps an outbox row edited while its push is in flight, and delivers the edit next', async () => {
    const server = createReferenceServer();
    const state = {
      beforePush: null as (() => Promise<void>) | null,
      losePush: 0,
      cutPullAfter: null,
    };
    const a = await makeDevice(server, 'a', { wrapFetch: hookedFetch(state) });
    const b = await makeDevice(server, 'b');
    devices = [a, b];
    const account = await signUpDirect(a, 'lifter');
    const id = testId();
    await put('waterLogs', water(amount(100), id), a.db);
    state.beforePush = async () => {
      await put('waterLogs', water(amount(200), id), a.db);
    };
    const engine = engineFor(a);
    engine.start();
    await engine.requestSync();
    expect(state.beforePush).toBeNull();
    // The ok was for rev 1: the row (now rev 2) survived it (§7.7 invariant 1), so a second round pushed the edit.
    expect(statusesOf(server, PUSH)).toEqual([200, 200]);
    expect(await a.db.outbox.count()).toBe(0);
    await signInDirect(b, account);
    await sync(b);
    expect((await b.db.waterLogs.get(id))?.amount.value).toBe(200);
  });

  it('follows nextSeq across pull pages', async () => {
    const { server, a, b, account } = await setup({ pullLimit: 2 });
    for (let i = 0; i < 5; i += 1) await put('waterLogs', water(), a.db);
    await sync(a);
    await signInDirect(b, account);
    const queries = pullQueries(server);
    await sync(b);
    // Three pages (the later run of `sync` starts at the new cursor).
    expect(queries.slice(0, 3)).toEqual(['since=0', 'since=2', 'since=4']);
    expect(queries.slice(3).every((q) => q === 'since=5')).toBe(true);
    expect(await b.db.waterLogs.count()).toBe(5);
    expect(await getCursor(b.db)).toBe(5);
  });

  it('holds a record whose blob alone is over the limit without sending it', async () => {
    const { server, a } = await setup();
    const stored = await put('waterLogs', water(), a.db);
    await sync(a);
    // A record whose blob can never pass the server's 413 check (core pushLimitError).
    const huge = { ...stored, filler: 'x'.repeat(LIMITS.maxBlobBytes + 1024) };
    await a.db.waterLogs.put(huge);
    await a.db.outbox.put({ id: stored.id, table: 'waterLogs', rev: 7, queuedAt: 1 });
    const pushes = statusesOf(server, PUSH).length;
    await sync(a);
    expect(statusesOf(server, PUSH)).toHaveLength(pushes);
    expect((await getHeld(a.db))[stored.id]).toEqual({ rev: 7, reason: 'tooLarge' });
    expect(getSyncStatus()).toMatchObject({
      state: 'needsAttention',
      message: STATUS_COPY.tooLarge,
      attentionCode: 'payload_too_large',
    });
  });

  it('restarts an interrupted full resync from 0 with mode=full', async () => {
    const server = createReferenceServer({ pullLimit: 2 });
    const state = { beforePush: null, losePush: 0, cutPullAfter: null as number | null };
    const a = await makeDevice(server, 'a');
    const b = await makeDevice(server, 'b', { wrapFetch: hookedFetch(state) });
    devices = [a, b];
    const account = await signUpDirect(a, 'lifter');
    for (let i = 0; i < 5; i += 1) await put('waterLogs', water(), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    await setCursor(b.db, 1000);
    const queries = pullQueries(server);
    // The 410 pull, then page 1 of the full resync; page 2 never arrives (the tab died).
    state.cutPullAfter = 2;
    await sync(b);
    expect(queries).toEqual(['since=1000', 'since=0&mode=full']);
    expect(await getFlag(b.db, STATE.fullResync)).toBe(true);
    await b.engine?.stop();
    b.engine = null;
    queries.length = 0;
    await sync(b);
    expect(queries[0]).toBe('since=0&mode=full');
    expect(await getFlag(b.db, STATE.fullResync)).toBe(false);
    expect(await data(b.db)).toBe(await data(a.db));
  });

  it.each([
    ['without a reason', {}, 'unknown'],
    ['with a reason this client does not know', { reason: 'compacted' }, 'compacted'],
  ])('runs a full resync after a 410 %s', async (_name, extra: Record<string, unknown>, logged) => {
    const { server, a } = await setup();
    await put('waterLogs', water(), a.db);
    await sync(a);
    const queries = pullQueries(server);
    fault(
      server,
      PULL,
      () =>
        Response.json(
          { error: { code: 'gone', message: 'Gone' }, minValidSeq: 0, ...extra },
          { status: 410 },
        ),
      1,
    );
    await engineFor(a).requestSync();
    expect(queries).toEqual(['since=1', 'since=0&mode=full']);
    expect(
      pendingLogEntries().some((e) => e.code === 'pull.gone' && e.data?.['reason'] === logged),
    ).toBe(true);
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it('adds no outbox row on two devices pulling a record that lacks a defaulted field', async () => {
    const server = createReferenceServer();
    const [a, b, c] = [
      await makeDevice(server, 'a'),
      await makeDevice(server, 'b'),
      await makeDevice(server, 'c'),
    ];
    devices = [a, b, c];
    const account = await signUpDirect(a, 'lifter');
    const id = testId();
    const node = 'dddddddddddddddd';
    const full = stamp(
      'bodyMetrics',
      null,
      weight(80, {}, id) as unknown as StampInput,
      initialClock(node),
      node,
      Date.now(),
    ).record as unknown as Record<string, unknown>;
    // An older client's record: no `note` (the table defaults it to '').
    const older: Record<string, unknown> = { ...full };
    delete older['note'];
    await pushRaw(a, account, id, await blobFor(account, id, 'bodyMetrics', older));
    const seq = server.user('lifter')?.seq;
    await signInDirect(b, account, { merge: false });
    await signInDirect(c, account, { merge: false });
    await sync(b);
    await sync(c);
    expect(await b.db.outbox.count()).toBe(0);
    expect(await c.db.outbox.count()).toBe(0);
    expect(server.user('lifter')?.seq).toBe(seq);
    expect((await b.db.bodyMetrics.get(id))?.note).toBe('');
    expect(await data(b.db)).toBe(await data(c.db));
  });
});

describe('replays and stops', () => {
  it('never lowers recordSeq for a replayed ok older than a later pull', async () => {
    const server = createReferenceServer();
    const state = { beforePush: null, losePush: 99, cutPullAfter: null };
    const a = await makeDevice(server, 'a', { wrapFetch: hookedFetch(state) });
    const b = await makeDevice(server, 'b');
    devices = [a, b];
    const account = await signUpDirect(a, 'lifter');
    const id = testId();
    await put('waterLogs', water(amount(100), id), a.db);
    await sync(a);
    // The server stored A's push at seq 1, but A never heard back (nor from its replays in that run).
    expect(server.records('lifter').get(id)?.seq).toBe(1);
    expect(await getPendingBatch(a.db)).not.toBeNull();
    state.losePush = 0;
    await a.engine?.stop();
    a.engine = null;
    await signInDirect(b, account);
    await sync(b);
    await put('waterLogs', water(amount(300), id), b.db);
    await sync(b);
    expect(server.records('lifter').get(id)?.seq).toBe(2);
    // A pulls seq 2 first, then replays the batch: its stored result says seq 1.
    await sync(a);
    expect(statusesOf(server, PUSH).length).toBeGreaterThanOrEqual(3);
    expect((await a.db.recordSeq.get(id))?.seq).toBe(2);
    expect((await a.db.waterLogs.get(id))?.amount.value).toBe(300);
    expect(await data(a.db)).toBe(await data(b.db));
  });

  it('applies a replayed conflict row older than a later pull without going back', async () => {
    const server = createReferenceServer();
    const state = {
      beforePush: null as (() => Promise<void>) | null,
      losePush: 0,
      cutPullAfter: null,
    };
    const a = await makeDevice(server, 'a', { wrapFetch: hookedFetch(state) });
    const b = await makeDevice(server, 'b');
    devices = [a, b];
    const account = await signUpDirect(a, 'lifter');
    const id = testId();
    await put('waterLogs', water(amount(100), id), a.db);
    await sync(a);
    await signInDirect(b, account);
    await sync(b);
    // B wins a race (seq 2); A's push conflicts against it and A loses the response.
    state.beforePush = async () => {
      await put('waterLogs', water(amount(200), id), b.db);
      await sync(b);
      state.losePush = 99;
    };
    await put('waterLogs', water(amount(150), id), a.db);
    await sync(a);
    expect(server.user('lifter')?.seq).toBe(2);
    expect(await getPendingBatch(a.db)).not.toBeNull();
    state.losePush = 0;
    await a.engine?.stop();
    a.engine = null;
    // B writes again (seq 3); A pulls it, then the replayed result hands back the seq 2 row.
    await put('waterLogs', water(amount(400), id), b.db);
    await sync(b);
    await sync(a);
    expect((await a.db.recordSeq.get(id))?.seq).toBeGreaterThanOrEqual(3);
    expect((await a.db.waterLogs.get(id))?.amount.value).toBe(400);
    await sync(b);
    expect(await data(a.db)).toBe(await data(b.db));
    expect(await a.db.outbox.count()).toBe(0);
  });

  it('keeps pulling on later runs after a 507', async () => {
    const { server, a, b, account } = await setup();
    await signInDirect(b, account, { merge: false });
    const quota = () => errorResponse('quota_exceeded');
    let removeQuota = fault(server, PUSH, quota);
    await put('waterLogs', water(), a.db);
    await sync(a);
    expect(getSyncStatus().message).toBe(STATUS_COPY.quota);
    removeQuota();
    const fromB = await put('waterLogs', water(amount(900)), b.db);
    await sync(b);
    removeQuota = fault(server, PUSH, quota);
    await engineFor(a).requestSync();
    expect((await a.db.waterLogs.get(fromB.id))?.amount.value).toBe(900);
    expect(getSyncStatus().message).toBe(STATUS_COPY.quota);
    expect(await a.db.outbox.count()).toBe(1);
    removeQuota();
  });

  it('makes no request on later triggers after a 426', async () => {
    const { server, a } = await setup();
    fault(server, PULL, () => errorResponse('update_required', { minClientVersion: '9.0.0' }), 1);
    await sync(a);
    expect(getSyncStatus().state).toBe('updateRequired');
    const requests = server.log.length;
    await put('waterLogs', water(), a.db);
    await engineFor(a).requestSync();
    await engineFor(a).requestSync();
    expect(server.log).toHaveLength(requests);
  });

  it(`stops after ${String(MAX_PUSH_ROUNDS)} push rounds in one run`, async () => {
    const { server, a } = await setup();
    // Every push conflicts with `refetch`: without the cap a run would loop forever.
    fault(server, PUSH, (request) => {
      const body = request.body as { changes: { id: string }[] };
      return Response.json({
        results: body.changes.map((c) => ({ id: c.id, status: 'conflict', refetch: true })),
      });
    });
    await put('waterLogs', water(), a.db);
    await sync(a);
    // One run (`sync` may run twice: start and the request).
    const before = { push: statusesOf(server, PUSH).length, pull: statusesOf(server, PULL).length };
    await engineFor(a).requestSync();
    expect(statusesOf(server, PUSH).length - before.push).toBe(MAX_PUSH_ROUNDS);
    // One pull, then one after each refetch round.
    expect(statusesOf(server, PULL).length - before.pull).toBe(MAX_PUSH_ROUNDS + 1);
    expect(await a.db.outbox.count()).toBe(1);
  });
});
