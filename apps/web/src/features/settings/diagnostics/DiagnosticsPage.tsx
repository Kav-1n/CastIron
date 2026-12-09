/**
 * Route 6: `/diagnostics` (`screens/account-settings-data.md` Route 6, `B8.md` deliverable 10,
 * `ARCHITECTURE.md` §17, PRD PL-4).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Copy, RefreshCw, ShieldAlert, Trash2, Zap } from 'lucide-react';
import {
  DB_VERSION,
  SYNCED_TABLES,
  clearDiagnostics,
  clearFoodCache,
  countLive,
  getDb,
  getMeta,
  readDiagnostics,
  reloadCatalog,
  retryForeign,
  type DiagnosticRow,
} from '@/db';
import { formatNumber } from '@/lib/format';
import { isStandalone } from '@/lib/install';
import { type LogLevel } from '@/lib/log';
import { requestUpdateCheck, useUpdateWaiting, type UpdateCheckOutcome } from '@/lib/updateStatus';
import { benchmarkKdf, syncNow, useSyncStatus } from '@/sync';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog } from '@/ui/Dialog';
import { PageHeader } from '@/ui/PageHeader';
import { Select, type SelectOption } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { APP_VERSION, BUILD_HASH } from '../buildInfo';
import { SETTINGS_COPY } from '../copy';
import type { DiagnosticsSearch } from '../diagnosticsSearch';
import { formatByteSize } from '../sections/StorageSettingsSection';
import {
  buildDiagnosticsReport,
  resolveSyncAttentionCode,
  truncateClockNodeId,
  truncateNodeId,
  type DiagnosticsCatalogSnapshot,
  type DiagnosticsFeatureFlags,
  type DiagnosticsStorageSnapshot,
  type DiagnosticsSwSnapshot,
} from './report';

type LevelFilter = 'all' | LogLevel;

const LEVEL_OPTIONS: readonly SelectOption<LevelFilter>[] = [
  { id: 'all', label: 'All levels' },
  { id: 'error', label: 'Errors only' },
  { id: 'warn', label: 'Warn' },
  { id: 'info', label: 'Info' },
  { id: 'debug', label: 'Debug' },
];

function detectFeatures(): DiagnosticsFeatureFlags {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      wakeLock: false,
      storagePersist: false,
      webLocks: false,
      getUserMedia: false,
      switchInput: false,
    };
  }
  let switchInput: boolean;
  try {
    const input = document.createElement('input');
    input.setAttribute('type', 'checkbox');
    input.setAttribute('switch', '');
    switchInput = 'switch' in input;
  } catch {
    switchInput = false;
  }
  return {
    wakeLock: 'wakeLock' in navigator,
    storagePersist: 'storage' in navigator && typeof navigator.storage.persist === 'function',
    webLocks: 'locks' in navigator,
    getUserMedia:
      'mediaDevices' in navigator && typeof navigator.mediaDevices.getUserMedia === 'function',
    switchInput,
  };
}

async function readSwSnapshot(waitingFlag: boolean): Promise<DiagnosticsSwSnapshot> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { state: 'unsupported', updateWaiting: waitingFlag };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return { state: 'none', updateWaiting: waitingFlag };
    if (reg.waiting || waitingFlag) return { state: 'waiting', updateWaiting: true };
    if (reg.installing) return { state: 'installing', updateWaiting: false };
    if (reg.active) return { state: 'activated', updateWaiting: false };
    return { state: 'none', updateWaiting: false };
  } catch {
    return { state: 'none', updateWaiting: waitingFlag };
  }
}

export interface LoadedDiagnosticsData {
  readonly sw: DiagnosticsSwSnapshot;
  readonly storage: DiagnosticsStorageSnapshot;
  readonly catalog: DiagnosticsCatalogSnapshot;
  readonly tableCounts: Readonly<Record<string, number>>;
  readonly signedIn: boolean;
  readonly dekGen: number | null;
  readonly cursor: number | null;
  readonly outboxCount: number;
  readonly pendingBatchCount: number;
  readonly foreignCount: number;
  readonly clock: string | null;
  readonly nodeIdPrefix: string | null;
  readonly logs: readonly DiagnosticRow[];
}

export async function collectDiagnosticsSnapshot(
  options: {
    readonly levelFilter?: LevelFilter;
    readonly areaFilter?: string;
    readonly updateWaiting?: boolean;
  } = {},
): Promise<LoadedDiagnosticsData> {
  const { levelFilter = 'all', areaFilter = '', updateWaiting = false } = options;
  const db = getDb();
  const [sw, estimateRes, persistedMeta, catalogMeta, clockMeta, nodeIdMeta, logs] =
    await Promise.all([
      readSwSnapshot(updateWaiting),
      typeof navigator !== 'undefined' &&
      'storage' in navigator &&
      typeof navigator.storage.estimate === 'function'
        ? navigator.storage.estimate().catch(() => ({ usage: undefined, quota: undefined }))
        : Promise.resolve({ usage: undefined, quota: undefined }),
      getMeta(db, 'storagePersisted'),
      getMeta(db, 'catalog'),
      getMeta(db, 'clock'),
      getMeta(db, 'nodeId'),
      readDiagnostics({
        limit: 100,
        ...(levelFilter !== 'all' ? { level: levelFilter } : {}),
        ...(areaFilter.trim() !== '' ? { area: areaFilter.trim() } : {}),
      }),
    ]);

  const livePairs = await Promise.all(
    SYNCED_TABLES.map(async (t) => [t, await countLive(t)] as const),
  );
  const [photosCount, foodCacheCount, diagnosticsCount, outboxCount, foreignCount, syncRows] =
    await Promise.all([
      db.photos.count(),
      db.foodCache.count(),
      db.diagnostics.count(),
      db.outbox.count(),
      db.foreign.count(),
      db.syncState.bulkGet(['identity', 'cursor', 'pendingBatch']),
    ]);

  const counts: Record<string, number> = {};
  for (const [t, c] of livePairs) counts[t] = c;
  counts['photos'] = photosCount;
  counts['foodCache'] = foodCacheCount;
  counts['diagnostics'] = diagnosticsCount;

  const identityVal = syncRows[0]?.value as
    { readonly signedIn?: unknown; readonly dekGen?: unknown } | undefined;
  const signedIn = identityVal?.signedIn === true;
  const dekGen =
    typeof identityVal?.dekGen === 'number' && Number.isFinite(identityVal.dekGen)
      ? identityVal.dekGen
      : null;

  const cursorVal = syncRows[1]?.value;
  const cursor =
    typeof cursorVal === 'number' && Number.isSafeInteger(cursorVal) && cursorVal >= 0
      ? cursorVal
      : null;

  const pendingBatchVal = syncRows[2]?.value as { readonly changes?: unknown } | undefined;
  const pendingBatchCount = Array.isArray(pendingBatchVal?.changes)
    ? pendingBatchVal.changes.length
    : 0;

  return {
    sw,
    storage: {
      usageBytes:
        typeof estimateRes.usage === 'number' && Number.isFinite(estimateRes.usage)
          ? estimateRes.usage
          : null,
      quotaBytes:
        typeof estimateRes.quota === 'number' && Number.isFinite(estimateRes.quota)
          ? estimateRes.quota
          : null,
      persisted: persistedMeta ?? null,
    },
    catalog: {
      source:
        catalogMeta?.source === 'full' || catalogMeta?.source === 'fixtures'
          ? catalogMeta.source
          : catalogMeta
            ? 'unknown'
            : null,
      release: catalogMeta?.release ?? null,
      hashes: catalogMeta?.hashes ?? {},
      loadedAt: catalogMeta?.loadedAt ?? null,
    },
    tableCounts: counts,
    signedIn,
    dekGen,
    cursor,
    outboxCount,
    pendingBatchCount,
    foreignCount,
    clock: truncateClockNodeId(clockMeta),
    nodeIdPrefix: truncateNodeId(nodeIdMeta),
    logs,
  };
}

/** The action message for every outcome of a forced update check. */
const UPDATE_CHECK_MESSAGES = {
  waiting: 'An update is ready to install.',
  upToDate: SETTINGS_COPY.updateCheck.upToDate,
  throttled: 'An update check just ran. Try again in a moment.',
  offline: SETTINGS_COPY.updateCheck.offline,
  unsupported: SETTINGS_COPY.updateCheck.unsupported,
  failed: SETTINGS_COPY.updateCheck.failed,
} as const satisfies Record<UpdateCheckOutcome, string>;

export function DiagnosticsPage() {
  const search: DiagnosticsSearch = useSearch({ strict: false });
  const navigate = useNavigate();
  const syncStatus = useSyncStatus();
  const updateWaiting = useUpdateWaiting();

  const levelFilter: LevelFilter = search.level ?? 'all';
  const areaFilter = search.area ?? '';

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [data, setData] = useState<LoadedDiagnosticsData | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [kdfMs, setKdfMs] = useState<number | null>(null);
  const [confirmClearCaches, setConfirmClearCaches] = useState(false);
  const [confirmClearLog, setConfirmClearLog] = useState(false);
  const [cacheOpener, setCacheOpener] = useState<HTMLElement | null>(null);
  const [logOpener, setLogOpener] = useState<HTMLElement | null>(null);

  const features = useMemo(() => detectFeatures(), []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadSnapshot = useCallback(
    () => collectDiagnosticsSnapshot({ levelFilter, areaFilter, updateWaiting }),
    [areaFilter, levelFilter, updateWaiting],
  );

  const refresh = useCallback(async () => {
    const next = await loadSnapshot();
    setData(next);
    return next;
  }, [loadSnapshot]);

  useEffect(() => {
    let active = true;
    void loadSnapshot().then((next) => {
      if (active) setData(next);
    });
    return () => {
      active = false;
    };
  }, [loadSnapshot, syncStatus]);

  const updateSearch = (next: { readonly level?: LevelFilter; readonly area?: string }) => {
    const resolvedLevel = next.level ?? levelFilter;
    const resolvedArea = next.area ?? areaFilter;
    void navigate({
      to: '/diagnostics',
      search: {
        level: resolvedLevel === 'all' ? undefined : resolvedLevel,
        area: resolvedArea.trim() === '' ? undefined : resolvedArea.slice(0, 64),
      },
      replace: true,
    });
  };

  const buildCurrentReport = (snap: LoadedDiagnosticsData | null = data): string => {
    return buildDiagnosticsReport({
      generatedAt: Date.now(),
      appVersion: APP_VERSION,
      buildHash: BUILD_HASH,
      displayMode: isStandalone() ? 'standalone' : 'browser',
      online: isOnline,
      serviceWorker: snap?.sw ?? { state: 'none', updateWaiting },
      features,
      dbVersion: DB_VERSION,
      storage: snap?.storage ?? { usageBytes: null, quotaBytes: null, persisted: null },
      catalog: snap?.catalog ?? { source: null, release: null, hashes: {}, loadedAt: null },
      tableCounts: snap?.tableCounts ?? {},
      sync: {
        state: syncStatus.state,
        signedIn: snap?.signedIn ?? false,
        dekGen: snap?.dekGen ?? null,
        cursor: snap?.cursor ?? null,
        outboxCount: snap?.outboxCount ?? 0,
        pendingBatchCount: snap?.pendingBatchCount ?? 0,
        pendingCount: syncStatus.pending,
        foreignCount: snap?.foreignCount ?? 0,
        lastSyncAt: syncStatus.lastSyncAt,
        attentionCode: resolveSyncAttentionCode(syncStatus),
        clock: snap?.clock ?? null,
        nodeIdPrefix: snap?.nodeIdPrefix ?? null,
        kdfDurationMs: kdfMs,
      },
      logs: (snap?.logs ?? []).map((row) => ({
        at: row.at,
        level: row.level,
        area: row.area,
        code: row.code,
        data: row.data,
      })),
    });
  };

  const handleCopyReport = async () => {
    setBusyAction('copy');
    try {
      const latest = await refresh();
      const reportText = buildCurrentReport(latest);
      await navigator.clipboard.writeText(reportText);
      setActionMessage('Report copied to clipboard.');
      pushToast({ message: 'Report copied', variant: 'success' });
    } catch {
      setActionMessage("Couldn't copy the report automatically. Check browser clipboard access.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncNow = async () => {
    if (syncStatus.state === 'localOnly') {
      setActionMessage('No account is signed in on this device.');
      return;
    }
    setBusyAction('sync');
    try {
      await syncNow();
      await refresh();
      setActionMessage('Sync requested.');
    } catch {
      setActionMessage("Couldn't run sync right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckUpdate = async () => {
    setBusyAction('update');
    try {
      const outcome = await requestUpdateCheck();
      await refresh();
      setActionMessage(UPDATE_CHECK_MESSAGES[outcome]);
    } catch {
      setActionMessage(UPDATE_CHECK_MESSAGES.failed);
    } finally {
      setBusyAction(null);
    }
  };

  const handleReloadCatalog = async () => {
    setBusyAction('catalog');
    try {
      await reloadCatalog();
      await refresh();
      setActionMessage('Data bundles reloaded.');
    } catch {
      setActionMessage("Couldn't reload data bundles right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryForeign = async () => {
    setBusyAction('foreign');
    try {
      const ran = await retryForeign();
      await refresh();
      setActionMessage(
        ran ? 'Retried unreadable records.' : 'Start sync by signing in before retrying records.',
      );
    } catch {
      setActionMessage("Couldn't retry unreadable records right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmClearCaches = async () => {
    setConfirmClearCaches(false);
    setBusyAction('caches');
    try {
      let deletedSwCaches = 0;
      if (typeof window !== 'undefined' && 'caches' in window) {
        const names = await window.caches.keys();
        for (const name of names) {
          // Never delete workbox-precache-* while a service worker controls the page (B8 deliverable 10, A1v 14.3).
          if (name.startsWith('workbox-precache-')) continue;
          const removed = await window.caches.delete(name);
          if (removed) deletedSwCaches += 1;
        }
      }
      await clearFoodCache();
      await refresh();
      setActionMessage(
        `Cleared food lookup cache and ${formatNumber(deletedSwCaches)} runtime cache${deletedSwCaches === 1 ? '' : 's'}.`,
      );
      pushToast({ message: 'Caches cleared', variant: 'success' });
    } catch {
      setActionMessage("Couldn't clear caches right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmClearLog = async () => {
    setConfirmClearLog(false);
    setBusyAction('clearLog');
    try {
      await clearDiagnostics();
      await refresh();
      setActionMessage('Diagnostics log cleared.');
      pushToast({ message: 'Diagnostics log cleared', variant: 'neutral' });
    } catch {
      setActionMessage("Couldn't clear the diagnostics log.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleBenchmarkKdf = async () => {
    setBusyAction('kdf');
    setActionMessage('Measuring Argon2id key derivation…');
    try {
      const elapsed = Math.round(await benchmarkKdf());
      setKdfMs(elapsed);
      setActionMessage(`Key derivation took ${formatNumber(elapsed)} ms.`);
    } catch {
      setActionMessage("Couldn't measure key derivation in this browser.");
    } finally {
      setBusyAction(null);
    }
  };

  const foreignCount = data?.foreignCount ?? 0;

  return (
    <div className="flex flex-col">
      <PageHeader
        sticky
        title="Diagnostics"
        backLink={{
          to: '/more',
          label: 'More',
          ariaLabel: 'Back to More',
          showLabel: true,
          hideOnDesktop: true,
        }}
        actions={
          <Button
            variant="primary"
            size="sm"
            leadingIcon={<Copy className="h-4 w-4" />}
            isDisabled={busyAction !== null}
            onPress={() => {
              void handleCopyReport();
            }}
          >
            Copy report
          </Button>
        }
      />

      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 p-4 lg:p-6">
        <Card title="Diagnostic actions">
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Reports include only counts, versions, hashes and sanitized error codes — never food
              entries, workouts, weights, notes, usernames, passphrases or keys.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<RefreshCw className="h-4 w-4" />}
                isDisabled={busyAction !== null || !isOnline}
                onPress={() => {
                  void handleSyncNow();
                }}
              >
                Sync now
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={busyAction !== null}
                onPress={() => {
                  void handleCheckUpdate();
                }}
              >
                Check for update
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={busyAction !== null}
                onPress={() => {
                  void handleReloadCatalog();
                }}
              >
                Reload data bundles
              </Button>
              {foreignCount > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<ShieldAlert className="h-4 w-4" />}
                  isDisabled={busyAction !== null}
                  onPress={() => {
                    void handleRetryForeign();
                  }}
                >
                  Retry unreadable records ({formatNumber(foreignCount)})
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Zap className="h-4 w-4" />}
                isDisabled={busyAction !== null}
                onPress={() => {
                  void handleBenchmarkKdf();
                }}
              >
                {busyAction === 'kdf' ? 'Measuring key derivation…' : 'Measure key derivation'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Trash2 className="h-4 w-4" />}
                isDisabled={busyAction !== null || !isOnline}
                onPress={(e) => {
                  setCacheOpener(e.target instanceof HTMLElement ? e.target : null);
                  setConfirmClearCaches(true);
                }}
              >
                Clear caches
              </Button>
              <Button
                variant="ghost"
                size="sm"
                isDisabled={busyAction !== null}
                onPress={(e) => {
                  setLogOpener(e.target instanceof HTMLElement ? e.target : null);
                  setConfirmClearLog(true);
                }}
              >
                Clear log
              </Button>
            </div>
            {actionMessage ? (
              <p role="status" className="m-0 text-[length:var(--text-sm)] font-medium text-fg">
                {actionMessage}
              </p>
            ) : null}
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="App & Service Worker">
            {/* Q3F-1 M-1: one column until the card itself has room (a container query, so it also
                follows the text size), and values wrap inside their own cell. */}
            <div className="@container">
              <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 text-[length:var(--text-sm)] @2xs:grid-cols-2">
                <dt className="min-w-0 text-fg-muted">Version</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  v{APP_VERSION}
                </dd>

                <dt className="min-w-0 text-fg-muted">Build hash</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {BUILD_HASH}
                </dd>

                <dt className="min-w-0 text-fg-muted">Display mode</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {isStandalone() ? 'standalone' : 'browser'}
                </dd>

                <dt className="min-w-0 text-fg-muted">Service worker</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {data?.sw.state ?? 'checking'}
                </dd>

                <dt className="min-w-0 text-fg-muted">Update waiting</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {updateWaiting || data?.sw.updateWaiting ? 'yes' : 'no'}
                </dd>

                <dt className="min-w-0 text-fg-muted">Capabilities</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] [overflow-wrap:anywhere] text-fg">
                  {[
                    features.wakeLock ? 'wakeLock' : null,
                    features.storagePersist ? 'persist' : null,
                    features.webLocks ? 'locks' : null,
                    features.getUserMedia ? 'camera' : null,
                    features.switchInput ? 'switch' : null,
                  ]
                    .filter((item): item is string => item !== null)
                    .join(', ') || 'basic'}
                </dd>

                {kdfMs !== null ? (
                  <>
                    <dt className="min-w-0 text-fg-muted">Argon2id (64 MiB)</dt>
                    <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                      {formatNumber(kdfMs)} ms
                    </dd>
                  </>
                ) : null}
              </dl>
            </div>
          </Card>

          <Card title="Storage & Catalog">
            <div className="@container flex flex-col gap-3 text-[length:var(--text-sm)]">
              <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 @2xs:grid-cols-2">
                <dt className="min-w-0 text-fg-muted">Storage estimate</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {data?.storage.usageBytes != null && data.storage.quotaBytes != null
                    ? `${formatByteSize(data.storage.usageBytes)} / ${formatByteSize(data.storage.quotaBytes)}`
                    : 'unavailable'}
                </dd>

                <dt className="min-w-0 text-fg-muted">Persisted</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {data?.storage.persisted === null || data?.storage.persisted === undefined
                    ? 'unknown'
                    : String(data.storage.persisted)}
                </dd>

                <dt className="min-w-0 text-fg-muted">Dexie schema</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  v{DB_VERSION}
                </dd>

                <dt className="min-w-0 text-fg-muted">Catalog release</dt>
                <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                  {data?.catalog.release
                    ? `${data.catalog.release} (${data.catalog.source ?? 'bundle'})`
                    : 'not loaded'}
                </dd>
              </dl>

              {data && Object.keys(data.catalog.hashes).length > 0 ? (
                <div className="rounded-[var(--radius-md)] bg-surface-sunken p-2.5 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] [overflow-wrap:anywhere] text-fg-muted">
                  {Object.entries(data.catalog.hashes).map(([name, sha]) => (
                    <div key={name}>
                      {name}: {sha.slice(0, 12)}
                    </div>
                  ))}
                </div>
              ) : null}

              {data ? (
                <div className="border-t border-line-subtle pt-2">
                  <p className="m-0 pb-1.5 text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase">
                    Live row counts
                  </p>
                  <div className="grid grid-cols-1 gap-x-4 gap-y-1 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] @2xs:grid-cols-2 @lg:grid-cols-3">
                    {Object.entries(data.tableCounts).map(([table, count]) => (
                      <div
                        key={table}
                        className="flex min-w-0 items-baseline justify-between gap-2"
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere] text-fg-muted">
                          {table}
                        </span>
                        <span className="shrink-0 text-fg">{formatNumber(count)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          <Card title="Sync & Clock" className="lg:col-span-2">
            <div className="@container">
              <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-2 text-[length:var(--text-sm)] @2xs:grid-cols-2 @xl:grid-cols-4">
                <div>
                  <dt className="min-w-0 text-fg-muted">State</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {syncStatus.state}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">Signed in</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {data?.signedIn ? 'true' : 'false'}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">Cursor</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {data?.cursor != null ? formatNumber(data.cursor) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">Outbox / Batch</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {formatNumber(data?.outboxCount ?? 0)} /{' '}
                    {formatNumber(data?.pendingBatchCount ?? 0)}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">Unreadable (foreign)</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {formatNumber(foreignCount)}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">Attention reason</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {resolveSyncAttentionCode(syncStatus) ?? 'none'}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">Node ID (prefix)</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] [overflow-wrap:anywhere] text-fg">
                    {data?.nodeIdPrefix ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="min-w-0 text-fg-muted">HLC clock</dt>
                  <dd className="m-0 min-w-0 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] [overflow-wrap:anywhere] text-fg">
                    {data?.clock ?? '—'}
                  </dd>
                </div>
              </dl>
            </div>
          </Card>
        </div>

        <Card title="Recent Logs">
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Log level"
                options={LEVEL_OPTIONS}
                selectedKey={levelFilter}
                onSelectionChange={(next) => {
                  updateSearch({ level: next });
                }}
              />
              <TextField
                label="Area filter"
                placeholder="e.g. sync, db, transfer"
                value={areaFilter}
                onChange={(next) => {
                  updateSearch({ area: next });
                }}
              />
            </div>

            {!data || data.logs.length === 0 ? (
              <p className="m-0 py-4 text-center text-[length:var(--text-sm)] text-fg-muted">
                No errors recorded
              </p>
            ) : (
              <div
                tabIndex={0}
                role="log"
                aria-label="Recent diagnostic entries"
                className="max-h-96 overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] leading-relaxed"
              >
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {data.logs.map((entry, idx) => (
                    <li
                      key={entry.seq ?? `${String(entry.at)}-${String(idx)}`}
                      className="break-words text-fg"
                    >
                      <span className="text-fg-muted">{new Date(entry.at).toISOString()}</span> ·{' '}
                      <span
                        className={
                          entry.level === 'error'
                            ? 'font-semibold text-danger-text'
                            : entry.level === 'warn'
                              ? 'font-semibold text-warning-text'
                              : 'text-fg'
                        }
                      >
                        {entry.level}
                      </span>{' '}
                      · <span>{entry.area}</span> · <span>{entry.code}</span>
                      {entry.data ? (
                        <span className="text-fg-muted"> · {JSON.stringify(entry.data)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      </div>

      <AlertDialog
        isOpen={confirmClearCaches}
        onOpenChange={setConfirmClearCaches}
        opener={cacheOpener}
        title="Clear runtime caches?"
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setConfirmClearCaches(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                void handleConfirmClearCaches();
              }}
            >
              Clear caches
            </Button>
          </>
        }
      >
        Clears cached barcode shards and Open Food Facts lookups so fresh copies can download. Your
        workouts, food diary, settings, progress photos and offline app shell stay untouched.
      </AlertDialog>

      <AlertDialog
        isOpen={confirmClearLog}
        onOpenChange={setConfirmClearLog}
        opener={logOpener}
        title="Clear diagnostics log?"
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setConfirmClearLog(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                void handleConfirmClearLog();
              }}
            >
              Clear log
            </Button>
          </>
        }
      >
        Permanently clears the local diagnostic event history on this device. This cannot be undone.
      </AlertDialog>
    </div>
  );
}
