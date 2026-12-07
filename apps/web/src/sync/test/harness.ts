/**
 * Multi-device support for the sync unit tests: each device is its own fake-indexeddb database, its own session with
 * the in-memory reference server, the real transport, the real crypto API in-process and (on demand) the real
 * engine. Test-only: nothing in the app imports this directory.
 *
 * `signUpDirect` and `signInDirect` skip Argon2 (the account tests cover the real key flow): they register dummy key
 * material with the server and store one shared AES-GCM key per account and key generation as the device's DEK.
 */
import { V1_KDF } from '@castiron/core/sync';
import blocklistRaw from '../../../../../tools/data/fixtures/blocklist.json?raw';
import wordsRaw from '../../../../../tools/data/fixtures/words.json?raw';
import { storeDek, toBase64url } from '../../db/keys.ts';
import { ensureMeta } from '../../db/open.ts';
import { createDb, type CastironDb, type SyncIdentity } from '../../db/schema.ts';
// Tests run the real worker module in-process (Node has no module Worker); production code spawns it only through
// crypto-client.ts. This file is the one place sync tests reach it, and re-exports what they need.
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- test-only in-process worker, see above
import { createCryptoApi, encryptRecord } from '../../workers/crypto.worker.ts';
import type { CryptoClient } from '../crypto-client.ts';
import { createEngine, type Engine, type EngineDeps } from '../engine.ts';
import { setFlag, setIdentity, STATE } from '../state.ts';
import { createTransport, type Transport } from '../transport.ts';
import type { ReferenceClient, ReferenceServer } from './referenceServer.ts';

export const TEST_CLIENT_VERSION = '1.0.0';

/** The real worker API, run in-process (see the import above). */
export { createCryptoApi, encryptRecord };

const encoder = new TextEncoder();
const WORDS_BYTES = encoder.encode(wordsRaw);
const BLOCKLIST_BYTES = encoder.encode(blocklistRaw);
const WORD_COUNT = (JSON.parse(wordsRaw) as { words: unknown[] }).words.length;
const BLOCKLIST_COUNT = (JSON.parse(blocklistRaw) as { entries: unknown[] }).entries.length;

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Serves `/data/manifest.json`, the word list and the blocklist from the committed fixtures. */
export function dataFetch(): (url: string) => Promise<Response> {
  return async (url: string) => {
    if (url === '/data/manifest.json') {
      const entry = (path: string, hash: string, count: number) => ({
        url: path,
        sha256: hash,
        count,
      });
      return Response.json({
        format: 1,
        source: 'fixtures',
        foods: entry('/data/foods.json', '0'.repeat(64), 0),
        exercises: entry('/data/exercises.json', '0'.repeat(64), 0),
        words: entry('/data/words.test.json', await sha256(WORDS_BYTES), WORD_COUNT),
        blocklist: entry(
          '/data/blocklist.test.json',
          await sha256(BLOCKLIST_BYTES),
          BLOCKLIST_COUNT,
        ),
        upc: { release: '2026-10-29', shardCount: 1000, baseUrl: '/data/upc/2026-10-29/' },
      });
    }
    if (url === '/data/words.test.json') return new Response(WORDS_BYTES.slice());
    if (url === '/data/blocklist.test.json') return new Response(BLOCKLIST_BYTES.slice());
    return new Response('missing', { status: 404 });
  };
}

export interface Device {
  readonly name: string;
  readonly db: CastironDb;
  readonly client: ReferenceClient;
  readonly transport: Transport;
  readonly crypto: CryptoClient;
  engine: Engine | null;
}

let deviceCounter = 0;
const opened: CastironDb[] = [];

type FetchFn = ReferenceClient['fetch'];

export interface DeviceOptions {
  /** Wraps the device's fetch, e.g. to lose a response after the server applied the request. */
  readonly wrapFetch?: (inner: FetchFn) => FetchFn;
}

/** A new device with its own database (`meta` initialised) and its own server session. */
export async function makeDevice(
  server: ReferenceServer,
  name = 'device',
  options: DeviceOptions = {},
): Promise<Device> {
  deviceCounter += 1;
  const db = createDb(`castiron-test-${name}-${String(deviceCounter)}`);
  await db.open();
  await ensureMeta(db);
  opened.push(db);
  const client = server.client();
  const fetchFn = options.wrapFetch?.(client.fetch) ?? client.fetch;
  const transport = createTransport({ fetch: fetchFn, clientVersion: TEST_CLIENT_VERSION });
  const api: CryptoClient = createCryptoApi({ getDb: () => db, fetch: dataFetch() });
  return { name, db, client, transport, crypto: api, engine: null };
}

/** Stops every engine and deletes every device database created since the last call. */
export async function disposeDevices(devices: readonly Device[]): Promise<void> {
  for (const device of devices) await device.engine?.stop();
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
}

export interface TestAccount {
  readonly username: string;
  readonly authKey: string;
  readonly userId: string;
  dekGen: number;
}

const keys = new Map<string, CryptoKey>();

/** The shared DEK of an account's key generation (non-extractable, as the worker stores it). */
export async function accountKey(userId: string, dekGen: number): Promise<CryptoKey> {
  const id = `${userId}:${String(dekGen)}`;
  let key = keys.get(id);
  if (key === undefined) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    keys.set(id, key);
  }
  return key;
}

function random43(): string {
  return toBase64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function store(device: Device, account: TestAccount, firstSyncPending: boolean) {
  await storeDek(device.db, {
    userId: account.userId,
    dekGen: account.dekGen,
    key: await accountKey(account.userId, account.dekGen),
  });
  const identity: SyncIdentity = {
    userId: account.userId,
    username: account.username,
    dekGen: account.dekGen,
    deviceName: device.name,
    signedIn: true,
  };
  await setIdentity(device.db, identity);
  await setFlag(device.db, STATE.firstSyncPending, firstSyncPending);
  return identity;
}

/** Registers `username` from `device` and signs it in (no Argon2). */
export async function signUpDirect(device: Device, username: string): Promise<TestAccount> {
  const authKey = random43();
  const res = await device.transport.register({
    username,
    salt: 'A'.repeat(22),
    kdf: { ...V1_KDF },
    authKey,
    wrappedDekPw: 'A'.repeat(80),
    recoveryAuthKey: random43(),
    wrappedDekRec: 'A'.repeat(80),
    deviceName: device.name,
  });
  if (!res.ok) throw new Error(`register failed: ${JSON.stringify(res)}`);
  const account: TestAccount = { username, authKey, userId: res.value.userId, dekGen: 1 };
  await store(device, account, false);
  return account;
}

/** Signs `device` in to an existing account; `merge` sets the Merge flow's `firstSyncPending`. */
export async function signInDirect(
  device: Device,
  account: TestAccount,
  options: { readonly merge?: boolean } = {},
): Promise<SyncIdentity> {
  const res = await device.transport.login({
    username: account.username,
    authKey: account.authKey,
    deviceName: device.name,
  });
  if (!res.ok) throw new Error(`login failed: ${JSON.stringify(res)}`);
  account.dekGen = res.value.dekGen;
  return store(device, account, options.merge ?? true);
}

/** The device's engine: Web Locks off (always the leader), no cross-tab messages. */
export function engineFor(device: Device, overrides: EngineDeps = {}): Engine {
  device.engine ??= createEngine({
    db: () => device.db,
    transport: device.transport,
    crypto: () => device.crypto,
    locks: null,
    subscribeSync: () => () => undefined,
    postSync: () => undefined,
    random: () => 0.5,
    ...overrides,
  });
  return device.engine;
}

/** Starts the device's engine if needed and waits for a full run (and any rerun it queued). */
export async function sync(device: Device): Promise<void> {
  const engine = engineFor(device);
  engine.start();
  await engine.requestSync();
}
