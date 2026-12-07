import type { TestInfo } from '@playwright/test';

/**
 * A per-test client IP for the server's auth rate limit (10 requests per IP per minute, ARCHITECTURE §9.6), so
 * parallel sync tests don't share one budget. The E2E server trusts the loopback peer as a proxy
 * (`TRUSTED_PROXIES` in playwright.config.ts), so it attributes each request to the `X-Forwarded-For` address set
 * here. The addresses come from the RFC 5737 documentation ranges, which never route anywhere.
 *
 * Use it as the context's `extraHTTPHeaders`; a second device in the same test should take the next `slot`.
 */
const RANGES = ['192.0.2', '198.51.100', '203.0.113'] as const;
const PER_RANGE = 254;
const TOTAL = RANGES.length * PER_RANGE;

/** Tests run one at a time in a worker; worker indexes are unique for the whole run. */
let counter = 0;

export function clientIpHeaders(testInfo: TestInfo): (slot: number) => Record<string, string> {
  const base = testInfo.workerIndex * 64 + counter;
  counter += 4;
  return (slot: number) => {
    const index = (base + slot) % TOTAL;
    const range = RANGES[Math.floor(index / PER_RANGE)] ?? RANGES[0];
    return { 'X-Forwarded-For': `${range}.${String((index % PER_RANGE) + 1)}` };
  };
}
