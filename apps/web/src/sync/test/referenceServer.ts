/**
 * An in-memory reference server for the sync unit tests (ARCHITECTURE §8–§9, B3's reviewed contract). It serves the
 * same JSON as `apps/server` through an injected `fetch`, so the real transport, engine and account code run against
 * it. Test-only: nothing in the app imports this directory.
 *
 * Covered: auth (prelogin with a fake salt for unknown users, register, login, logout, session, recovery),
 * account endpoints (keys, passphrase, kit, reset, delete, sessions), push (base check, seq assignment, batch replay
 * with re-read conflicts, 422 on a reused id with another body, `stale_key`, the soft quota, the 413 limits, the
 * conflict budget with `refetch`) and pull (pages by rows and blob characters, `nextSeq` at the high-water mark,
 * `minValidSeq`, 410 `purged` / `cursorAhead`, `mode=full`). Faults are injected per request with `intercept`.
 */
import {
  CLIENT_VERSION_HEADER,
  compareSemver,
  ERROR_STATUS,
  LIMITS,
  PROTOCOL_HEADER,
  PushRequest,
  pushLimitError,
  resetConfirmation,
  V1_KDF,
  type ErrorCode,
} from '@castiron/core/sync';
import { normalizeUsername } from '@castiron/core/text';
import { fromBase64url, toBase64url } from '../../db/keys.ts';

export interface ServerRecord {
  seq: number;
  deleted: boolean;
  blob: string;
}

interface User {
  readonly userId: string;
  readonly username: string;
  salt: string;
  authKey: string;
  recoveryAuthKey: string;
  wrappedDekPw: string;
  wrappedDekRec: string;
  dekGen: number;
  seq: number;
  minValidSeq: number;
  bytesUsed: number;
  readonly createdAt: number;
  readonly records: Map<string, ServerRecord>;
  readonly batches: Map<string, { hash: string; applied: Map<string, number> }>;
}

interface Session {
  readonly id: string;
  readonly userId: string;
  readonly deviceName: string;
  readonly createdAt: number;
  lastUsedAt: number;
}

export interface ServerRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  /** The parsed JSON body; undefined when there is none or it is not JSON (`jsonInvalid`). */
  readonly body: unknown;
  readonly bodyBytes: number;
  /** A non-empty body that is not JSON. */
  readonly jsonInvalid: boolean;
  readonly headers: Headers;
  readonly keepalive: boolean;
}

/** Returns a response to send instead, `'offline'` to fail the fetch, or null to serve normally. */
export type Interceptor = (request: ServerRequest) => Response | 'offline' | null;

export interface ReferenceServerOptions {
  readonly quotaBytes?: number;
  readonly pullLimit?: number;
  readonly pullPageBytes?: number;
  /** Conflict `current` rows share this budget of blob characters; later conflicts say `refetch`. */
  readonly conflictBudget?: number;
  readonly maxBodyBytes?: number;
  readonly minClientVersion?: string;
  readonly signupClosed?: boolean;
  readonly now?: () => number;
}

export function errorResponse(
  code: ErrorCode,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { error: { code, message: code }, ...extra },
    { status: ERROR_STATUS[code], headers },
  );
}

function uuid(): string {
  return crypto.randomUUID();
}

function randomToken(): string {
  return toBase64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The blob header's key generation (bytes 1–4, big-endian), or null when the blob is too short. */
export function blobDekGen(blob: string): number | null {
  const bytes = fromBase64url(blob);
  if (bytes.length < 5) return null;
  return new DataView(bytes.buffer, bytes.byteOffset).getUint32(1);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** The routes served without a session; every other route answers `401` before it reads the body. */
const PUBLIC_ROUTES = new Set([
  'GET /api/health',
  'POST /api/auth/prelogin',
  'POST /api/auth/register',
  'POST /api/auth/login',
  'POST /api/auth/recover/start',
  'POST /api/auth/recover/finish',
]);

function isJsonContentType(value: string | null): boolean {
  return value?.split(';')[0]?.trim().toLowerCase() === 'application/json';
}

/** Whether a blob carries format version 1 and the batch's key generation (B3's header check, a 400). */
function blobHeaderOk(blob: string, dekGen: number): boolean {
  try {
    return fromBase64url(blob)[0] === 0x01 && blobDekGen(blob) === dekGen;
  } catch {
    return false;
  }
}

function str(body: unknown, key: string): string {
  if (!isObject(body)) return '';
  const value = body[key];
  return typeof value === 'string' ? value : '';
}

export function createReferenceServer(options: ReferenceServerOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const quotaBytes = options.quotaBytes ?? 100 * 1024 * 1024;
  const pullLimit = options.pullLimit ?? LIMITS.pullLimit;
  const pullPageBytes = options.pullPageBytes ?? LIMITS.pullPageBytes;
  const conflictBudget = options.conflictBudget ?? LIMITS.pullPageBytes;
  const maxBodyBytes = options.maxBodyBytes ?? LIMITS.maxBodyBytes;
  let signupClosed = options.signupClosed ?? false;
  let minClientVersion = options.minClientVersion ?? '0.0.0';

  const users = new Map<string, User>();
  const usersById = new Map<string, User>();
  const sessions = new Map<string, Session>();
  const tokens = new Map<string, string>();
  const interceptors: Interceptor[] = [];
  const log: { method: string; path: string; keepalive: boolean; status: number }[] = [];

  function fakeSalt(username: string): string {
    const bytes = new Uint8Array(16);
    for (let i = 0; i < username.length; i++) {
      const index = i % 16;
      bytes[index] = ((bytes[index] ?? 0) * 31 + username.charCodeAt(i)) & 0xff;
    }
    return toBase64url(bytes);
  }

  function newSession(userId: string, deviceName: string): Session {
    const session: Session = {
      id: uuid(),
      userId,
      deviceName,
      createdAt: now(),
      lastUsedAt: now(),
    };
    sessions.set(session.id, session);
    return session;
  }

  function revokeOthers(userId: string, keep: string | null): void {
    for (const [id, session] of sessions) {
      if (session.userId === userId && id !== keep) sessions.delete(id);
    }
  }

  function withCookie(response: Response, sessionId: string | null): Response {
    const headers = new Headers(response.headers);
    headers.set('X-Test-Session', sessionId ?? '');
    return new Response(response.body, { status: response.status, headers });
  }

  function pullPage(user: User, since: number, full: boolean): Response {
    if (since > user.seq) {
      return errorResponse('gone', { minValidSeq: user.minValidSeq, reason: 'cursorAhead' });
    }
    if (!full && since > 0 && since < user.minValidSeq) {
      return errorResponse('gone', { minValidSeq: user.minValidSeq, reason: 'purged' });
    }
    const rows = [...user.records.entries()]
      .filter(([, r]) => r.seq > since)
      .sort((a, b) => a[1].seq - b[1].seq);
    const changes: { id: string; seq: number; deleted: boolean; blob: string }[] = [];
    let chars = 0;
    for (const [id, r] of rows) {
      if (changes.length >= pullLimit) break;
      if (changes.length > 0 && chars + r.blob.length > pullPageBytes) break;
      changes.push({ id, seq: r.seq, deleted: r.deleted, blob: r.blob });
      chars += r.blob.length;
    }
    const hasMore = changes.length < rows.length;
    const last = changes.at(-1)?.seq ?? since;
    return Response.json({
      changes,
      nextSeq: hasMore ? last : Math.max(user.seq, last),
      hasMore,
      dekGen: user.dekGen,
      minValidSeq: user.minValidSeq,
    });
  }

  function pushResults(
    user: User,
    ids: readonly string[],
    applied: ReadonlyMap<string, number>,
  ): unknown[] {
    let budget = conflictBudget;
    return ids.map((id) => {
      const seq = applied.get(id);
      if (seq !== undefined) return { id, status: 'ok', seq };
      const current = user.records.get(id);
      if (current === undefined) return { id, status: 'conflict', current: null };
      if (current.blob.length > budget) return { id, status: 'conflict', refetch: true };
      budget -= current.blob.length;
      return {
        id,
        status: 'conflict',
        current: { seq: current.seq, deleted: current.deleted, blob: current.blob },
      };
    });
  }

  /**
   * B3's push order after the pipeline (426, Content-Type 400, body 413, session 401, JSON 400): schema and blob
   * header 400 → protocol limits 413 → replay or 422 → `stale_key` 409 → quota 507.
   */
  function push(user: User, request: ServerRequest): Response {
    const parsed = PushRequest.safeParse(request.body);
    if (!parsed.success) return errorResponse('bad_request');
    const body = parsed.data;
    if (!body.changes.every((c) => blobHeaderOk(c.blob, body.dekGen))) {
      return errorResponse('bad_request');
    }
    if (pushLimitError(body) !== null) return errorResponse('payload_too_large');
    const ids = body.changes.map((c) => c.id);
    const hash = JSON.stringify(body);
    const replay = user.batches.get(body.batchId);
    if (replay !== undefined) {
      if (replay.hash !== hash) return errorResponse('batch_id_reused');
      return Response.json({ results: pushResults(user, ids, replay.applied) });
    }
    if (body.dekGen !== user.dekGen) return errorResponse('stale_key');
    const adds = body.changes.reduce((sum, c) => {
      const old = user.records.get(c.id)?.blob.length ?? 0;
      return sum + c.blob.length - old;
    }, 0);
    if (user.bytesUsed > quotaBytes && adds > 0) return errorResponse('quota_exceeded');
    const n = body.changes.length;
    const applying = body.changes.filter((c) => {
      const existing = user.records.get(c.id);
      return c.baseSeq === 0 ? existing === undefined : existing?.seq === c.baseSeq;
    });
    const applied = new Map<string, number>();
    if (applying.length > 0) {
      const hi = user.seq + n;
      body.changes.forEach((change, i) => {
        if (!applying.includes(change)) return;
        const seq = hi - (n - 1 - i);
        const old = user.records.get(change.id);
        user.bytesUsed += change.blob.length - (old?.blob.length ?? 0);
        user.records.set(change.id, { seq, deleted: change.deleted, blob: change.blob });
        applied.set(change.id, seq);
      });
      user.seq = hi;
    }
    user.batches.set(body.batchId, { hash, applied });
    return Response.json({ results: pushResults(user, ids, applied) });
  }

  function handle(request: ServerRequest, sessionId: string | null): Response {
    const { method, path, body } = request;
    const route = `${method} ${path}`;
    if (path !== '/api/health') {
      if (request.headers.get(PROTOCOL_HEADER) !== '1') {
        return errorResponse('update_required', { minClientVersion });
      }
      const client = request.headers.get(CLIENT_VERSION_HEADER) ?? '';
      const cmp = compareSemver(client, minClientVersion);
      if (cmp === null || cmp < 0) return errorResponse('update_required', { minClientVersion });
      // Body rules (B3 review item 5): an unlabelled or non-JSON body is 400, then an oversize one is 413.
      if (METHODS_WITH_BODY.has(method) && request.bodyBytes > 0) {
        if (!isJsonContentType(request.headers.get('Content-Type'))) {
          return errorResponse('bad_request');
        }
        if (request.bodyBytes > maxBodyBytes) return errorResponse('payload_too_large');
      }
    }
    if (request.jsonInvalid && PUBLIC_ROUTES.has(route)) return errorResponse('bad_request');
    const session = sessionId === null ? undefined : sessions.get(sessionId);
    const user = session === undefined ? undefined : usersById.get(session.userId);
    if (session !== undefined) session.lastUsedAt = now();

    switch (route) {
      case 'GET /api/health':
        return Response.json({
          ok: true,
          version: '0.1.0',
          protocol: 1,
          minClientVersion,
          limits: {
            maxChanges: LIMITS.maxChanges,
            maxBodyBytes,
            maxBlobBytes: LIMITS.maxBlobBytes,
            pullLimit,
          },
        });
      case 'POST /api/auth/prelogin': {
        const name = normalizeUsername(str(body, 'username'));
        const found = users.get(name);
        return Response.json({ salt: found?.salt ?? fakeSalt(name), kdf: { ...V1_KDF } });
      }
      case 'POST /api/auth/register': {
        if (signupClosed) return errorResponse('signup_closed');
        const name = normalizeUsername(str(body, 'username'));
        if (users.has(name)) return errorResponse('username_taken');
        const created: User = {
          userId: uuid(),
          username: name,
          salt: str(body, 'salt'),
          authKey: str(body, 'authKey'),
          recoveryAuthKey: str(body, 'recoveryAuthKey'),
          wrappedDekPw: str(body, 'wrappedDekPw'),
          wrappedDekRec: str(body, 'wrappedDekRec'),
          dekGen: 1,
          seq: 0,
          minValidSeq: 0,
          bytesUsed: 0,
          createdAt: now(),
          records: new Map(),
          batches: new Map(),
        };
        users.set(name, created);
        usersById.set(created.userId, created);
        const s = newSession(created.userId, str(body, 'deviceName'));
        return withCookie(Response.json({ userId: created.userId, dekGen: 1 }), s.id);
      }
      case 'POST /api/auth/login': {
        const found = users.get(normalizeUsername(str(body, 'username')));
        if (found?.authKey !== str(body, 'authKey')) return errorResponse('unauthorized');
        const s = newSession(found.userId, str(body, 'deviceName'));
        return withCookie(
          Response.json({
            userId: found.userId,
            wrappedDekPw: found.wrappedDekPw,
            dekGen: found.dekGen,
          }),
          s.id,
        );
      }
      case 'POST /api/auth/recover/start': {
        const found = users.get(normalizeUsername(str(body, 'username')));
        if (found?.recoveryAuthKey !== str(body, 'recoveryAuthKey')) {
          return errorResponse('unauthorized');
        }
        const token = randomToken();
        tokens.set(token, found.userId);
        return Response.json({
          userId: found.userId,
          wrappedDekRec: found.wrappedDekRec,
          dekGen: found.dekGen,
          token,
        });
      }
      case 'POST /api/auth/recover/finish': {
        const token = str(body, 'token');
        const found = usersById.get(tokens.get(token) ?? '');
        tokens.delete(token);
        if (found === undefined) return errorResponse('unauthorized');
        found.salt = str(body, 'salt');
        found.authKey = str(body, 'authKey');
        found.wrappedDekPw = str(body, 'wrappedDekPw');
        found.recoveryAuthKey = str(body, 'recoveryAuthKey');
        found.wrappedDekRec = str(body, 'wrappedDekRec');
        revokeOthers(found.userId, null);
        const s = newSession(found.userId, str(body, 'deviceName'));
        return withCookie(Response.json({ userId: found.userId, dekGen: found.dekGen }), s.id);
      }
      default:
        break;
    }

    if (session === undefined || user === undefined) return errorResponse('unauthorized');
    if (request.jsonInvalid) return errorResponse('bad_request');

    switch (route) {
      case 'POST /api/auth/logout':
        sessions.delete(session.id);
        return withCookie(Response.json({ ok: true }), null);
      case 'GET /api/auth/session':
        return Response.json({
          userId: user.userId,
          username: user.username,
          dekGen: user.dekGen,
          sessionId: session.id,
        });
      case 'GET /api/account':
        return Response.json({
          username: user.username,
          createdAt: user.createdAt,
          bytesUsed: user.bytesUsed,
          quotaBytes,
          recordCount: user.records.size,
        });
      case 'GET /api/account/keys':
        return Response.json({
          salt: user.salt,
          kdf: { ...V1_KDF },
          wrappedDekPw: user.wrappedDekPw,
          dekGen: user.dekGen,
        });
      case 'POST /api/account/passphrase':
        if (str(body, 'oldAuthKey') !== user.authKey) return errorResponse('unauthorized');
        user.salt = str(body, 'salt');
        user.authKey = str(body, 'authKey');
        user.wrappedDekPw = str(body, 'wrappedDekPw');
        revokeOthers(user.userId, session.id);
        return Response.json({ ok: true });
      case 'POST /api/account/recovery-kit':
        if (str(body, 'authKey') !== user.authKey) return errorResponse('unauthorized');
        user.recoveryAuthKey = str(body, 'recoveryAuthKey');
        user.wrappedDekRec = str(body, 'wrappedDekRec');
        return Response.json({ ok: true });
      case 'POST /api/account/reset':
        if (str(body, 'confirm') !== resetConfirmation(user.username)) {
          return errorResponse('bad_request');
        }
        user.records.clear();
        user.batches.clear();
        // B3: the reset takes a sequence number of its own and makes it the floor (`minValidSeq <= seq`).
        user.seq += 1;
        user.minValidSeq = user.seq;
        user.dekGen += 1;
        user.bytesUsed = 0;
        user.salt = str(body, 'salt');
        user.authKey = str(body, 'authKey');
        user.wrappedDekPw = str(body, 'wrappedDekPw');
        user.recoveryAuthKey = str(body, 'recoveryAuthKey');
        user.wrappedDekRec = str(body, 'wrappedDekRec');
        revokeOthers(user.userId, session.id);
        return Response.json({ dekGen: user.dekGen });
      case 'DELETE /api/account':
        if (str(body, 'authKey') !== user.authKey) return errorResponse('unauthorized');
        users.delete(user.username);
        usersById.delete(user.userId);
        revokeOthers(user.userId, null);
        return withCookie(Response.json({ ok: true }), null);
      case 'GET /api/account/sessions':
        return Response.json({
          sessions: [...sessions.values()]
            .filter((s) => s.userId === user.userId)
            .map((s) => ({
              id: s.id,
              deviceName: s.deviceName,
              createdAt: s.createdAt,
              lastUsedAt: s.lastUsedAt,
              current: s.id === session.id,
            })),
        });
      case 'GET /api/sync/pull': {
        const since = Number(request.query.get('since') ?? 'x');
        if (!Number.isSafeInteger(since) || since < 0) return errorResponse('bad_request');
        return pullPage(user, since, request.query.get('mode') === 'full');
      }
      case 'POST /api/sync/push':
        return push(user, request);
      default:
        break;
    }
    if (method === 'DELETE' && path.startsWith('/api/account/sessions/')) {
      const id = decodeURIComponent(path.slice('/api/account/sessions/'.length));
      const target = sessions.get(id);
      if (target?.userId !== user.userId) return errorResponse('not_found');
      sessions.delete(id);
      return Response.json({ ok: true });
    }
    return errorResponse('not_found');
  }

  /** One device: its own session cookie and its own network switch. */
  function client() {
    let sessionId: string | null = null;
    let online = true;
    async function fetchFn(input: string, init: RequestInit): Promise<Response> {
      await Promise.resolve();
      if (!online) throw new TypeError('Failed to fetch');
      const url = new URL(input, 'https://castiron.test');
      const text = typeof init.body === 'string' ? init.body : '';
      let body: unknown;
      let jsonInvalid = false;
      if (text !== '') {
        try {
          body = JSON.parse(text) as unknown;
        } catch {
          jsonInvalid = true;
        }
      }
      const request: ServerRequest = {
        method: init.method ?? 'GET',
        path: url.pathname,
        query: url.searchParams,
        body,
        bodyBytes: new TextEncoder().encode(text).length,
        jsonInvalid,
        headers: new Headers(init.headers),
        keepalive: init.keepalive === true,
      };
      for (const intercept of interceptors) {
        const replaced = intercept(request);
        if (replaced === 'offline') throw new TypeError('Failed to fetch');
        if (replaced !== null) {
          log.push({
            method: request.method,
            path: request.path,
            keepalive: request.keepalive,
            status: replaced.status,
          });
          return replaced;
        }
      }
      const response = handle(request, sessionId);
      const cookie = response.headers.get('X-Test-Session');
      if (cookie !== null) sessionId = cookie === '' ? null : cookie;
      log.push({
        method: request.method,
        path: request.path,
        keepalive: request.keepalive,
        status: response.status,
      });
      return response;
    }
    return {
      fetch: fetchFn,
      setOnline(value: boolean) {
        online = value;
      },
      get sessionId() {
        return sessionId;
      },
      /** Drops the cookie (a revoked or expired session looks the same to the client). */
      dropSession() {
        sessionId = null;
      },
    };
  }

  return {
    client,
    /** Adds a fault: returns a remover. */
    intercept(fn: Interceptor): () => void {
      interceptors.push(fn);
      return () => {
        const index = interceptors.indexOf(fn);
        if (index >= 0) interceptors.splice(index, 1);
      };
    },
    log,
    user(username: string): User | undefined {
      return users.get(normalizeUsername(username));
    },
    records(username: string): ReadonlyMap<string, ServerRecord> {
      return users.get(normalizeUsername(username))?.records ?? new Map();
    },
    /**
     * Purges tombstones with `seq <= upTo` (§5.4 server side). As B3's daily job, `minValidSeq` rises to the highest
     * purged seq (never past `seq`): a cursor at that seq has seen the tombstone, so it stays valid.
     */
    purgeTombstones(username: string, upTo: number): void {
      const found = users.get(normalizeUsername(username));
      if (found === undefined) return;
      let purged = 0;
      for (const [id, r] of found.records) {
        if (r.deleted && r.seq <= upTo) {
          found.records.delete(id);
          found.bytesUsed -= r.blob.length;
          purged = Math.max(purged, r.seq);
        }
      }
      found.minValidSeq = Math.max(found.minValidSeq, purged);
    },
    /** Revokes every session of a user (a reset or passphrase change elsewhere). */
    revokeAll(username: string): void {
      const found = users.get(normalizeUsername(username));
      if (found !== undefined) revokeOthers(found.userId, null);
    },
    setSignupClosed(value: boolean): void {
      signupClosed = value;
    },
    setMinClientVersion(value: string): void {
      minClientVersion = value;
    },
  };
}

export type ReferenceServer = ReturnType<typeof createReferenceServer>;
export type ReferenceClient = ReturnType<ReferenceServer['client']>;
