import type { Context } from 'hono';
import { ApiError } from './errors.ts';

/** The slice of a Zod schema this module uses (the server takes schemas from `@castiron/core/sync`). */
export interface Schema<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
      };
}

/** True for `application/json`, with or without parameters such as `charset`. */
export function isJsonContentType(value: string | undefined): boolean {
  return value?.split(';')[0]?.trim().toLowerCase() === 'application/json';
}

/** Reads the body as JSON (`bad_request` if it isn't JSON or lacks the JSON content type). */
export async function readJson(c: Context): Promise<unknown> {
  if (!isJsonContentType(c.req.header('Content-Type'))) {
    throw new ApiError('bad_request', 'Expected Content-Type: application/json');
  }
  const text = await c.req.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError('bad_request', 'The body is not valid JSON');
  }
}

/** Reads and validates a JSON body with a protocol schema. The first issue becomes the diagnostic message. */
export async function readBody<T>(c: Context, schema: Schema<T>): Promise<T> {
  const parsed = schema.safeParse(await readJson(c));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue && issue.path.length > 0 ? `${issue.path.map(String).join('.')}: ` : '';
    throw new ApiError('bad_request', `${path}${issue?.message ?? 'Invalid request'}`);
  }
  return parsed.data;
}
