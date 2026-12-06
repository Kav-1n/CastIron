import type { MiddlewareHandler } from 'hono';

/**
 * Security headers from ADR-0005 §7, verbatim. They go on every response from both entry points
 * (API and static files). `apps/web/public/_headers` carries the same set for Workers Static Assets;
 * `security-headers.test.ts` fails if the two drift apart.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ');

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CSP,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
};

/**
 * Plain-http loopback (`http://localhost`, `127.0.0.1`, `[::1]`) is how developers and the E2E suite run the
 * production build. `upgrade-insecure-requests` makes WebKit rewrite every sub-resource there to https (which
 * nothing serves) and HSTS is ignored over http anyway, so those two are omitted on loopback http only.
 * Every non-loopback or https response carries the full ADR-0005 §7 set.
 */
function isPlainHttpLoopback(url: string): boolean {
  const { protocol, hostname } = new URL(url);
  return (
    protocol === 'http:' &&
    (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]')
  );
}

/** The headers to send for a request to `url`. */
export function securityHeadersFor(url: string): Readonly<Record<string, string>> {
  if (!isPlainHttpLoopback(url)) return SECURITY_HEADERS;
  return {
    ...Object.fromEntries(
      Object.entries(SECURITY_HEADERS).filter(([name]) => name !== 'Strict-Transport-Security'),
    ),
    'Content-Security-Policy': CSP.replace('; upgrade-insecure-requests', ''),
  };
}

/** Sets the security headers on every response, including 404s and errors. */
export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    const headers = securityHeadersFor(c.req.url);
    for (const [name, value] of Object.entries(headers)) c.header(name, value);
    await next();
    // A handler may return a fresh Response; re-assert the headers on whatever is final. Responses from
    // fetch() or Response.redirect() have immutable headers, so those are copied first.
    try {
      for (const [name, value] of Object.entries(headers)) c.res.headers.set(name, value);
    } catch {
      c.res = new Response(c.res.body, c.res);
      for (const [name, value] of Object.entries(headers)) c.res.headers.set(name, value);
    }
  };
}
