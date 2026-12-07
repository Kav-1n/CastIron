import { MIN_CLIENT_VERSION, compareSemver } from '@castiron/core/sync';
import { base64urlDecode } from './auth/crypto.ts';

/** Server configuration (ARCHITECTURE §9.8), validated once at startup. */
export interface Config {
  /** HMAC key for auth hashes, the fake salt and rate-limit keys (32 bytes). */
  pepper: Uint8Array<ArrayBuffer>;
  /** AES-GCM key of the server-side wrap layer over wrapped DEKs (32 bytes). */
  wrapKey: Uint8Array<ArrayBuffer>;
  /** The app's origin; non-GET requests must come from it (or carry `Sec-Fetch-Site: same-origin`). */
  origin: string;
  environment: 'production' | 'development';
  allowSignup: boolean;
  maxUsers: number;
  quotaBytes: number;
  syncRatePerMin: number;
  /** The effective minimum client version: the higher of the core constant and `MIN_CLIENT_VERSION`. */
  minClientVersion: string;
}

/**
 * Every problem found in the environment, so an operator can fix them in one go. Problems name variables and
 * what they must look like, never the values they were given (B3 review F14): a misplaced secret must not end
 * up in a log or an error response.
 */
export class ConfigError extends Error {
  readonly problems: readonly string[];
  constructor(problems: string[]) {
    super(`Invalid server configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

export type Env = Readonly<Record<string, unknown>>;

const SECRET_HINT =
  'run `npm run dev:secrets` for local development; in production set it with `wrangler secret put` or the env file';

function str(env: Env, name: string): string | undefined {
  const value = env[name];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function secret(env: Env, name: string, problems: string[]): Uint8Array<ArrayBuffer> {
  const value = str(env, name);
  if (value === undefined) {
    problems.push(`${name} is required (32 random bytes, base64url); ${SECRET_HINT}`);
    return new Uint8Array(0);
  }
  const bytes = base64urlDecode(value);
  if (bytes?.length !== 32) {
    problems.push(`${name} must be exactly 32 bytes encoded as unpadded base64url (43 characters)`);
    return new Uint8Array(0);
  }
  return bytes;
}

function bool(env: Env, name: string, fallback: boolean, problems: string[]): boolean {
  const value = str(env, name);
  if (value === undefined) return fallback;
  if (['true', '1', 'yes'].includes(value.toLowerCase())) return true;
  if (['false', '0', 'no'].includes(value.toLowerCase())) return false;
  problems.push(`${name} must be true or false`);
  return fallback;
}

function int(env: Env, name: string, fallback: number, min: number, problems: string[]): number {
  const value = str(env, name);
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min) {
    problems.push(`${name} must be an integer ≥ ${String(min)}`);
    return fallback;
  }
  return n;
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/**
 * Reads and validates the configuration from an environment record (`process.env` on Node, the Worker `env`
 * on Cloudflare). Throws a {@link ConfigError} listing every problem.
 */
export function loadConfig(env: Env): Config {
  const problems: string[] = [];
  const pepper = secret(env, 'PEPPER', problems);
  const wrapKey = secret(env, 'WRAP_KEY', problems);

  const environmentRaw = str(env, 'ENVIRONMENT') ?? 'production';
  let environment: Config['environment'] = 'production';
  if (environmentRaw === 'development' || environmentRaw === 'production') {
    environment = environmentRaw;
  } else {
    problems.push('ENVIRONMENT must be "production" or "development"');
  }

  let origin = '';
  const originRaw = str(env, 'ORIGIN');
  if (originRaw === undefined) {
    problems.push('ORIGIN is required, e.g. https://castiron.example.workers.dev');
  } else {
    let url: URL | null = null;
    try {
      url = new URL(originRaw);
    } catch {
      problems.push('ORIGIN is not a URL');
    }
    if (url !== null) {
      if (url.origin !== originRaw.replace(/\/$/, '')) {
        problems.push(
          'ORIGIN must be an origin only (scheme, host, port), e.g. https://example.com',
        );
      } else if (
        url.protocol !== 'https:' &&
        !(environment === 'development' && url.protocol === 'http:' && isLoopbackHost(url.hostname))
      ) {
        problems.push(
          'ORIGIN must be https (http://localhost is allowed only with ENVIRONMENT=development)',
        );
      } else {
        origin = url.origin;
      }
    }
  }

  let minClientVersion = MIN_CLIENT_VERSION;
  const minRaw = str(env, 'MIN_CLIENT_VERSION');
  if (minRaw !== undefined) {
    const cmp = compareSemver(minRaw, MIN_CLIENT_VERSION);
    if (cmp === null) {
      problems.push('MIN_CLIENT_VERSION must be a semantic version');
    } else if (cmp > 0) {
      // The variable can raise the minimum, never lower it (§9.8).
      minClientVersion = minRaw;
    }
  }

  const config: Config = {
    pepper,
    wrapKey,
    origin,
    environment,
    allowSignup: bool(env, 'ALLOW_SIGNUP', true, problems),
    maxUsers: int(env, 'MAX_USERS', 500, 0, problems),
    quotaBytes: int(env, 'QUOTA_BYTES', 52_428_800, 0, problems),
    syncRatePerMin: int(env, 'SYNC_RATE_PER_MIN', 120, 1, problems),
    minClientVersion,
  };
  // B3 review F7: a boolean that trusted any peer's X-Forwarded-For was replaced by an explicit list, parsed
  // by the Node entry (`client-ip.ts`). Refuse to start rather than silently ignore the old setting.
  if (str(env, 'TRUST_PROXY') !== undefined) {
    problems.push('TRUST_PROXY is no longer supported; it was replaced by TRUSTED_PROXIES');
  }
  if (problems.length > 0) throw new ConfigError(problems);
  return config;
}

/** Nightly backup settings for the Node self-host entry (ignored by the Cloudflare Worker). */
export interface BackupSettings {
  readonly dir: string | undefined;
  readonly keep: number;
}

/**
 * Reads and validates the Node backup settings (`BACKUP_DIR`, `BACKUP_KEEP`). Blank values mean the defaults
 * (`dir: undefined`, `keep: 7`). Throws a {@link ConfigError} whose problems name settings, never values.
 */
export function loadBackupSettings(env: Env): BackupSettings {
  const problems: string[] = [];
  const dir = str(env, 'BACKUP_DIR');
  const keep = int(env, 'BACKUP_KEEP', 7, 0, problems);
  if (problems.length > 0) throw new ConfigError(problems);
  return { dir, keep };
}
