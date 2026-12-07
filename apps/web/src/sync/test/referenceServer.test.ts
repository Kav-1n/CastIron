/**
 * The reference server's own contract checks against B3 (`apps/server` routes and pipeline tests): the
 * `minValidSeq <= seq` floor after a purge and a reset, and the two-layer error precedence of a push.
 */
import { describe, expect, it } from 'vitest';
import {
  CLIENT_VERSION_HEADER,
  LIMITS,
  PROTOCOL_HEADER,
  resetConfirmation,
} from '@castiron/core/sync';
import { toBase64url } from '../../db/keys.ts';
import { createReferenceServer, type ReferenceServerOptions } from './referenceServer.ts';

const JSON_TYPE = { 'Content-Type': 'application/json' };

/** A blob with the given format version and key generation and 43 zero bytes (48 bytes in all). */
function blob(dekGen = 1, version = 0x01): string {
  const bytes = new Uint8Array(48);
  bytes[0] = version;
  new DataView(bytes.buffer).setUint32(1, dekGen);
  return toBase64url(bytes);
}

function change(deleted = false, b = blob()): Record<string, unknown> {
  return { id: crypto.randomUUID(), baseSeq: 0, deleted, blob: b };
}

/** A raw client of `server`: the protocol headers, and JSON bodies labelled as JSON unless `headers` says otherwise. */
function rawClient(server: ReturnType<typeof createReferenceServer>) {
  const client = server.client();
  async function call(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const text =
      typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body);
    const res = await client.fetch(path, {
      method,
      ...(text === undefined ? {} : { body: text }),
      headers: {
        [PROTOCOL_HEADER]: '1',
        [CLIENT_VERSION_HEADER]: '1.0.0',
        ...(text === undefined ? {} : JSON_TYPE),
        ...headers,
      },
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }
  return {
    call,
    push: (changes: unknown[], extra: Record<string, unknown> = {}) =>
      call('POST', '/api/sync/push', {
        batchId: crypto.randomUUID(),
        dekGen: 1,
        changes,
        ...extra,
      }),
    pull: (since: number, full = false) =>
      call('GET', `/api/sync/pull?since=${since}${full ? '&mode=full' : ''}`),
    register: () =>
      call('POST', '/api/auth/register', { username: 'alice', authKey: 'k', deviceName: 'Test' }),
  };
}

async function signedIn(options: ReferenceServerOptions = {}) {
  const server = createReferenceServer(options);
  const client = rawClient(server);
  expect((await client.register()).status).toBe(200);
  return { server, client };
}

describe('minValidSeq stays at or below seq', () => {
  it('ends a full resync past a purged tombstone so the next incremental pull works (B3 fixture)', async () => {
    const { server, client } = await signedIn();
    for (let left = 501; left > 0; left -= LIMITS.maxChanges) {
      const n = Math.min(left, LIMITS.maxChanges);
      expect((await client.push(Array.from({ length: n }, () => change()))).status).toBe(200);
    }
    const tomb = await client.push([change(true)]);
    expect(tomb.body['results']).toEqual([expect.objectContaining({ status: 'ok', seq: 502 })]);
    server.purgeTombstones('alice', 502);
    expect(server.user('alice')).toMatchObject({ seq: 502, minValidSeq: 502 });

    const first = await client.pull(0, true);
    expect(first.body).toMatchObject({ nextSeq: 500, hasMore: true });
    const second = await client.pull(500, true);
    expect(second.body).toMatchObject({ nextSeq: 502, hasMore: false, minValidSeq: 502 });
    const next = await client.pull(502);
    expect(next.status).toBe(200);
    expect(next.body).toMatchObject({ changes: [], nextSeq: 502, hasMore: false });
    expect((await client.pull(500)).body).toMatchObject({ reason: 'purged', minValidSeq: 502 });
  });

  it('leaves the floor alone when nothing was purged', async () => {
    const { server, client } = await signedIn();
    await client.push([change()]);
    server.purgeTombstones('alice', 1);
    expect(server.user('alice')?.minValidSeq).toBe(0);
  });

  it('gives a reset its own seq and makes it the floor', async () => {
    const { server, client } = await signedIn();
    await client.push([change(), change(), change()]);
    const reset = await client.call('POST', '/api/account/reset', {
      confirm: resetConfirmation('alice'),
    });
    expect(reset.status).toBe(200);
    expect(server.user('alice')).toMatchObject({ dekGen: 2, seq: 4, minValidSeq: 4 });
    expect((await client.pull(0, true)).body).toMatchObject({ nextSeq: 4, minValidSeq: 4 });
    expect((await client.pull(3)).body).toMatchObject({ reason: 'purged', minValidSeq: 4 });
  });
});

describe('push error precedence', () => {
  it('answers 426 before the body rules', async () => {
    const { client } = await signedIn();
    const res = await client.call('POST', '/api/sync/push', 'x', {
      [PROTOCOL_HEADER]: '0',
      'Content-Type': 'text/plain',
    });
    expect(res.status).toBe(426);
  });

  it('answers a body not labelled JSON with 400 before the size and the session', async () => {
    const server = createReferenceServer({ maxBodyBytes: 10 });
    const res = await rawClient(server).call('POST', '/api/sync/push', 'x'.repeat(100), {
      'Content-Type': 'text/plain',
    });
    expect(res).toMatchObject({ status: 400, body: { error: { code: 'bad_request' } } });
  });

  it('answers an oversize body with 413 before the session', async () => {
    const server = createReferenceServer({ maxBodyBytes: 10 });
    const res = await rawClient(server).call('POST', '/api/sync/push', { pad: 'x'.repeat(100) });
    expect(res.status).toBe(413);
  });

  it('answers invalid JSON with 401 without a session and 400 with one', async () => {
    const anonymous = rawClient(createReferenceServer());
    expect((await anonymous.call('POST', '/api/sync/push', '{nope')).status).toBe(401);
    const { client } = await signedIn();
    expect((await client.call('POST', '/api/sync/push', '{nope')).status).toBe(400);
    expect((await client.call('POST', '/api/auth/login', '{nope')).status).toBe(400);
  });

  it('checks the blob header (format version and key generation) as 400 before 413 and 409', async () => {
    const { client } = await signedIn();
    expect((await client.push([change(false, blob(1, 0x02))])).status).toBe(400);
    expect((await client.push([change(false, blob(2))])).status).toBe(400);
    const tooMany = Array.from({ length: LIMITS.maxChanges + 1 }, () => change(false, blob(2)));
    expect((await client.push(tooMany, { dekGen: 2 })).status).toBe(413);
    const stale = await client.push([change(false, blob(2))], { dekGen: 2 });
    expect(stale).toMatchObject({ status: 409, body: { error: { code: 'stale_key' } } });
  });

  it('answers a reused batch id with 422 before a stale key, and a stale key with 409 before the quota', async () => {
    const { client } = await signedIn({ quotaBytes: 0 });
    const batchId = crypto.randomUUID();
    expect((await client.push([change()], { batchId })).status).toBe(200);
    const reused = await client.push([change(false, blob(2))], { batchId, dekGen: 2 });
    expect(reused).toMatchObject({ status: 422, body: { error: { code: 'batch_id_reused' } } });
    expect((await client.push([change(false, blob(2))], { dekGen: 2 })).status).toBe(409);
    expect((await client.push([change()])).status).toBe(507);
  });
});
