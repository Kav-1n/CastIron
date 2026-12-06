import { describe, expect, it } from 'vitest';
import { MIN_CLIENT_VERSION } from '@castiron/core/sync';
import { ConfigError, loadConfig, type Env } from './config.ts';

const KEY_A = 'ZTJlLXRlc3QtcGVwcGVyLW5vdC1hLXJlYWwta2V5ISE'; // 32 bytes
const KEY_B = 'ZTJlLXRlc3Qtd3JhcC1rZXktbm90LWEtcmVhbC1rZXk'; // 32 bytes

const base: Env = { PEPPER: KEY_A, WRAP_KEY: KEY_B, ORIGIN: 'https://castiron.example' };

function problems(env: Env): readonly string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  return [];
}

describe('loadConfig (ARCHITECTURE §9.8)', () => {
  it('applies the documented defaults', () => {
    const config = loadConfig(base);
    expect(config).toMatchObject({
      origin: 'https://castiron.example',
      environment: 'production',
      allowSignup: true,
      maxUsers: 500,
      quotaBytes: 52_428_800,
      syncRatePerMin: 120,
      minClientVersion: MIN_CLIENT_VERSION,
      trustProxy: false,
    });
    expect(config.pepper).toHaveLength(32);
    expect(config.wrapKey).toHaveLength(32);
  });

  it('reads every optional variable', () => {
    const config = loadConfig({
      ...base,
      ORIGIN: 'https://castiron.example/',
      ALLOW_SIGNUP: 'false',
      MAX_USERS: '3',
      QUOTA_BYTES: '1000',
      SYNC_RATE_PER_MIN: '5',
      MIN_CLIENT_VERSION: '2.0.0',
      TRUST_PROXY: 'yes',
      ENVIRONMENT: 'development',
    });
    expect(config).toMatchObject({
      origin: 'https://castiron.example',
      allowSignup: false,
      maxUsers: 3,
      quotaBytes: 1000,
      syncRatePerMin: 5,
      minClientVersion: '2.0.0',
      trustProxy: true,
      environment: 'development',
    });
  });

  it('lets MIN_CLIENT_VERSION raise the minimum but never lower it', () => {
    expect(loadConfig({ ...base, MIN_CLIENT_VERSION: '0.1.0' }).minClientVersion).toBe(
      MIN_CLIENT_VERSION,
    );
  });

  it('reports every problem at once, with a hint for missing secrets', () => {
    const found = problems({
      ALLOW_SIGNUP: 'maybe',
      MAX_USERS: '-1',
      SYNC_RATE_PER_MIN: '0',
      MIN_CLIENT_VERSION: 'x',
    });
    expect(found).toHaveLength(7);
    expect(found[0]).toContain('PEPPER is required');
    expect(found[0]).toContain('npm run dev:secrets');
    expect(found.join('\n')).toMatch(/WRAP_KEY is required/);
    expect(found.join('\n')).toMatch(/ORIGIN is required/);
    expect(found.join('\n')).toMatch(/MIN_CLIENT_VERSION must be a semantic version/);
    expect(found.join('\n')).toMatch(/ALLOW_SIGNUP must be true or false/);
    expect(found.join('\n')).toMatch(/MAX_USERS must be an integer/);
    expect(found.join('\n')).toMatch(/SYNC_RATE_PER_MIN must be an integer ≥ 1/);
    expect(() => loadConfig({})).toThrow(/Invalid server configuration:\n {2}- PEPPER/);
  });

  it.each([
    ['too short', 'c2hvcnQ'],
    ['padded base64', `${KEY_A}=`],
    ['standard base64 alphabet', `${KEY_A.slice(0, -1)}+`],
  ])('rejects a secret that is %s', (_name, value) => {
    expect(problems({ ...base, PEPPER: value })).toEqual([
      'PEPPER must be exactly 32 bytes encoded as unpadded base64url (43 characters)',
    ]);
  });

  it.each([
    ['not a URL', 'castiron.example'],
    ['a URL with a path', 'https://castiron.example/app'],
    ['plain http in production', 'http://castiron.example'],
    ['http://localhost in production', 'http://localhost:5173'],
  ])('rejects an ORIGIN that is %s', (_name, origin) => {
    expect(problems({ ...base, ORIGIN: origin })).toHaveLength(1);
  });

  it('allows http only for loopback in development', () => {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:8787', 'http://[::1]:4310']) {
      expect(loadConfig({ ...base, ORIGIN: origin, ENVIRONMENT: 'development' }).origin).toBe(
        origin,
      );
    }
    expect(
      problems({ ...base, ORIGIN: 'http://castiron.example', ENVIRONMENT: 'development' }),
    ).toHaveLength(1);
  });

  it('rejects an unknown ENVIRONMENT and ignores blank values', () => {
    expect(problems({ ...base, ENVIRONMENT: 'staging' })).toEqual([
      'ENVIRONMENT must be "production" or "development" (got "staging")',
    ]);
    expect(loadConfig({ ...base, MAX_USERS: '  ', QUOTA_BYTES: 7 }).maxUsers).toBe(500);
  });
});
