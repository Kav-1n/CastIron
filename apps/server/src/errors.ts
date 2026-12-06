import { ERROR_STATUS, type ErrorCode } from '@castiron/core/sync';

/** The one message every credential or session failure uses, so responses never tell the cases apart. */
export const UNAUTHORIZED_MESSAGE =
  'Username or passphrase is incorrect, or the session has expired';

/**
 * One fixed message per error code (B3 review F14). Messages never contain request data, field values, Zod
 * diagnostics or configuration values; the client maps `code` to its own copy anyway (§8.1).
 */
export const ERROR_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  bad_request: 'The request is invalid',
  unauthorized: UNAUTHORIZED_MESSAGE,
  forbidden: 'This request is not allowed',
  signup_closed: 'Sign-ups are closed on this server',
  not_found: 'Not found',
  username_taken: 'That username is taken',
  stale_key: 'The account key generation has changed',
  gone: 'The sync cursor is no longer valid; resync from 0',
  payload_too_large: 'The request is too large',
  batch_id_reused: 'This batchId was used for a different request',
  update_required: 'This app version is no longer supported; please update',
  rate_limited: 'Too many requests',
  quota_exceeded: 'Sync storage is full',
  server_error: 'Something went wrong',
};

export interface ApiErrorOptions {
  /**
   * `bad_request` only: the protocol field the request got wrong, e.g. `changes.3.blob`. Callers pass only
   * paths made of known schema keys and indices (see `http.ts` `fieldPath`), never values.
   */
  field?: string;
  /** Extra top-level fields, e.g. `minClientVersion` (426) or `minValidSeq` and `reason` (410). */
  extra?: Record<string, unknown>;
  headers?: Record<string, string>;
}

/**
 * An expected API failure. Route code throws it; the app's error handler turns it into the §8.1 envelope
 * `{error: {code, message}, ...extra}` with the code's HTTP status and its fixed message.
 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly extra: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;

  constructor(code: ErrorCode, options: ApiErrorOptions = {}) {
    const field = code === 'bad_request' ? options.field : undefined;
    super(field === undefined ? ERROR_MESSAGES[code] : `${ERROR_MESSAGES[code]} (${field})`);
    this.name = 'ApiError';
    this.code = code;
    this.extra = options.extra ?? {};
    this.headers = options.headers ?? {};
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}

export const unauthorized = (): ApiError => new ApiError('unauthorized');

/** `429` with `Retry-After` in whole seconds (at least 1). */
export function rateLimited(retryAfterMs: number): ApiError {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return new ApiError('rate_limited', { headers: { 'Retry-After': String(seconds) } });
}

/** API responses are never cached, by the browser or anything in between (B3 review F9). */
export const NO_STORE = 'no-store';

/** Builds the JSON error response for an {@link ApiError}. */
export function errorResponse(error: ApiError): Response {
  const body = { error: { code: error.code, message: error.message }, ...error.extra };
  return new Response(JSON.stringify(body), {
    status: error.status,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'Cache-Control': NO_STORE,
      ...error.headers,
    },
  });
}
