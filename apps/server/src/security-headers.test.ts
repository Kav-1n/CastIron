import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CSP, SECURITY_HEADERS, securityHeadersFor } from './security-headers.ts';

const headersFile = resolve(import.meta.dirname, '../../web/public/_headers');

/** Parses the `/*` block of a Cloudflare `_headers` file into a name -> value map. */
function parseCatchAll(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let inBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue;
    if (!raw.startsWith(' ') && !raw.startsWith('\t')) {
      inBlock = raw.trim() === '/*';
      continue;
    }
    if (!inBlock) continue;
    const idx = raw.indexOf(':');
    out[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
  }
  return out;
}

describe('security headers', () => {
  it('matches ADR-0005 §7 for the critical directives', () => {
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(CSP).toContain("style-src 'self'");
    expect(CSP).toContain(
      "connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org",
    );
    expect(CSP).toContain("frame-ancestors 'none'");
    expect(CSP.endsWith('upgrade-insecure-requests')).toBe(true);
    expect(Object.keys(SECURITY_HEADERS)).toHaveLength(7);
  });

  it('sends the full set, HSTS and upgrade-insecure-requests included, to every non-loopback https host', () => {
    expect(securityHeadersFor('https://castiron.example/')).toBe(SECURITY_HEADERS);
    expect(securityHeadersFor('https://localhost/')).toBe(SECURITY_HEADERS);
    expect(securityHeadersFor('http://castiron.example/')).toBe(SECURITY_HEADERS);
  });

  it('omits only HSTS and upgrade-insecure-requests on plain-http loopback', () => {
    for (const url of ['http://localhost:4310/', 'http://127.0.0.1:8787/x', 'http://[::1]:8787/']) {
      const h = securityHeadersFor(url);
      expect(h['Strict-Transport-Security'], url).toBeUndefined();
      expect(h['Content-Security-Policy'], url).toBe(
        CSP.replace('; upgrade-insecure-requests', ''),
      );
      expect(h['Content-Security-Policy'], url).not.toContain('upgrade-insecure-requests');
      expect(Object.keys(h)).toHaveLength(Object.keys(SECURITY_HEADERS).length - 1);
    }
  });

  it('apps/web/public/_headers carries exactly the same set for static assets', () => {
    const fromFile = parseCatchAll(readFileSync(headersFile, 'utf8'));
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(fromFile[name], name).toBe(value);
    }
    // No header other than the security set (and no cache header) in the catch-all block.
    expect(Object.keys(fromFile).sort()).toEqual(Object.keys(SECURITY_HEADERS).sort());
  });
});
