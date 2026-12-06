import { describe, expect, it } from 'vitest';
import { BACKENDS, useDb } from '../test/backends.ts';
import { DAY, makeBlob, makeHarness, signedIn, uuid, type Client } from '../test/harness.ts';
import type { LogEntry } from '../log.ts';
import { PUSH_BATCH_TTL_MS, RATE_LIMIT_TTL_MS, TOMBSTONE_TTL_MS, runDailyJob } from './daily.ts';

async function pushChange(client: Client, id: string, baseSeq: number, deleted = false) {
  const res = await client.call('POST', '/api/sync/push', {
    batchId: uuid(),
    dekGen: 1,
    changes: [{ id, baseSeq, deleted, blob: makeBlob() }],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

describe.each(BACKENDS)('daily job (%s)', (backend) => {
  const db = useDb(backend);

  it('purges tombstones older than 90 days, raising min_valid_seq and freeing their bytes', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    const [keep, old, recent] = [uuid(), uuid(), uuid()];
    await pushChange(client, keep, 0);
    await pushChange(client, old, 0);
    await pushChange(client, old, 2, true); // seq 3
    h.clock.advance(30 * DAY);
    await pushChange(client, recent, 0);
    await pushChange(client, recent, 4, true); // seq 5, 30 days younger

    h.clock.advance(TOMBSTONE_TTL_MS - 30 * DAY + DAY);
    const logs: LogEntry[] = [];
    const result = await runDailyJob(h.db, h.clock.now, (entry) => logs.push(entry));
    expect(result).toMatchObject({ tombstonesPurged: 1, usersTouched: 1 });
    expect(logs).toEqual([{ level: 'info', event: 'daily_job', ...result }]);

    const ids = (await h.db.all<{ id: string }>('SELECT id FROM records ORDER BY seq')).map(
      (r) => r.id,
    );
    expect(ids).toEqual([keep, recent]);
    expect(
      await h.db.first('SELECT min_valid_seq, bytes_used FROM users WHERE id = ?1', [userId]),
    ).toEqual({ min_valid_seq: 3, bytes_used: 2 * makeBlob().length });

    // Running again changes nothing.
    expect((await runDailyJob(h.db, h.clock.now)).tombstonesPurged).toBe(0);
  });

  it('deletes expired sessions, recovery tokens, push batches and rate-limit windows, and keeps live ones', async () => {
    const h = makeHarness(db());
    const { client, creds, userId } = await signedIn(h);
    await pushChange(client, uuid(), 0);
    await h.client().call('POST', '/api/auth/recover/start', {
      username: creds.username,
      recoveryAuthKey: creds.recoveryAuthKey,
    });
    const counts = async () =>
      h.db.first<Record<string, number>>(
        `SELECT (SELECT COUNT(*) FROM sessions) AS sessions,
                (SELECT COUNT(*) FROM recovery_tokens) AS tokens,
                (SELECT COUNT(*) FROM push_batches) AS batches,
                (SELECT COUNT(*) FROM rate_limits) AS limits`,
      );
    expect(await counts()).toEqual({ sessions: 1, tokens: 1, batches: 1, limits: 2 });

    await runDailyJob(h.db, h.clock.now);
    expect(await counts()).toEqual({ sessions: 1, tokens: 1, batches: 1, limits: 2 });

    h.clock.advance(Math.max(PUSH_BATCH_TTL_MS, RATE_LIMIT_TTL_MS) + DAY);
    // A fresh session and push survive; everything that aged out goes.
    const device = h.client();
    await device.login(creds);
    await pushChange(device, uuid(), 0);
    await runDailyJob(h.db, h.clock.now);
    expect(await counts()).toEqual({ sessions: 2, tokens: 0, batches: 1, limits: 1 });

    h.clock.advance(61 * DAY);
    await runDailyJob(h.db, h.clock.now);
    expect((await counts())?.sessions).toBe(0);
    expect(await h.db.first('SELECT id FROM users WHERE id = ?1', [userId])).not.toBeNull();
  });

  it('recomputes bytes_used for the least recently checked users', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h);
    await pushChange(client, uuid(), 0);
    await h.db.run('UPDATE users SET bytes_used = 999999 WHERE id = ?1', [userId]);
    const result = await runDailyJob(h.db, h.clock.now);
    expect(result.usersRechecked).toBe(1);
    expect(
      await h.db.first('SELECT bytes_used, bytes_checked_at FROM users WHERE id = ?1', [userId]),
    ).toEqual({
      bytes_used: makeBlob().length,
      bytes_checked_at: h.clock.now,
    });
  });
});
