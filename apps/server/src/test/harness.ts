// Test-only helpers: a deterministic config and clock, valid-looking key material and blobs, and a small HTTP
// client over `app.request()` that keeps one device's session cookie.
import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import {
  CLIENT_VERSION_HEADER,
  V1_KDF,
  MIN_CLIENT_VERSION,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  resetConfirmation,
  type Kdf,
} from '@castiron/core/sync';
import { expect } from 'vitest';
import { createApp } from '../app.ts';
import { cookieName } from '../auth/session.ts';
import type { Config } from '../config.ts';
import type { PausePoint } from '../context.ts';
import type { Db } from '../db/types.ts';
import type { LogEntry } from '../log.ts';

export const TEST_ORIGIN = 'https://castiron.test';
/** 2026-11-01T00:00:00Z: the fake clock's start. */
export const T0 = Date.UTC(2026, 10, 1);
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
export const rand = (bytes: number): string => b64(randomBytes(bytes));

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    pepper: new Uint8Array(32).fill(0x11),
    wrapKey: new Uint8Array(32).fill(0x22),
    origin: TEST_ORIGIN,
    environment: 'production',
    allowSignup: true,
    maxUsers: 500,
    quotaBytes: 52_428_800,
    syncRatePerMin: 120,
    minClientVersion: MIN_CLIENT_VERSION,
    ...overrides,
  };
}

/** A blob of exactly `totalBytes` decoded bytes with a valid header for `dekGen` (ADR-0005 §6). */
export function blobOfBytes(totalBytes: number, dekGen = 1): string {
  const bytes = randomBytes(totalBytes);
  bytes[0] = 0x01;
  bytes.writeUInt32BE(dekGen, 1);
  return b64(bytes);
}

/** A small valid blob (header, IV, tag and a few bytes of "ciphertext"). */
export const makeBlob = (dekGen = 1): string => blobOfBytes(1 + 4 + 12 + 16 + 24, dekGen);

export interface Credentials {
  username: string;
  salt: string;
  kdf: Kdf;
  authKey: string;
  recoveryAuthKey: string;
  wrappedDekPw: string;
  wrappedDekRec: string;
  deviceName: string;
}

/** Fresh client-side key material, as the real client would derive it (here just random bytes). */
export function newCredentials(username: string, deviceName = 'Test iPhone'): Credentials {
  return {
    username,
    salt: rand(16),
    kdf: V1_KDF,
    authKey: rand(32),
    recoveryAuthKey: rand(32),
    wrappedDekPw: rand(60),
    wrappedDekRec: rand(60),
    deviceName,
  };
}

/** A `POST /api/account/reset` body that installs `next` for `username`. */
export function resetBody(username: string, next: Credentials) {
  return {
    confirm: resetConfirmation(username),
    salt: next.salt,
    kdf: next.kdf,
    authKey: next.authKey,
    wrappedDekPw: next.wrappedDekPw,
    recoveryAuthKey: next.recoveryAuthKey,
    wrappedDekRec: next.wrappedDekRec,
  };
}

export const loginBody = (c: Credentials) => ({
  username: c.username,
  authKey: c.authKey,
  deviceName: c.deviceName,
});

export interface Result<T> {
  status: number;
  body: T;
  headers: Headers;
}

export interface CallOptions {
  headers?: Record<string, string | undefined>;
  /** A raw body string instead of JSON. */
  raw?: string;
}

export class Clock {
  now = T0;
  advance(ms: number): void {
    this.now += ms;
  }
}

/** One device: protocol headers, the configured Origin, a client IP and its own cookie jar. */
export class Client {
  cookie: string | undefined;
  private readonly harness: Harness;
  readonly ip: string;

  constructor(harness: Harness, ip: string) {
    this.harness = harness;
    this.ip = ip;
  }

  async call<T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown,
    options: CallOptions = {},
  ): Promise<Result<T>> {
    const headers: Record<string, string> = {
      [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
      [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
      Origin: this.harness.config.origin,
      'CF-Connecting-IP': this.ip,
    };
    const payload = options.raw ?? (body === undefined ? undefined : JSON.stringify(body));
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    const name = cookieName(this.harness.config);
    if (this.cookie !== undefined) headers['Cookie'] = `${name}=${this.cookie}`;
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      if (value === undefined) Reflect.deleteProperty(headers, name);
      else headers[name] = value;
    }
    const init: RequestInit = { method, headers };
    if (payload !== undefined) init.body = payload;
    const res = await this.harness.app.request(`${TEST_ORIGIN}${path}`, init);
    for (const line of res.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const eq = pair.indexOf('=');
      if (pair.slice(0, eq) !== name) continue;
      const value = pair.slice(eq + 1);
      this.cookie = value === '' || /max-age=0(;|$)/i.test(line) ? undefined : value;
    }
    const text = await res.text();
    return {
      status: res.status,
      body: (text === '' ? {} : JSON.parse(text)) as T,
      headers: res.headers,
    };
  }

  register(c: Credentials) {
    return this.call<{ userId: string; dekGen: number }>('POST', '/api/auth/register', c);
  }

  login(c: Credentials) {
    return this.call<{ userId: string; wrappedDekPw: string; dekGen: number }>(
      'POST',
      '/api/auth/login',
      loginBody(c),
    );
  }
}

export interface Harness {
  app: ReturnType<typeof createApp>;
  db: Db;
  config: Config;
  clock: Clock;
  logs: LogEntry[];
  /** A new device with its own cookie jar; each gets a distinct IP unless one is given. */
  client(ip?: string): Client;
  /**
   * Runs `fn` once, the next time a request reaches `point` (after its snapshot and crypto work, before its
   * guarded batch), and lets the request continue when `fn` settles. Used to commit a competing request
   * exactly inside another one's window.
   */
  onPause(point: PausePoint, fn: () => Promise<unknown>): void;
}

export interface HarnessOptions {
  /** Turn on the Node entry's Host check. */
  hostCheck?: boolean;
}

export function makeHarness(
  db: Db,
  overrides: Partial<Config> = {},
  options: HarnessOptions = {},
): Harness {
  const clock = new Clock();
  const logs: LogEntry[] = [];
  const config = testConfig(overrides);
  const pending = new Map<PausePoint, () => Promise<unknown>>();
  const app = createApp({
    db,
    config,
    version: '9.9.9',
    now: () => clock.now,
    log: (entry) => logs.push(entry),
    hostCheck: options.hostCheck ?? false,
    hooks: {
      pause: async (point) => {
        const fn = pending.get(point);
        if (fn === undefined) return;
        pending.delete(point);
        await fn();
      },
    },
  });
  let ips = 0;
  const harness: Harness = {
    app,
    db,
    config,
    clock,
    logs,
    client: (ip) => {
      ips += 1;
      return new Client(harness, ip ?? `198.51.100.${String(ips)}`);
    },
    onPause: (point, fn) => {
      pending.set(point, fn);
    },
  };
  return harness;
}

/** Registers `username` on a new device and returns the signed-in client and its credentials. */
export async function signedIn(
  h: Harness,
  username = 'alice',
): Promise<{ client: Client; creds: Credentials; userId: string }> {
  const client = h.client();
  const creds = newCredentials(username);
  const res = await client.register(creds);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { client, creds, userId: res.body.userId };
}

/** Logs must never contain usernames, IPs, keys, tokens or blobs (ARCHITECTURE §13). */
export function expectNoSecretsInLogs(logs: LogEntry[], secrets: string[]): void {
  const text = JSON.stringify(logs);
  for (const secret of secrets) expect(text).not.toContain(secret);
}

export const uuid = (): string => crypto.randomUUID();
