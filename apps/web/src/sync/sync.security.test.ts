import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushDiagnostics, readDiagnostics, registerDiagnosticsSink } from '../db/diagnostics.ts';
import { fromBase64url, toBase64url } from '../db/keys.ts';
import { resetDatabase, testId, water } from '../db/test/helpers.ts';
import { put } from '../db/write.ts';
import { createAccount, setAccountDepsForTests } from './account.ts';
import type * as EngineModule from './engine.ts';
import { setLifecycleForTests } from './lifecycle.ts';
import {
  accountKey,
  disposeDevices,
  encryptRecord,
  makeDevice,
  signInDirect,
  signUpDirect,
  sync,
  type Device,
} from './test/harness.ts';
import { createReferenceServer, type ReferenceServer } from './test/referenceServer.ts';

vi.setConfig({ testTimeout: 120_000 });

let server: ReferenceServer;
let devices: Device[] = [];

function fakeEngine() {
  return {
    startEngine: vi.fn(),
    stopEngine: vi.fn(() => Promise.resolve()),
    requestSync: vi.fn(() => Promise.resolve()),
    retryForeign: vi.fn(() => Promise.resolve()),
    isEngineRunning: vi.fn(() => true),
  };
}

beforeEach(async () => {
  await resetDatabase();
  localStorage.clear();
  server = createReferenceServer();
  const eng = fakeEngine();
  await setLifecycleForTests({
    loadEngine: () => Promise.resolve(eng as unknown as typeof EngineModule),
  });
});

afterEach(async () => {
  setAccountDepsForTests(null);
  await setLifecycleForTests(null);
  await disposeDevices(devices);
  devices = [];
  localStorage.clear();
});

describe('sync AAD quarantine and post-signup storage hygiene', () => {
  it('[SEC-8] quarantines pulled blobs with swapped userId, swapped recordId, swapped dekGen, or swapped table into foreign without mutating synced stores', async () => {
    const sender = await makeDevice(server, 'Sender');
    const victim = await makeDevice(server, 'Victim');
    const otherUserDev = await makeDevice(server, 'OtherUser');
    devices.push(sender, victim, otherUserDev);

    const acct = await signUpDirect(sender, 'aliceaad');
    await signInDirect(victim, acct, { merge: true });
    const bobAcct = await signUpDirect(otherUserDev, 'bobaad');

    const dekAlice = await accountKey(acct.userId, 1);
    const dekBob = await accountKey(bobAcct.userId, 1);

    // Seed a local waterLog on Victim so Victim already holds `existingWaterId` in `waterLogs` (`expectedTables`).
    const existingWaterId = testId(9001);
    await put('waterLogs', water({}, existingWaterId), victim.db);

    const recSwappedUser = testId(9002);
    const recSwappedId = testId(9003);
    const recOtherId = testId(9004);
    const recSwappedGen = testId(9005);

    // 1. Blob encrypted under Bob's userId/DEK but pushed into Alice's stream.
    const blobWrongUser = await encryptRecord(dekBob, bobAcct.userId, 1, {
      id: recSwappedUser,
      table: 'waterLogs',
      record: {
        id: recSwappedUser,
        day: '2026-12-06',
        loggedAt: 1,
        amount: { value: 250, unit: 'ml' },
      },
    });

    // 2. Blob encrypted for recOtherId under Alice's DEK, but server serves it under recSwappedId.
    const blobWrongId = await encryptRecord(dekAlice, acct.userId, 1, {
      id: recOtherId,
      table: 'waterLogs',
      record: {
        id: recSwappedId,
        day: '2026-12-06',
        loggedAt: 1,
        amount: { value: 250, unit: 'ml' },
      },
    });

    // 3. Blob encrypted under dekGen=2 header (tampered to dekGen=1 so server push accepts it, failing AAD on pull).
    const rawGen2 = await encryptRecord(dekAlice, acct.userId, 2, {
      id: recSwappedGen,
      table: 'waterLogs',
      record: {
        id: recSwappedGen,
        day: '2026-12-06',
        loggedAt: 1,
        amount: { value: 250, unit: 'ml' },
      },
    });
    const gen2Bytes = fromBase64url(rawGen2);
    new DataView(gen2Bytes.buffer, gen2Bytes.byteOffset, gen2Bytes.byteLength).setUint32(
      1,
      1,
      false,
    );
    const blobTamperedGen = toBase64url(gen2Bytes);

    // 4. Blob validly encrypted for `existingWaterId` under Alice's DEK, EXCEPT inner `t` claims `bodyMetrics` while Victim holds `existingWaterId` in `waterLogs`!
    const blobCrossTable = await encryptRecord(dekAlice, acct.userId, 1, {
      id: existingWaterId,
      table: 'bodyMetrics',
      record: {
        id: existingWaterId,
        kind: 'weight',
        day: '2026-12-06',
        loggedAt: 1,
        measure: { value: 80, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
        hlc: '9999999999999-0001-aaaaaaaaaaaaaaaa',
        v: 1,
        deleted: false,
      },
    });

    const pushRes = await sender.transport.push({
      batchId: crypto.randomUUID(),
      dekGen: 1,
      changes: [
        { id: recSwappedUser, baseSeq: 0, deleted: false, blob: blobWrongUser },
        { id: recSwappedId, baseSeq: 0, deleted: false, blob: blobWrongId },
        { id: recSwappedGen, baseSeq: 0, deleted: false, blob: blobTamperedGen },
        { id: existingWaterId, baseSeq: 0, deleted: false, blob: blobCrossTable },
      ],
    });
    expect(pushRes.ok).toBe(true);

    // Victim syncs: all 4 tampered/swapped blobs must fail closed into `foreign`, and `bodyMetrics` stays empty!
    await sync(victim);

    const foreignIds = (await victim.db.foreign.toArray()).map((r) => r.id).sort();
    expect(foreignIds).toEqual(
      [existingWaterId, recSwappedGen, recSwappedId, recSwappedUser].sort(),
    );
    expect(await victim.db.bodyMetrics.count()).toBe(0);
    // Victim's local waterLog for existingWaterId is untouched.
    const keptWater = await victim.db.waterLogs.get(existingWaterId);
    expect(keptWater?.amount).toEqual({ value: 500, unit: 'ml' });
  });

  it('[SEC-18] [SEC-30] leaves zero passphrase or recovery-key canaries in localStorage, URLs, IndexedDB, or diagnostics after signup', async () => {
    const dev = await makeDevice(server, 'CanarySignupPhone');
    devices.push(dev);
    const unreg = registerDiagnosticsSink(dev.db);

    setAccountDepsForTests({
      db: () => dev.db,
      transport: dev.transport,
      crypto: () => dev.crypto,
    });

    const canaryPassphrase = 'canary-passphrase-never-persisted-99';
    try {
      const res = await createAccount('canarysignupuser', canaryPassphrase, 'CanarySignupPhone');
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('createAccount failed');

      const recoveryKey = res.recoveryKey;
      const canonicalRecovery = recoveryKey.replaceAll('-', '');
      await flushDiagnostics();

      // 1. localStorage holds neither passphrase nor recovery key.
      const lsDump = JSON.stringify(
        Object.fromEntries(
          Array.from({ length: localStorage.length }, (_, i) => {
            const k = localStorage.key(i) ?? '';
            return [k, localStorage.getItem(k)];
          }),
        ),
      );
      expect(lsDump).not.toContain(canaryPassphrase);
      expect(lsDump).not.toContain(recoveryKey);
      expect(lsDump).not.toContain(canonicalRecovery);

      // 2. URL holds neither passphrase nor recovery key.
      expect(window.location.href).not.toContain(canaryPassphrase);
      expect(window.location.href).not.toContain(recoveryKey);
      expect(window.location.href).not.toContain(canonicalRecovery);

      // 3. Every IndexedDB table in dev.db holds neither passphrase nor recovery key (and keys.dek is a non-extractable CryptoKey).
      for (const table of dev.db.tables) {
        const rows = await table.toArray();
        const serialized = JSON.stringify(rows);
        expect(serialized, `table ${table.name}`).not.toContain(canaryPassphrase);
        expect(serialized, `table ${table.name}`).not.toContain(recoveryKey);
        expect(serialized, `table ${table.name}`).not.toContain(canonicalRecovery);
      }

      // 4. Diagnostics ring holds neither passphrase, recovery key, nor username.
      const diagRows = await readDiagnostics({ limit: 500 }, dev.db);
      const diagText = JSON.stringify(diagRows);
      expect(diagText).not.toContain(canaryPassphrase);
      expect(diagText).not.toContain(recoveryKey);
      expect(diagText).not.toContain(canonicalRecovery);
      expect(diagText).not.toContain('canarysignupuser');
    } finally {
      unreg();
    }
  });
});
