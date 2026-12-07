import { describe, expect, it } from 'vitest';
import { MIN_CLIENT_VERSION } from '@castiron/core/sync';
import { parseTrustedProxies } from './client-ip.ts';
import { ConfigError, loadBackupSettings, loadConfig, type Env } from './config.ts';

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
    });
    expect(config).not.toHaveProperty('trustProxy');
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
      ENVIRONMENT: 'development',
    });
    expect(config).toMatchObject({
      origin: 'https://castiron.example',
      allowSignup: false,
      maxUsers: 3,
      quotaBytes: 1000,
      syncRatePerMin: 5,
      minClientVersion: '2.0.0',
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
      'ENVIRONMENT must be "production" or "development"',
    ]);
    expect(loadConfig({ ...base, MAX_USERS: '  ', QUOTA_BYTES: 7 }).maxUsers).toBe(500);
  });

  it('refuses the retired TRUST_PROXY flag and names its replacement (B3 review F7)', () => {
    expect(problems({ ...base, TRUST_PROXY: 'yes' })).toEqual([
      'TRUST_PROXY is no longer supported; it was replaced by TRUSTED_PROXIES',
    ]);
    expect(problems({ ...base, TRUST_PROXY: 'false' })).toHaveLength(1);
  });

  it('never echoes a configured value in its problems or message (B3 review F14)', () => {
    const leaked = 'sk_live_TOPSECRETvalue123';
    for (const env of [
      { ...base, ORIGIN: leaked },
      { ...base, ORIGIN: `https://${leaked}.example/path` },
      { ...base, PEPPER: leaked },
      { ...base, ENVIRONMENT: leaked },
      { ...base, MAX_USERS: leaked },
      { ...base, ALLOW_SIGNUP: leaked },
      { ...base, MIN_CLIENT_VERSION: leaked },
      { ...base, TRUST_PROXY: leaked },
    ]) {
      let message = '';
      try {
        loadConfig(env);
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        message = (error as ConfigError).message;
      }
      expect(message).toMatch(/^Invalid server configuration/);
      expect(message).not.toContain(leaked);
      expect(message).not.toContain('TOPSECRET');
    }
  });

  it.each([
    '192.0.2.1%TOPSECRET',
    'fe80::1%TOPSECRET',
    '10.0.0.1,192.0.2.1%TOPSECRET',
    ' 10.0.0.1 x',
  ])(
    'an invalid TRUSTED_PROXIES entry %j is a startup ConfigError naming only the variable (B3 fix round 2 m7)',
    (raw) => {
      let caught: unknown;
      try {
        parseTrustedProxies(raw);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ConfigError);
      const error = caught as ConfigError;
      expect(error.problems).toEqual([
        'TRUSTED_PROXIES must be a comma-separated list of IP addresses',
      ]);
      expect(error.message).toMatch(/^Invalid server configuration/);
      expect(error.message).not.toContain('TOPSECRET');
      expect(error.message).not.toContain('192.0.2.1');
    },
  );

  it('ignores backup settings so the Worker never validates BACKUP_KEEP', () => {
    const config = loadConfig({ ...base, BACKUP_KEEP: 'seven' });
    expect(config.origin).toBe('https://castiron.example');
  });
});

describe('loadBackupSettings', () => {
  it('returns the defaults when unset or blank', () => {
    expect(loadBackupSettings({})).toEqual({ dir: undefined, keep: 7 });
    expect(loadBackupSettings({ BACKUP_DIR: '   ', BACKUP_KEEP: '  ' })).toEqual({
      dir: undefined,
      keep: 7,
    });
  });

  it('trims values and accepts 0 to turn backups off', () => {
    expect(
      loadBackupSettings({ BACKUP_DIR: '  /var/backups/castiron  ', BACKUP_KEEP: ' 0 ' }),
    ).toEqual({ dir: '/var/backups/castiron', keep: 0 });
    expect(loadBackupSettings({ BACKUP_DIR: ' ./copies ', BACKUP_KEEP: ' 14 ' })).toEqual({
      dir: './copies',
      keep: 14,
    });
  });

  it.each(['-1', '1.5', 'seven', '1e3'])(
    'rejects invalid BACKUP_KEEP %j with a ConfigError naming only the variable',
    (raw) => {
      let caught: unknown;
      try {
        loadBackupSettings({ BACKUP_KEEP: raw });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ConfigError);
      const error = caught as ConfigError;
      expect(error.problems).toEqual(['BACKUP_KEEP must be an integer ≥ 0']);
      expect(error.message).toContain('BACKUP_KEEP');
      expect(error.message).not.toContain(raw);
    },
  );
});
