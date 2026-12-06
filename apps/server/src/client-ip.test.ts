import { describe, expect, it } from 'vitest';
import { normalizeIp, parseTrustedProxies, resolveClientIp } from './client-ip.ts';
import { ConfigError } from './config.ts';

describe('normalizeIp', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    [' 192.0.2.1 ', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['::FFFF:C000:0201', '192.0.2.1'],
    ['[2001:DB8::1]', '2001:db8::1'],
    ['2001:0db8:0000:0000:0000:0000:0000:0001', '2001:db8::1'],
    ['fe80::1%eth0', 'fe80::1'],
    ['unknown', ''],
    ['192.0.2.1:443', ''],
    ['', ''],
  ])('%j becomes %j', (raw, expected) => {
    expect(normalizeIp(raw)).toBe(expected);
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
    for (const raw of ['10.0.0.0/8', '10.0.0.2,proxy.internal']) {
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
