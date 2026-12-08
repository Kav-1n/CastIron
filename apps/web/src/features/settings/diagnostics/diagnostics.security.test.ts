import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  closeDb,
  deleteDatabase,
  ensureMeta,
  flushDiagnostics,
  getDb,
  getMeta,
  readDiagnostics,
  registerDiagnosticsSink,
} from '@/db';
import { log, resetLog } from '@/lib/log';
import { collectDiagnosticsSnapshot } from './DiagnosticsPage';
import { buildDiagnosticsReport, truncateClockNodeId, truncateNodeId } from './report';

const CANARIES = {
  username: 'canary_diag_username_42',
  passphrase: 'canary-diag-passphrase-secret-value',
  recoveryKey: '99999-88888-77777-66666-55555-44444',
  cookie: '__Host-sid=CANARY_SESSION_COOKIE_TOKEN_VALUE_1234567890',
  recordContent: 'CANARY_WORKOUT_SECRET_NOTE_CONTENT',
  foodName: 'Canary Homemade Secret Protein Bowl',
} as const;

let unregisterSink: (() => void) | null = null;

beforeEach(async () => {
  closeDb();
  await deleteDatabase();
  resetLog();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  unregisterSink = registerDiagnosticsSink(db);
});

afterEach(async () => {
  unregisterSink?.();
  unregisterSink = null;
  closeDb();
  await deleteDatabase();
  resetLog();
});

describe('[SEC-18] [SEC-35] Diagnostics ring and Copy report privacy', () => {
  it('[SEC-18] [SEC-35] scrubs sensitive keys/strings in log() and excludes username, passphrase, recovery key, cookie, record content, and food names from Copy report', async () => {
    const db = getDb();

    // Simulate a sync error plus accidental attempts to log sensitive keys and free-form strings.
    log('warn', 'sync', 'engine.httpError', { status: 500, code: 'server_error' });
    log('error', 'sync', 'test.leakProbe', {
      username: CANARIES.username,
      passphrase: CANARIES.passphrase,
      recoveryKey: CANARIES.recoveryKey,
      cookie: CANARIES.cookie,
      note: CANARIES.recordContent,
      food: CANARIES.foodName,
      freeformWithSpaces: `${CANARIES.foodName} logged at lunch`,
      count: 3,
    });

    await flushDiagnostics();
    const ring = await readDiagnostics({ limit: 100 }, db);
    const ringJson = JSON.stringify(ring);

    for (const [label, canary] of Object.entries(CANARIES)) {
      expect(ringJson, `diagnostics ring leaked ${label}`).not.toContain(canary);
    }

    const nodeId = (await getMeta(db, 'nodeId')) ?? '';
    const clock = (await getMeta(db, 'clock')) ?? '';
    expect(nodeId).toMatch(/^[0-9a-f]{16}$/);

    const reportText = buildDiagnosticsReport({
      generatedAt: Date.parse('2026-12-08T05:00:00Z'),
      appVersion: '0.1.0',
      buildHash: 'd0e3fa3',
      displayMode: 'browser',
      online: true,
      serviceWorker: { state: 'activated', updateWaiting: false },
      features: {
        wakeLock: true,
        storagePersist: true,
        webLocks: true,
        getUserMedia: true,
        switchInput: false,
      },
      dbVersion: 1,
      storage: { usageBytes: 4096, quotaBytes: 1_048_576, persisted: true },
      catalog: { source: 'fixtures', release: '2026-12-01', hashes: {}, loadedAt: 1000 },
      tableCounts: { diaryEntries: 1, workouts: 1 },
      sync: {
        state: 'retrying',
        signedIn: true,
        dekGen: 1,
        cursor: 12,
        outboxCount: 2,
        pendingBatchCount: 0,
        pendingCount: 0,
        foreignCount: 0,
        lastSyncAt: 1000,
        attentionCode: null,
        clock,
        nodeIdPrefix: truncateNodeId(nodeId),
        kdfDurationMs: 420,
      },
      logs: ring,
    });

    for (const [label, canary] of Object.entries(CANARIES)) {
      expect(reportText, `Copy report leaked ${label}`).not.toContain(canary);
    }

    const parsed = JSON.parse(reportText) as { sync: { nodeIdPrefix: string; clock: string } };
    expect(parsed.sync.nodeIdPrefix).toBe(nodeId.slice(0, 4));
    expect(parsed.sync.nodeIdPrefix).toHaveLength(4);
  });

  it('[SEC-35] collector and Copy report cut sync.clock node segment to 4 hex digits and never expose the full 16-hex nodeId', async () => {
    const db = getDb();
    const nodeId = (await getMeta(db, 'nodeId')) ?? '';
    const rawClock = (await getMeta(db, 'clock')) ?? '';
    expect(nodeId).toMatch(/^[0-9a-f]{16}$/);
    expect(rawClock.endsWith(`-${nodeId}`)).toBe(true);

    expect(truncateClockNodeId(rawClock)).toBe(
      `${rawClock.slice(0, rawClock.length - 16)}${nodeId.slice(0, 4)}`,
    );
    expect(truncateClockNodeId(truncateClockNodeId(rawClock))).toBe(truncateClockNodeId(rawClock));
    expect(truncateClockNodeId('not-a-clock-secret-value')).toBeNull();

    const snapshot = await collectDiagnosticsSnapshot();
    expect(snapshot.nodeIdPrefix).toBe(nodeId.slice(0, 4));
    expect(snapshot.clock).not.toBeNull();
    expect(snapshot.clock?.endsWith(`-${nodeId.slice(0, 4)}`)).toBe(true);
    expect(snapshot.clock).not.toContain(nodeId);
    expect(JSON.stringify(snapshot)).not.toContain(nodeId);

    // Also pass the raw 16-hex `meta.clock` directly into `buildDiagnosticsReport` to prove both
    // `collectDiagnosticsSnapshot` and `buildDiagnosticsReport` enforce the same 4-hex cut.
    const reportText = buildDiagnosticsReport({
      generatedAt: Date.parse('2026-12-08T05:00:00Z'),
      appVersion: '0.1.0',
      buildHash: 'd0e3fa3',
      displayMode: 'browser',
      online: true,
      serviceWorker: snapshot.sw,
      features: {
        wakeLock: true,
        storagePersist: true,
        webLocks: true,
        getUserMedia: true,
        switchInput: false,
      },
      dbVersion: 1,
      storage: snapshot.storage,
      catalog: snapshot.catalog,
      tableCounts: snapshot.tableCounts,
      sync: {
        state: 'localOnly',
        signedIn: snapshot.signedIn,
        dekGen: snapshot.dekGen,
        cursor: snapshot.cursor,
        outboxCount: snapshot.outboxCount,
        pendingBatchCount: snapshot.pendingBatchCount,
        pendingCount: 0,
        foreignCount: snapshot.foreignCount,
        lastSyncAt: null,
        attentionCode: null,
        clock: rawClock,
        nodeIdPrefix: snapshot.nodeIdPrefix,
        kdfDurationMs: null,
      },
      logs: snapshot.logs,
    });

    expect(reportText).not.toContain(nodeId);
    const parsed = JSON.parse(reportText) as { sync: { clock: string; nodeIdPrefix: string } };
    expect(parsed.sync.clock).toBe(snapshot.clock);
    expect(parsed.sync.nodeIdPrefix).toBe(nodeId.slice(0, 4));
  });
});
