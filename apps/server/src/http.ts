import type { Context } from 'hono';
import { ApiError } from './errors.ts';

/** The slice of a Zod schema this module uses (the server takes schemas from `@castiron/core/sync`). */
export interface Schema<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: readonly { path: readonly PropertyKey[] }[] };
      };
}

/** True for `application/json`, with or without parameters such as `charset`. */
export function isJsonContentType(value: string | undefined): boolean {
  return value?.split(';')[0]?.trim().toLowerCase() === 'application/json';
}

/**
 * Whether a request carries a body (B3 fix round 2 m6). Framing headers decide when present: any
 * `Transfer-Encoding` is a body, and a `Content-Length` is a body unless it is `0`. With neither (an
 * HTTP/2 stream, or a `Request` built in process) a non-null `body` stream is a body, so a body can never
 * dodge the media-type rule by leaving the framing headers out.
 */
export function hasBody(request: Request): boolean {
  if (request.headers.has('Transfer-Encoding')) return true;
  const length = request.headers.get('Content-Length');
  if (length !== null) return length.trim() !== '0';
  return request.body !== null;
}

/**
 * Node entry only: `@hono/node-server` gives every non-GET/HEAD request a `body` stream, even one with no
 * body. Over HTTP/1.1 a request with neither `Content-Length` nor `Transfer-Encoding` has a zero-length body
 * (RFC 9112 §6.3), so such a request is rebuilt without its empty stream before {@link hasBody} sees it
 * (a bodyless `DELETE` from a browser carries no `Content-Length`).
 */
export function withHttp1Framing(request: Request): Request {
  if (
    request.body === null ||
    request.headers.has('Transfer-Encoding') ||
    request.headers.has('Content-Length')
  ) {
    return request;
  }
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    signal: request.signal,
  });
}

/**
 * Every field name of the §8.2 request schemas and the pull query. A `bad_request` may name a field path
 * only if each segment is one of these or an array index, so an unknown key a client sent (which could be
 * anything, including a secret) never comes back in a response (B3 review F14).
 */
const KNOWN_FIELDS: ReadonlySet<string> = new Set([
  'username',
  'salt',
  'kdf',
  'alg',
  'v',
  'm',
  't',
  'p',
  'authKey',
  'oldAuthKey',
  'recoveryAuthKey',
  'wrappedDekPw',
  'wrappedDekRec',
  'deviceName',
  'token',
  'confirm',
  'batchId',
  'dekGen',
  'changes',
  'id',
  'baseSeq',
  'deleted',
  'blob',
  'since',
  'mode',
]);

/** The first issue's path if every segment is allowlisted (see {@link KNOWN_FIELDS}), else `undefined`. */
export function fieldPath(issues: readonly { path: readonly PropertyKey[] }[]): string | undefined {
  const path = issues[0]?.path;
  if (path === undefined || path.length === 0) return undefined;
  const allowed = path.every(
    (segment) =>
      (typeof segment === 'number' && Number.isSafeInteger(segment)) ||
      (typeof segment === 'string' && KNOWN_FIELDS.has(segment)),
  );
  return allowed ? path.map(String).join('.') : undefined;
}

/** Validates `value` with a protocol schema; a failure is a `bad_request` naming at most an allowlisted path. */
export function parseWith<T>(schema: Schema<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const field = fieldPath(parsed.error.issues);
    throw new ApiError('bad_request', field === undefined ? {} : { field });
  }
  return parsed.data;
}

/** Reads the body as JSON (`bad_request` if it isn't JSON or lacks the JSON content type). */
export async function readJson(c: Context): Promise<unknown> {
  if (!isJsonContentType(c.req.header('Content-Type'))) throw new ApiError('bad_request');
  const text = await c.req.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError('bad_request');
  }
}

/** Reads and validates a JSON body with a protocol schema. */
export async function readBody<T>(c: Context, schema: Schema<T>): Promise<T> {
  return parseWith(schema, await readJson(c));
}
