/**
 * Strict allow-list Diagnostics report builder (`ARCHITECTURE.md` §17, `B8.md` deliverable 10,
 * `B8-review.md` #10).
 *
 * Never copies or serializes arbitrary strings, record contents, keys, passphrases, recovery keys,
 * cookies, IPs, or usernames. `nodeId` is truncated to its first 4 hex digits, catalog SHA-256
 * hashes to 12 hex digits, and log lines run through `@/lib/log`'s `sanitizeLogData` plus strict
 * identifier regexes.
 */
import { sanitizeLogData, type LogData, type LogLevel, LOG_LEVELS } from '@/lib/log';
import {
  SYNC_ATTENTION_CODES,
  SYNC_STATES,
  type SyncAttentionCode,
  type SyncState,
  type SyncStatus,
} from '@/sync';

const SAFE_HEX_RE = /^[0-9a-f]+$/i;
const SAFE_CODE_RE = /^[A-Za-z0-9_.:/-]{1,64}$/;
const HLC_DISPLAY_RE = /^(\d{13}-[0-9a-f]{4})-([0-9a-f]{4})[0-9a-f]{0,12}$/i;

export interface DiagnosticsFeatureFlags {
  readonly wakeLock: boolean;
  readonly storagePersist: boolean;
  readonly webLocks: boolean;
  readonly getUserMedia: boolean;
  readonly switchInput: boolean;
}

export interface DiagnosticsSwSnapshot {
  readonly state: 'activated' | 'installing' | 'waiting' | 'none' | 'unsupported';
  readonly updateWaiting: boolean;
}

export interface DiagnosticsStorageSnapshot {
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
  readonly persisted: boolean | null;
}

export interface DiagnosticsCatalogSnapshot {
  readonly source: 'full' | 'fixtures' | 'unknown' | null;
  readonly release: string | null;
  readonly hashes: Readonly<Record<string, string>>;
  readonly loadedAt: number | null;
}

export interface DiagnosticsSyncSnapshot {
  readonly state: SyncState;
  readonly signedIn: boolean;
  readonly dekGen: number | null;
  readonly cursor: number | null;
  readonly outboxCount: number;
  readonly pendingBatchCount: number;
  readonly pendingCount: number;
  readonly foreignCount: number;
  readonly lastSyncAt: number | null;
  readonly attentionCode: SyncAttentionCode | null;
  readonly clock: string | null;
  readonly nodeIdPrefix: string | null;
  readonly kdfDurationMs: number | null;
}

export interface DiagnosticsLogSnapshotRow {
  readonly at: number;
  readonly level: LogLevel;
  readonly area: string;
  readonly code: string;
  readonly data: LogData | null;
}

export interface DiagnosticsReportInput {
  readonly generatedAt: number;
  readonly appVersion: string;
  readonly buildHash: string;
  readonly displayMode: 'standalone' | 'browser';
  readonly online: boolean;
  readonly serviceWorker: DiagnosticsSwSnapshot;
  readonly features: DiagnosticsFeatureFlags;
  readonly dbVersion: number;
  readonly storage: DiagnosticsStorageSnapshot;
  readonly catalog: DiagnosticsCatalogSnapshot;
  readonly tableCounts: Readonly<Record<string, number>>;
  readonly sync: DiagnosticsSyncSnapshot;
  readonly logs: readonly DiagnosticsLogSnapshotRow[];
}

export function truncateNodeId(nodeId: string | null | undefined): string | null {
  if (typeof nodeId !== 'string' || nodeId.length < 4) return null;
  const prefix = nodeId.slice(0, 4).toLowerCase();
  return SAFE_HEX_RE.test(prefix) ? prefix : null;
}

/**
 * Formats an HLC (`<13-digit ms>-<4-hex counter>-<nodeId>`) with its trailing node segment cut to
 * its first 4 lowercase hex digits (matching {@link truncateNodeId}), or `null` if malformed.
 */
export function truncateClockNodeId(clock: string | null | undefined): string | null {
  if (typeof clock !== 'string') return null;
  const match = HLC_DISPLAY_RE.exec(clock);
  if (!match) return null;
  const prefix = match[1];
  const nodePrefix = truncateNodeId(match[2]);
  if (!prefix || !nodePrefix) return null;
  return `${prefix.toLowerCase()}-${nodePrefix}`;
}

export function resolveSyncAttentionCode(
  status: Pick<SyncStatus, 'state' | 'message' | 'attentionCode'>,
): SyncAttentionCode | null {
  const code = status.attentionCode ?? null;
  if (code !== null && (SYNC_ATTENTION_CODES as readonly string[]).includes(code)) {
    return code;
  }
  if (status.state === 'needsAttention' || status.message) {
    return 'other';
  }
  return null;
}

function safeInt(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : null;
}

function safeIdentifier(value: string | null | undefined, fallback: string): string {
  return typeof value === 'string' && SAFE_CODE_RE.test(value) ? value : fallback;
}

/**
 * Produces a deterministic, privacy-safe JSON diagnostics report constructed exclusively from an
 * explicit allow-list of counts, booleans, timestamps, versions, and sanitized codes.
 */
export function buildDiagnosticsReport(input: DiagnosticsReportInput): string {
  const safeCounts: Record<string, number> = {};
  for (const [table, count] of Object.entries(input.tableCounts)) {
    if (SAFE_CODE_RE.test(table) && typeof count === 'number' && Number.isFinite(count)) {
      safeCounts[table] = Math.max(0, Math.floor(count));
    }
  }

  const safeHashes: Record<string, string> = {};
  for (const [bundle, hash] of Object.entries(input.catalog.hashes)) {
    if (SAFE_CODE_RE.test(bundle) && typeof hash === 'string' && SAFE_HEX_RE.test(hash)) {
      safeHashes[bundle] = hash.slice(0, 12).toLowerCase();
    }
  }

  const safeState: SyncState = (SYNC_STATES as readonly string[]).includes(input.sync.state)
    ? input.sync.state
    : 'localOnly';
  const safeAttentionCode: SyncAttentionCode | null =
    input.sync.attentionCode !== null &&
    (SYNC_ATTENTION_CODES as readonly string[]).includes(input.sync.attentionCode)
      ? input.sync.attentionCode
      : null;

  const safeLogs = input.logs.slice(0, 100).map((row) => ({
    at: safeInt(row.at) ?? 0,
    level: LOG_LEVELS.includes(row.level) ? row.level : 'info',
    area: safeIdentifier(row.area, 'invalid'),
    code: safeIdentifier(row.code, 'invalid'),
    data: row.data === null ? null : sanitizeLogData(row.data),
  }));

  const payload = {
    format: 'castiron-diagnostics',
    version: 1,
    generatedAt: new Date(safeInt(input.generatedAt) ?? 0).toISOString(),
    app: {
      version: safeIdentifier(input.appVersion, '0.0.0'),
      buildHash: safeIdentifier(input.buildHash, 'dev'),
      displayMode: input.displayMode === 'standalone' ? 'standalone' : 'browser',
      online: input.online,
      serviceWorker: {
        state: input.serviceWorker.state,
        updateWaiting: input.serviceWorker.updateWaiting,
      },
      features: {
        wakeLock: input.features.wakeLock,
        storagePersist: input.features.storagePersist,
        webLocks: input.features.webLocks,
        getUserMedia: input.features.getUserMedia,
        switchInput: input.features.switchInput,
      },
    },
    storage: {
      dbVersion: safeInt(input.dbVersion) ?? 1,
      usageBytes: safeInt(input.storage.usageBytes),
      quotaBytes: safeInt(input.storage.quotaBytes),
      persisted: typeof input.storage.persisted === 'boolean' ? input.storage.persisted : null,
      catalog: {
        source:
          input.catalog.source === 'full' || input.catalog.source === 'fixtures'
            ? input.catalog.source
            : null,
        release:
          input.catalog.release && SAFE_CODE_RE.test(input.catalog.release)
            ? input.catalog.release
            : null,
        hashes: safeHashes,
        loadedAt: safeInt(input.catalog.loadedAt),
      },
      counts: safeCounts,
    },
    sync: {
      state: safeState,
      signedIn: input.sync.signedIn,
      dekGen: safeInt(input.sync.dekGen),
      cursor: safeInt(input.sync.cursor),
      outbox: safeInt(input.sync.outboxCount) ?? 0,
      pendingBatch: safeInt(input.sync.pendingBatchCount) ?? 0,
      pending: safeInt(input.sync.pendingCount) ?? 0,
      foreign: safeInt(input.sync.foreignCount) ?? 0,
      lastSyncAt: safeInt(input.sync.lastSyncAt),
      attention: safeAttentionCode,
      clock: truncateClockNodeId(input.sync.clock),
      nodeIdPrefix: truncateNodeId(input.sync.nodeIdPrefix),
      kdfDurationMs: safeInt(input.sync.kdfDurationMs),
    },
    logs: safeLogs,
  };

  return JSON.stringify(payload, null, 2);
}
