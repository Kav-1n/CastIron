import type { TestInfo } from '@playwright/test';

/**
 * A per-test client IP for the server's auth rate limit (10 requests per IP per minute, ARCHITECTURE §9.6), so
 * parallel sync tests don't share one budget. The E2E server trusts the loopback peer as a proxy
 * (`TRUSTED_PROXIES` in playwright.config.ts), so it attributes each request to the `X-Forwarded-For` address set
 * here. The addresses come from the RFC 5737 documentation ranges, which never route anywhere.
 *
 * The address is a hash of the project, worker, test, repeat, retry and slot, so it doesn't depend on test order
 * and a retry or a `--repeat-each` copy gets its own budget. Use it as the context's `extraHTTPHeaders`; a second
 * device in the same test should take the next `slot`.
 */
const RANGES = ['192.0.2', '198.51.100', '203.0.113'] as const;
const PER_RANGE = 254;
const TOTAL = RANGES.length * PER_RANGE;

/** FNV-1a, 32 bits, over the UTF-16 code units of `text`. */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** The documentation-range address for `index` in `0 … 761`. */
export function addressAt(index: number): string {
  const range = RANGES[Math.floor(index / PER_RANGE)] ?? RANGES[0];
  return `${range}.${String((index % PER_RANGE) + 1)}`;
}

export function clientIpHeaders(testInfo: TestInfo): (slot: number) => Record<string, string> {
  const { project, workerIndex, testId, repeatEachIndex, retry } = testInfo;
  return (slot: number) => {
    const key = `${project.name}:${String(workerIndex)}:${testId}:${String(repeatEachIndex)}:${String(retry)}:${String(slot)}`;
    return { 'X-Forwarded-For': addressAt(fnv1a32(key) % TOTAL) };
  };
}
