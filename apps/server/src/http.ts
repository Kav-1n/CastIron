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
