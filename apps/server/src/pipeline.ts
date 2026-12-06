import type { Hono, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  CLIENT_VERSION_HEADER,
  LIMITS,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  compareSemver,
} from '@castiron/core/sync';
import type { Config } from './config.ts';
import type { AppEnv } from './context.ts';
import { ApiError, NO_STORE, errorResponse } from './errors.ts';
import { hasBody, isJsonContentType } from './http.ts';

/**
 * The `/api/*` pipeline of ARCHITECTURE §9.1, in the order `app.ts` installs it (B3 review item 7):
 * unknown endpoint `404` → `Cache-Control: no-store` → Host (Node only) → protocol `426` → body rules →
 * Origin → (per route) session → rate limits → handler.
 */

/** Sets a header on the final response, copying it first if its headers are immutable. */
function setFinalHeader(c: Parameters<MiddlewareHandler>[0], name: string, value: string): void {
  try {
    c.res.headers.set(name, value);
  } catch {
    c.res = new Response(c.res.body, c.res);
    c.res.headers.set(name, value);
  }
}

/** Every API response, errors and `404`s included, is `Cache-Control: no-store` (B3 review F9). */
export function noStore(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    setFinalHeader(c, 'Cache-Control', NO_STORE);
  };
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * `404 not_found` for any `/api` method and path no route serves, before every other gate (B3 review
 * item 7), so an unknown endpoint never reveals which headers or bodies the gates would want. The matcher is
 * built on first use from the app's registered routes: middleware (`ALL`) and wildcard paths are skipped,
 * `HEAD` is served by `GET` routes, and a `:param` segment matches one non-empty path segment.
 */
export function apiNotFound(app: Hono<AppEnv>): MiddlewareHandler {
  let matchers: { method: string; pattern: RegExp }[] | undefined;
  const build = (): { method: string; pattern: RegExp }[] =>
    app.routes
      .filter((route) => route.method !== 'ALL' && !route.path.includes('*'))
      .map((route) => ({
        method: route.method,
        pattern: new RegExp(
          `^${route.path
            .split('/')
            .map((segment) => (segment.startsWith(':') ? '[^/]+' : escapeRegExp(segment)))
            .join('/')}$`,
        ),
      }));
  return async (c, next) => {
    matchers ??= build();
    const method = c.req.method === 'HEAD' ? 'GET' : c.req.method;
    const path = c.req.path;
    if (!matchers.some((m) => m.method === method && m.pattern.test(path))) {
      throw new ApiError('not_found');
    }
    await next();
  };
}

const isLoopbackHostname = (hostname: string): boolean =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

/**
 * Node only (B3 review F12): API requests must name the configured origin's host in `Host`, so a DNS
 * rebinding page on another name can't drive the API of a server reachable on this machine or network. A
 * development server on a loopback origin also accepts `localhost`, `127.0.0.1` and `[::1]` on any port.
 * (Workers routes only reach the Worker for its configured hostnames, so the Worker entry doesn't install it.)
 */
export function hostCheck(config: Pick<Config, 'origin' | 'environment'>): MiddlewareHandler {
  const origin = new URL(config.origin);
  const devLoopback = config.environment === 'development' && isLoopbackHostname(origin.hostname);
  return async (c, next) => {
    const raw = c.req.header('Host') ?? new URL(c.req.url).host;
    let host: URL | null;
    try {
      // Parsed with ORIGIN's own scheme, so the default port is dropped (or kept) exactly as it is in
      // `origin.host`: `castiron.test:443` matches https://castiron.test, and `castiron.test:80` matches
      // https://castiron.test:80 (fix round 2 m5).
      host = new URL(`${origin.protocol}//${raw}`);
    } catch {
      host = null;
    }
    const ok =
      host !== null &&
      host.username === '' &&
      host.password === '' &&
      host.pathname === '/' &&
      host.search === '' &&
      host.hash === '' &&
      (host.host === origin.host || (devLoopback && isLoopbackHostname(host.hostname)));
    if (!ok) throw new ApiError('forbidden');
    await next();
  };
}

/** §8.1: `X-Castiron-Protocol: 1` and a client version at or above the minimum, else `426`. */
export function protocolGate(config: Pick<Config, 'minClientVersion'>): MiddlewareHandler {
  return async (c, next) => {
    const protocol = c.req.header(PROTOCOL_HEADER);
    const client = c.req.header(CLIENT_VERSION_HEADER);
    const cmp = client === undefined ? null : compareSemver(client, config.minClientVersion);
    if (protocol !== String(PROTOCOL_VERSION) || cmp === null || cmp < 0) {
      throw new ApiError('update_required', {
        extra: { minClientVersion: config.minClientVersion },
      });
    }
    await next();
  };
}

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Body rules, in the precedence of B3 review item 5: a body that isn't declared `application/json` is
 * `400` (form and text posts are the classic CSRF shapes, and a body with no `Content-Type` is treated the
 * same); then a body over 1 MiB is `413`, judged by `Content-Length` or while streaming. The handlers then
 * give invalid JSON `400`, a schema failure `400`, and a protocol limit (e.g. too many changes) `413`.
 * The media type is judged from the headers and from whether there is a body at all ({@link hasBody}),
 * before any of the stream is read, so an unlabelled oversize stream is `400`, never `413` (fix round 2 m6).
 */
export function bodyRules(): MiddlewareHandler {
  const limit = bodyLimit({
    maxSize: LIMITS.maxBodyBytes,
    onError: () => errorResponse(new ApiError('payload_too_large')),
  });
  return async (c, next) => {
    if (!METHODS_WITH_BODY.has(c.req.method)) {
      await next();
      return;
    }
    const type = c.req.header('Content-Type');
    if (type === undefined ? hasBody(c.req.raw) : !isJsonContentType(type)) {
      throw new ApiError('bad_request');
    }
    return limit(c, next);
  };
}

/**
 * CSRF defence on every state-changing request (B3 review item 1; `OPTIONS` included, there is no CORS): an
 * `Origin` header, when present, must equal `ORIGIN`; without one the browser must vouch with
 * `Sec-Fetch-Site: same-origin`. Hono's `csrf()` is not used because it checks only form, multipart and
 * text/plain requests and lets JSON through (verified against hono 4.13; see docs/notes/B3.md).
 */
export function originCheck(config: Pick<Config, 'origin'>): MiddlewareHandler {
  return async (c, next) => {
    const method = c.req.method;
    if (method !== 'GET' && method !== 'HEAD') {
      const origin = c.req.header('Origin');
      const ok =
        origin === undefined
          ? c.req.header('Sec-Fetch-Site') === 'same-origin'
          : origin === config.origin;
      if (!ok) throw new ApiError('forbidden');
    }
    await next();
  };
}
