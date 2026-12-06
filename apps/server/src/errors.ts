import { ERROR_STATUS, type ErrorCode } from '@castiron/core/sync';

/**
 * An expected API failure. Route code throws it; the app's error handler turns it into the §8.1 envelope
 * `{error: {code, message}, ...extra}` with the code's HTTP status.
 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  /** Extra top-level fields, e.g. `minClientVersion` (426) or `minValidSeq` (410). */
  readonly extra: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;

  constructor(
    code: ErrorCode,
    message: string,
    options: { extra?: Record<string, unknown>; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.extra = options.extra ?? {};
    this.headers = options.headers ?? {};
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}

/** The one message every credential or session failure uses, so responses never tell the cases apart. */
export const UNAUTHORIZED_MESSAGE =
  'Username or passphrase is incorrect, or the session has expired';

export const unauthorized = (): ApiError => new ApiError('unauthorized', UNAUTHORIZED_MESSAGE);

/** `429` with `Retry-After` in whole seconds (at least 1). */
export function rateLimited(retryAfterMs: number): ApiError {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return new ApiError('rate_limited', 'Too many requests', {
    headers: { 'Retry-After': String(seconds) },
  });
}

/** Builds the JSON error response for an {@link ApiError}. */
export function errorResponse(error: ApiError): Response {
  const body = { error: { code: error.code, message: error.message }, ...error.extra };
  return new Response(JSON.stringify(body), {
    status: error.status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8', ...error.headers },
  });
}
