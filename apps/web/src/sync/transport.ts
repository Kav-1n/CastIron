/**
 * The typed client for every `/api` endpoint (ARCHITECTURE §8). Same origin, JSON bodies, the session cookie sent
 * with `credentials: 'same-origin'`, and the protocol headers on everything except `GET /api/health` (§8.1).
 *
 * Every response is parsed with the protocol's Zod schema, error responses included. Nothing throws: a network
 * failure is `offline`, a server error is `http` with its code (and `Retry-After`, `minClientVersion`,
 * `minValidSeq` and `reason` when present), and a body that does not match its schema is `invalid`. Bodies,
 * usernames and keys are never logged.
 */
import {
  AccountKeysResponse,
  AccountResponse,
  CLIENT_VERSION_HEADER,
  ErrorResponse,
  GoneErrorResponse,
  HealthResponse,
  LoginResponse,
  OkResponse,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  PreloginResponse,
  PullResponse,
  PushResponse,
  RecoverFinishResponse,
  RecoverStartResponse,
  RegisterResponse,
  ResetResponse,
  SessionResponse,
  SessionsResponse,
  UpdateRequiredResponse,
  type DeleteAccountRequest,
  type ErrorCode,
  type LoginRequest,
  type PassphraseChangeRequest,
  type PreloginRequest,
  type PushRequest,
  type RecoverFinishRequest,
  type RecoverStartRequest,
  type RecoveryKitRequest,
  type RegisterRequest,
  type ResetRequest,
} from '@castiron/core/sync';
import { log } from '../lib/log.ts';
import { awaitClientVersion } from './shared.ts';

/** A transport failure. Never contains a request or response body. */
export type TransportError =
  /** The request did not complete: no network, DNS, a reset connection. An abort is `aborted`, not this. */
  | { readonly ok: false; readonly kind: 'offline' }
  /**
   * The request was aborted on purpose (the caller's `signal`, or `quiesce()` at sign-out). Nothing is wrong with the
   * network or the server, so callers neither retry, show offline, nor log it.
   */
  | { readonly ok: false; readonly kind: 'aborted' }
  /** The server answered with a schema-valid error. */
  | {
      readonly ok: false;
      readonly kind: 'http';
      readonly status: number;
      readonly code: ErrorCode;
      /** `Retry-After` in seconds (429), or null when absent or unreadable. */
      readonly retryAfterSec: number | null;
      /** With 426 `update_required`. */
      readonly minClientVersion: string | null;
      /** With 410 `gone`. */
      readonly minValidSeq: number | null;
      /**
       * With 410 `gone`: the server's reason token (`purged`, `cursorAhead`, or one a newer server added), or
       * `unknown` when it is missing or not a short token. Every reason is handled alike (§7.2); it is only logged.
       * Null on every other status.
       */
      readonly reason: string | null;
    }
  /** The response (success or error) did not match the protocol schema, or was not JSON. */
  | { readonly ok: false; readonly kind: 'invalid'; readonly status: number };

export type TransportResult<T> = { readonly ok: true; readonly value: T } | TransportError;

/**
 * Whether a failure is a 401, schema-valid or not. A 401 means the session is gone wherever it appears; callers never
 * rely on the server checking the session before the body size or shape (a 400, 403 or 413 can come first).
 */
export function isUnauthorized(error: TransportError): boolean {
  return error.kind !== 'offline' && error.kind !== 'aborted' && error.status === 401;
}

export interface RequestOptions {
  /** Lets the request outlive the page (`pagehide`); browsers cap keepalive bodies at 64 KiB. */
  readonly keepalive?: boolean;
  readonly signal?: AbortSignal;
}

export interface TransportDeps {
  readonly fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** Prefix for every path; '' (same origin) in the app. */
  readonly baseUrl?: string;
  /** Overrides the configured version (tests). */
  readonly clientVersion?: string;
}

/**
 * Error bodies with `reason` read separately: a reason this client does not know (a newer server) must still be
 * a `gone` (§7.2 treats it like the others) instead of making the whole error `invalid`. A 426 and a 410 are read
 * strictly otherwise: a 426 must carry `minClientVersion` and a 410 `minValidSeq`.
 */
const LenientErrorResponse = ErrorResponse.omit({ reason: true });
const LenientGoneResponse = GoneErrorResponse.omit({ reason: true });

/** A reason is logged, so only a short token is kept; anything else becomes `unknown`. */
const REASON_TOKEN = /^[a-z0-9_-]{1,32}$/iu;

export function readGoneReason(json: unknown): string {
  if (typeof json !== 'object' || json === null || !('reason' in json)) return 'unknown';
  const reason = json.reason;
  return typeof reason === 'string' && REASON_TOKEN.test(reason) ? reason : 'unknown';
}

/** The strict schema for an error status, when it has one. */
function strictErrorSchema(status: number): Schema<unknown> | null {
  if (status === 426) return UpdateRequiredResponse;
  if (status === 410) return LenientGoneResponse;
  return null;
}

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/**
 * `Retry-After` as seconds: a non-negative integer, or an HTTP date (seconds from `now`, at least 0). Null when
 * missing or unreadable.
 */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d{1,9}$/u.test(trimmed)) return Number(trimmed);
  // An HTTP date always names its day and month; this keeps `Date.parse` from reading `-5` as a year.
  if (!/^[A-Za-z]{3},/u.test(trimmed)) return null;
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/** Builds the transport. The app uses one instance; tests inject `fetch`. */
export function createTransport(deps: TransportDeps = {}) {
  const doFetch = deps.fetch ?? ((input: string, init: RequestInit) => fetch(input, init));
  const baseUrl = deps.baseUrl ?? '';
  /** One controller per request in flight, so `quiesce()` can cancel every one of them. */
  const inflight = new Set<AbortController>();
  /** While above 0, a new request (except `logout`) returns `aborted` without touching the network. */
  let quiesced = 0;

  const abortedResult: TransportError = { ok: false, kind: 'aborted' };

  async function request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    route: string,
    schema: Schema<T>,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<TransportResult<T>> {
    const controller = new AbortController();
    inflight.add(controller);
    try {
      return await send(controller, method, path, route, schema, body, options);
    } finally {
      inflight.delete(controller);
    }
  }

  async function send<T>(
    controller: AbortController,
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    route: string,
    schema: Schema<T>,
    body: unknown,
    options: RequestOptions,
  ): Promise<TransportResult<T>> {
    const exempt = route === 'logout';
    const signal =
      options.signal === undefined
        ? controller.signal
        : AbortSignal.any([controller.signal, options.signal]);
    // A function call, so the checks below are not narrowed away: the signal can abort at any await.
    const wasAborted = (): boolean => signal.aborted;
    if ((quiesced > 0 && !exempt) || wasAborted()) return abortedResult;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (route !== 'health') {
      const clientVersion = deps.clientVersion ?? (await awaitClientVersion());
      // The version can take a moment to resolve; an abort or a quiesce that came meanwhile still wins.
      if ((quiesced > 0 && !exempt) || wasAborted()) return abortedResult;
      if (clientVersion === null) {
        log('error', 'sync', 'transport.noVersion', { route });
        return { ok: false, kind: 'invalid', status: 0 };
      }
      headers[PROTOCOL_HEADER] = String(PROTOCOL_VERSION);
      headers[CLIENT_VERSION_HEADER] = clientVersion;
    }
    const init: RequestInit = {
      method,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    if (options.keepalive === true) init.keepalive = true;
    init.signal = signal;

    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, init);
    } catch {
      return wasAborted() ? abortedResult : { ok: false, kind: 'offline' };
    }
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      if (wasAborted()) return abortedResult;
      // A body that is not JSON (a proxy's HTML error page, a truncated response).
      if (response.status >= 500 || response.status === 0) return { ok: false, kind: 'offline' };
      log('warn', 'sync', 'transport.invalid', { route, status: response.status });
      return { ok: false, kind: 'invalid', status: response.status };
    }
    if (response.ok) {
      const parsed = schema.safeParse(json);
      if (parsed.success) return { ok: true, value: parsed.data };
      log('warn', 'sync', 'transport.invalid', { route, status: response.status });
      return { ok: false, kind: 'invalid', status: response.status };
    }
    const error = LenientErrorResponse.safeParse(json);
    const strict = strictErrorSchema(response.status);
    if (!error.success || (strict !== null && !strict.safeParse(json).success)) {
      log('warn', 'sync', 'transport.invalid', { route, status: response.status });
      return { ok: false, kind: 'invalid', status: response.status };
    }
    const data = error.data;
    return {
      ok: false,
      kind: 'http',
      status: response.status,
      code: data.error.code,
      retryAfterSec: parseRetryAfter(response.headers.get('Retry-After')),
      minClientVersion: data.minClientVersion ?? null,
      minValidSeq: data.minValidSeq ?? null,
      reason: response.status === 410 ? readGoneReason(json) : null,
    };
  }

  /**
   * Aborts every request in flight and makes new ones (except `logout`) return `aborted` until the returned release
   * runs. Releases are counted, so two holders can overlap; each release is idempotent. Sign-out and the sync engine's
   * stop use it so no request can reach the server after the session is revoked, and none is left to be cancelled
   * by the next document navigation (which browsers report as a console error).
   */
  function quiesce(): () => void {
    quiesced += 1;
    for (const controller of [...inflight]) controller.abort();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      quiesced -= 1;
    };
  }

  return {
    quiesce,
    health: () => request('GET', '/api/health', 'health', HealthResponse),
    prelogin: (body: PreloginRequest) =>
      request('POST', '/api/auth/prelogin', 'prelogin', PreloginResponse, body),
    register: (body: RegisterRequest) =>
      request('POST', '/api/auth/register', 'register', RegisterResponse, body),
    login: (body: LoginRequest) => request('POST', '/api/auth/login', 'login', LoginResponse, body),
    logout: () => request('POST', '/api/auth/logout', 'logout', OkResponse, {}),
    session: () => request('GET', '/api/auth/session', 'session', SessionResponse),
    recoverStart: (body: RecoverStartRequest) =>
      request('POST', '/api/auth/recover/start', 'recoverStart', RecoverStartResponse, body),
    recoverFinish: (body: RecoverFinishRequest) =>
      request('POST', '/api/auth/recover/finish', 'recoverFinish', RecoverFinishResponse, body),
    account: (options?: RequestOptions) =>
      request('GET', '/api/account', 'account', AccountResponse, undefined, options),
    accountKeys: () => request('GET', '/api/account/keys', 'accountKeys', AccountKeysResponse),
    changePassphrase: (body: PassphraseChangeRequest) =>
      request('POST', '/api/account/passphrase', 'passphrase', OkResponse, body),
    rotateRecoveryKit: (body: RecoveryKitRequest) =>
      request('POST', '/api/account/recovery-kit', 'recoveryKit', OkResponse, body),
    reset: (body: ResetRequest) =>
      request('POST', '/api/account/reset', 'reset', ResetResponse, body),
    deleteAccount: (body: DeleteAccountRequest) =>
      request('DELETE', '/api/account', 'deleteAccount', OkResponse, body),
    sessions: (options?: RequestOptions) =>
      request('GET', '/api/account/sessions', 'sessions', SessionsResponse, undefined, options),
    revokeSession: (id: string) =>
      request(
        'DELETE',
        `/api/account/sessions/${encodeURIComponent(id)}`,
        'revokeSession',
        OkResponse,
      ),
    pull: (since: number, full: boolean, options?: RequestOptions) =>
      request(
        'GET',
        `/api/sync/pull?since=${String(since)}${full ? '&mode=full' : ''}`,
        'pull',
        PullResponse,
        undefined,
        options,
      ),
    push: (body: PushRequest, options?: RequestOptions) =>
      request('POST', '/api/sync/push', 'push', PushResponse, body, options),
  };
}

export type Transport = ReturnType<typeof createTransport>;

/** The serialized size of a push body in bytes, for the keepalive and body limits. */
export function pushBodyBytes(body: PushRequest): number {
  return new TextEncoder().encode(JSON.stringify(body)).length;
}
