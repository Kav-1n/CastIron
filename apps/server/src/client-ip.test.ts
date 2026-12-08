import type { ExecutionContext } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import {
  CLIENT_VERSION_HEADER,
  MIN_CLIENT_VERSION,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
} from '@castiron/core/sync';
import { createApp } from './app.ts';
import {
  normalizeIp,
  normalizeSocketIp,
  parseTrustedProxies,
  resolveClientIp,
} from './client-ip.ts';
import { ConfigError } from './config.ts';
import type { D1Like } from './db/d1.ts';
import { migrate } from './db/migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from './db/migrations-fs.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { IP_LIMIT, rateLimitIpBucket } from './rate-limit.ts';
import { testConfig } from './test/harness.ts';
import workerEntry from './worker.ts';

describe('normalizeIp', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    [' 192.0.2.1 ', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['::FFFF:C000:0201', '192.0.2.1'],
    ['[2001:DB8::1]', '2001:db8::1'],
    ['2001:0db8:0000:0000:0000:0000:0000:0001', '2001:db8::1'],
    ['fe80::1%eth0', ''],
    ['192.0.2.1%bad', ''],
    ['[fe80::1%25eth0]', ''],
    ['unknown', ''],
    ['192.0.2.1:443', ''],
    ['', ''],
  ])('%j becomes %j', (raw, expected) => {
    expect(normalizeIp(raw)).toBe(expected);
  });
});

describe('normalizeSocketIp (B3 fix round 2 m7)', () => {
  it.each([
    ['fe80::1%eth0', 'fe80::1'],
    ['FE80::1%12', 'fe80::1'],
    ['192.0.2.1', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['192.0.2.1%bad', ''],
    ['::ffff:192.0.2.1%', ''],
    ['fe80::1%', ''],
    ['%eth0', ''],
  ])('%j becomes %j', (raw, expected) => {
    expect(normalizeSocketIp(raw)).toBe(expected);
  });
});

describe('parseTrustedProxies', () => {
  it('is empty when unset or blank', () => {
    expect(parseTrustedProxies(undefined).size).toBe(0);
    expect(parseTrustedProxies(' , ').size).toBe(0);
  });

  it('normalizes each exact address', () => {
    expect([...parseTrustedProxies('10.0.0.2, ::ffff:10.0.0.3,[2001:db8::7]')]).toEqual([
      '10.0.0.2',
      '10.0.0.3',
      '2001:db8::7',
    ]);
  });

  it('rejects CIDR ranges and garbage, naming the variable but never the value', () => {
    for (const raw of [
      '10.0.0.0/8',
      '10.0.0.2,proxy.internal',
      '10.0.0.2%bad',
      '10.0.0.3,fe80::1%eth0',
    ]) {
      let caught: unknown;
      try {
        parseTrustedProxies(raw);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ConfigError);
      const problems = (caught as ConfigError).problems.join(' ');
      expect(problems).toContain('TRUSTED_PROXIES');
      expect(problems).not.toContain('10.0.0');
      expect(problems).not.toContain('proxy.internal');
      expect(problems).not.toContain('bad');
      expect(problems).not.toContain('eth0');
    }
  });
});

describe('resolveClientIp', () => {
  const trusted = parseTrustedProxies('10.0.0.2,10.0.0.3');

  it('ignores X-Forwarded-For from an untrusted peer (a spoofed header)', () => {
    expect(resolveClientIp('203.0.113.9', '198.51.100.1', trusted)).toBe('203.0.113.9');
    expect(resolveClientIp('203.0.113.9', '198.51.100.1', new Set())).toBe('203.0.113.9');
  });

  it('uses the peer when a trusted proxy sends no X-Forwarded-For', () => {
    expect(resolveClientIp('10.0.0.2', undefined, trusted)).toBe('10.0.0.2');
  });

  it('walks a trusted chain right to left, skipping trusted proxies', () => {
    // The client forged the leftmost entry; the proxies appended the real client and each other.
    expect(resolveClientIp('10.0.0.2', '1.2.3.4, 198.51.100.7, 10.0.0.3', trusted)).toBe(
      '198.51.100.7',
    );
  });

  it('falls back to the peer at the first unparseable entry', () => {
    expect(resolveClientIp('10.0.0.2', '198.51.100.7, garbage', trusted)).toBe('10.0.0.2');
    expect(resolveClientIp('10.0.0.2', '', trusted)).toBe('10.0.0.2');
  });

  it('treats an entry with a suffix as invalid, stopping the walk like an untrusted hop (m7)', () => {
    // `10.0.0.3%x` is not the trusted proxy 10.0.0.3, so it is not skipped and the walk ends there.
    expect(resolveClientIp('10.0.0.2', '198.51.100.7, 10.0.0.3%x', trusted)).toBe('10.0.0.2');
    expect(resolveClientIp('10.0.0.2', '198.51.100.7%bad', trusted)).toBe('10.0.0.2');
    expect(resolveClientIp('10.0.0.2', 'fe80::1%eth0', trusted)).toBe('10.0.0.2');
  });

  it('drops a zone only from an IPv6 socket address', () => {
    expect(resolveClientIp('fe80::1%eth0', undefined, trusted)).toBe('fe80::1');
    expect(resolveClientIp('10.0.0.2%bad', '198.51.100.7', trusted)).toBe('');
  });

  it('falls back to the peer when every entry is a trusted proxy', () => {
    expect(resolveClientIp('10.0.0.2', '10.0.0.3, 10.0.0.2', trusted)).toBe('10.0.0.2');
  });

  it('normalizes IPv4-mapped peers and entries', () => {
    expect(resolveClientIp('::ffff:10.0.0.2', '::ffff:198.51.100.7', trusted)).toBe('198.51.100.7');
    expect(resolveClientIp('::ffff:203.0.113.9', undefined, trusted)).toBe('203.0.113.9');
  });

  it('returns an empty string when nothing is known', () => {
    expect(resolveClientIp(undefined, '198.51.100.7', trusted)).toBe('');
  });
});

describe('[SEC-14] rateLimitIpBucket IPv6 /64 and IPv4 keying (Q2V-1)', () => {
  it('shares one /64 bucket across addresses in the same IPv6 /64, including compressed and expanded forms', () => {
    const a = rateLimitIpBucket('2001:db8:abcd:12::1');
    const b = rateLimitIpBucket('2001:0DB8:ABCD:0012:dead:beef:cafe:9999');
    const c = rateLimitIpBucket('[2001:db8:abcd:12::ff]');
    expect(a).toBe('2001:db8:abcd:12::/64');
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('separates distinct IPv6 /64 networks', () => {
    expect(rateLimitIpBucket('2001:db8:abcd:12::1')).not.toBe(
      rateLimitIpBucket('2001:db8:abcd:13::1'),
    );
    expect(rateLimitIpBucket('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(rateLimitIpBucket('::1')).toBe('0:0:0:0::/64');
    expect(rateLimitIpBucket('::')).toBe('0:0:0:0::/64');
  });

  it('keys IPv4 per full address and treats IPv4-mapped IPv6 as plain IPv4', () => {
    expect(rateLimitIpBucket('192.0.2.1')).toBe('192.0.2.1');
    expect(rateLimitIpBucket(' ::ffff:192.0.2.1 ')).toBe('192.0.2.1');
    expect(rateLimitIpBucket('::FFFF:C000:0201')).toBe('192.0.2.1');
    expect(rateLimitIpBucket('0:0:0:0:0:ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(rateLimitIpBucket('::ffff:192.0.2.1')).not.toBe(rateLimitIpBucket('::ffff:192.0.2.2'));
  });

  it('strips IPv6 zone identifiers and falls back to the raw string on invalid inputs', () => {
    expect(rateLimitIpBucket('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
    expect(rateLimitIpBucket('[FE80::abcd:9%en0]')).toBe('fe80:0:0:0::/64');
    for (const invalid of [
      '',
      'unknown',
      '192.0.2.999',
      '192.0.2.1%eth0',
      'fe80::1%',
      'fe80::1%a%b',
      '2001:db8:::1',
    ]) {
      expect(rateLimitIpBucket(invalid)).toBe(invalid);
    }
  });

  it('enforces the shared /64 auth rate limit on both the Node entry and the Worker entry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));
    try {
      const VALID_KEY_A = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
      const VALID_KEY_B = 'ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8';
      const baseHeaders = {
        'Content-Type': 'application/json',
        Origin: 'https://castiron.test',
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
      };

      // 1. Node entry path (`resolveClientIp` behind a trusted proxy): rotating addresses inside one /64 hits 429 on #11.
      const nodeDb = createNodeSqliteDb(':memory:');
      try {
        await migrate(nodeDb, loadMigrations(MIGRATIONS_DIR));
        const proxySet = parseTrustedProxies('10.0.0.1');
        const nodeApp = createApp({
          db: nodeDb,
          config: testConfig(),
          version: '0.1.0',
          hostCheck: true,
          clientIp: (c) => resolveClientIp('10.0.0.1', c.req.header('X-Forwarded-For'), proxySet),
        });

        for (let i = 1; i <= IP_LIMIT; i += 1) {
          const res = await nodeApp.request('https://castiron.test/api/auth/prelogin', {
            method: 'POST',
            headers: {
              ...baseHeaders,
              Host: 'castiron.test',
              'X-Forwarded-For': `2001:db8:42:10::${i.toString(16)}`,
            },
            body: JSON.stringify({ username: 'alice' }),
          });
          expect(res.status).toBe(200);
        }

        const rotatedSame64 = await nodeApp.request('https://castiron.test/api/auth/prelogin', {
          method: 'POST',
          headers: {
            ...baseHeaders,
            Host: 'castiron.test',
            'X-Forwarded-For': '2001:db8:42:10:ffff:ffff:ffff:ffff',
          },
          body: JSON.stringify({ username: 'alice' }),
        });
        expect(rotatedSame64.status).toBe(429);

        const other64 = await nodeApp.request('https://castiron.test/api/auth/prelogin', {
          method: 'POST',
          headers: {
            ...baseHeaders,
            Host: 'castiron.test',
            'X-Forwarded-For': '2001:db8:42:11::1',
          },
          body: JSON.stringify({ username: 'alice' }),
        });
        expect(other64.status).toBe(200);
      } finally {
        nodeDb.close();
      }

      // 2. Worker entry path (`workerEntry.fetch` reading `CF-Connecting-IP` over D1 adapter): same /64 shares bucket.
      const workerBacking = createNodeSqliteDb(':memory:');
      try {
        await migrate(workerBacking, loadMigrations(MIGRATIONS_DIR));
        const d1Stub: D1Like = {
          prepare(sql: string) {
            let bound: unknown[] = [];
            const stmt = {
              bind(...values: unknown[]) {
                bound = values;
                return stmt;
              },
              async all() {
                const rows = await workerBacking.all(sql, bound);
                return { results: rows, meta: { changes: 0 } };
              },
              async first() {
                return workerBacking.first(sql, bound);
              },
              async run() {
                const r = await workerBacking.run(sql, bound);
                return { results: [], meta: { changes: r.changes } };
              },
            };
            return stmt;
          },
          async batch(stmts) {
            const out = [];
            for (const s of stmts) {
              out.push(await s.all());
            }
            return out;
          },
        };
        const env = {
          DB: d1Stub,
          ASSETS: { fetch: () => Promise.resolve(new Response('unused')) },
          PEPPER: VALID_KEY_A,
          WRAP_KEY: VALID_KEY_B,
          ORIGIN: 'https://castiron.test',
          ENVIRONMENT: 'production',
        };
        const ctx = {
          waitUntil: () => undefined,
          passThroughOnException: () => undefined,
          props: {},
        } as unknown as ExecutionContext;

        for (let i = 1; i <= IP_LIMIT; i += 1) {
          const res = await workerEntry.fetch(
            new Request('https://castiron.test/api/auth/prelogin', {
              method: 'POST',
              headers: {
                ...baseHeaders,
                'CF-Connecting-IP': `2001:db8:99:7::${i.toString(16)}`,
              },
              body: JSON.stringify({ username: 'alice' }),
            }),
            env,
            ctx,
          );
          expect(res.status).toBe(200);
        }

        const workerBlocked = await workerEntry.fetch(
          new Request('https://castiron.test/api/auth/prelogin', {
            method: 'POST',
            headers: {
              ...baseHeaders,
              'CF-Connecting-IP': '2001:0db8:0099:0007:1234:5678:9abc:def0',
            },
            body: JSON.stringify({ username: 'alice' }),
          }),
          env,
          ctx,
        );
        expect(workerBlocked.status).toBe(429);

        const workerOther64 = await workerEntry.fetch(
          new Request('https://castiron.test/api/auth/prelogin', {
            method: 'POST',
            headers: {
              ...baseHeaders,
              'CF-Connecting-IP': '2001:db8:99:8::1',
            },
            body: JSON.stringify({ username: 'alice' }),
          }),
          env,
          ctx,
        );
        expect(workerOther64.status).toBe(200);
      } finally {
        workerBacking.close();
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
