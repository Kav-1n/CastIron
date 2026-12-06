import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  CLIENT_VERSION_HEADER,
  LIMITS,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  compareSemver,
} from '@castiron/core/sync';
import type { Config } from './config.ts';
import { ApiError, errorResponse } from './errors.ts';
import { isJsonContentType } from './http.ts';

/**
 * The `/api/*` pipeline of ARCHITECTURE §9.1, steps 1–3. The session loader and rate limits are attached to the
 * routes that need them, after these.
 */

/** §8.1: `X-Castiron-Protocol: 1` and a client version at or above the minimum, else `426`. */
export function protocolGate(config: Pick<Config, 'minClientVersion'>): MiddlewareHandler {
  return async (c, next) => {
    const protocol = c.req.header(PROTOCOL_HEADER);
    const client = c.req.header(CLIENT_VERSION_HEADER);
    const cmp = client === undefined ? null : compareSemver(client, config.minClientVersion);
    if (protocol !== String(PROTOCOL_VERSION) || cmp === null || cmp < 0) {
      throw new ApiError(
        'update_required',
        'This app version is no longer supported; please update',
        {
          extra: { minClientVersion: config.minClientVersion },
        },
      );
    }
    await next();
  };
}

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Bodies are at most 1 MiB (`413`) and JSON only: a request that declares any other content type is a
 * `bad_request` before it reaches a handler (form and text posts are the classic CSRF shapes). Handlers that
 * read a body also require the JSON content type (`readJson`), which covers requests that declare none.
 */
export function bodyRules(): MiddlewareHandler {
  const limit = bodyLimit({
    maxSize: LIMITS.maxBodyBytes,
    onError: () =>
      errorResponse(
        new ApiError('payload_too_large', `The body exceeds ${LIMITS.maxBodyBytes} bytes`),
      ),
  });
  return async (c, next) => {
    if (!METHODS_WITH_BODY.has(c.req.method)) {
      await next();
      return;
    }
    const type = c.req.header('Content-Type');
    if (type !== undefined && !isJsonContentType(type)) {
      throw new ApiError('bad_request', 'Expected Content-Type: application/json');
    }
    return limit(c, next);
  };
}

/**
 * CSRF defence on state-changing requests: `Origin` must equal `ORIGIN`, or the browser must vouch with
 * `Sec-Fetch-Site: same-origin`. Hono's `csrf()` is not used because it checks only form, multipart and
 * text/plain requests and lets JSON through (verified against hono 4.13; see docs/notes/B3.md).
 */
export function originCheck(config: Pick<Config, 'origin'>): MiddlewareHandler {
  return async (c, next) => {
    const method = c.req.method;
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const origin = c.req.header('Origin');
      const site = c.req.header('Sec-Fetch-Site');
      if (origin !== config.origin && site !== 'same-origin') {
        throw new ApiError('forbidden', 'Cross-origin request rejected');
      }
    }
    await next();
  };
}
