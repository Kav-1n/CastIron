/**
 * The data steps of startup (ARCHITECTURE §3.2). `main.tsx` awaits {@link boot} before the first render.
 *
 * Before the first render (inside the §16 boot budget):
 * 1. register the diagnostics sink, so lines logged from here on are kept (§17), and hand `lib/log.ts` to U1's
 *    error boundaries (`setDiagnosticsLogger`), so render errors reach diagnostics as codes only;
 * 2. open the database (a `blocked` open waits; the shell shows the event from `onDbEvent`);
 * 3. at the same time: ensure `meta.nodeId` and `meta.clock` (§4.5),
 * 4. read settings with defaults and fill the boot snapshot (`getBootSnapshot()`), and Zod-check the stored settings
 *    row: an invalid row is logged (`boot/settings.invalid`) and still read with defaults, like `useSettings()` does.
 *    `boot/ready` reports `settings: none | valid | invalid`; the CSP guard (`e2e/db-csp.spec.ts`) waits for it.
 *
 * Then, at idle, one after the other (each failure is logged and does not stop the next):
 * the rest-timer restore hook (B6), the catalog load (§11), the sync start (§7: starts the engine only when signed in;
 * resolves once it has started or decided not to, never after a sync run), and housekeeping (§5.4).
 */
import { parseRecord, SINGLETON_IDS } from '@castiron/core/schema';
// By file, not through the `@/db` barrel, for the same reason as in `main.tsx`: boot is in the entry chunk.
import { fillBootSnapshot, type BootSnapshot } from '@/db/bootSnapshot';
import { registerDiagnosticsSink } from '@/db/diagnostics';
import { runHousekeeping } from '@/db/housekeeping';
import { getMeta, type RestTimerMeta } from '@/db/meta';
import { ensureMeta, getDb, openDb } from '@/db/open';
import type { CastironDb } from '@/db/schema';
import { runWhenIdle } from '@/lib/idle';
import { errorCode, log } from '@/lib/log';
import { setDiagnosticsLogger } from './ErrorBoundary';

export interface BootOptions {
  /** The running app version (housekeeping retries `foreign` rows after it changes). */
  readonly appVersion: string;
  /** The catalog load (`db/catalog.ts`), run at idle. Omitted until the loader exists, and in tests. */
  readonly loadCatalog?: () => Promise<unknown>;
  /** B6's hook: called at idle with the stored running rest timer, when there is one. */
  readonly restoreRestTimer?: (timer: RestTimerMeta) => void | Promise<void>;
  /**
   * B4b's sync start (`startSync` from `@/sync`), run at idle after the catalog step. It must resolve as soon as the
   * engine has started or decided not to start, so housekeeping never waits on the network. It receives `appVersion`
   * (sent as `X-Castiron-Client`). Omitted in tests.
   */
  readonly startSync?: (appVersion: string) => Promise<unknown>;
  /** Longest wait for each idle step, in ms. Default 2,000. */
  readonly idleTimeout?: number;
}

export interface BootResult {
  readonly snapshot: BootSnapshot;
  /** Resolves when every idle step has finished (or failed). */
  readonly idleDone: Promise<void>;
  /** Cancels the idle steps that haven't started. */
  readonly cancelIdle: () => void;
}

type Step = readonly [code: string, run: () => Promise<unknown>];

interface PendingIdle {
  readonly cancel: () => void;
  readonly resolve: () => void;
}

function runIdleSteps(
  steps: readonly Step[],
  timeout: number,
): Pick<BootResult, 'idleDone' | 'cancelIdle'> {
  const state: { cancelled: boolean; pending: PendingIdle | null } = {
    cancelled: false,
    pending: null,
  };
  const isCancelled = (): boolean => state.cancelled;
  const idleDone = (async () => {
    for (const [code, run] of steps) {
      if (isCancelled()) return;
      await new Promise<void>((resolve) => {
        state.pending = { cancel: runWhenIdle(resolve, { timeout }), resolve };
      });
      state.pending = null;
      if (isCancelled()) return;
      try {
        await run();
      } catch (err) {
        log('error', 'boot', `${code}.failed`, { error: errorCode(err) });
      }
    }
  })();
  return {
    idleDone,
    cancelIdle: () => {
      state.cancelled = true;
      state.pending?.cancel();
      state.pending?.resolve();
    },
  };
}

type SettingsCheck = 'none' | 'valid' | 'invalid';

/** Zod-parses the stored settings row (one keyed read). Never throws; an invalid row is logged by code. */
async function checkSettings(db: CastironDb): Promise<SettingsCheck> {
  const row: unknown = await db.settings.get(SINGLETON_IDS.settings);
  if (row === undefined) return 'none';
  const parsed = parseRecord('settings', row);
  if (parsed.ok) return 'valid';
  log('warn', 'boot', 'settings.invalid', { error: errorCode(parsed.error) });
  return 'invalid';
}

let windowHandlersInstalled = false;

/**
 * The error boundaries' `data` with the error class name moved from `name` (a sensitive log key, redacted) to
 * `error`, the key every other line uses for it.
 */
function boundaryData(data: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const { name, ...rest } = data;
  return name === undefined ? rest : { ...rest, error: name };
}

/**
 * Sends uncaught errors and unhandled rejections to diagnostics as codes (the error's `name`), never messages or
 * stacks, which can quote user content (§17). Installed once per page.
 */
export function installWindowErrorLogging(
  target: Window | null = typeof window === 'undefined' ? null : window,
): void {
  if (windowHandlersInstalled || target === null) return;
  windowHandlersInstalled = true;
  target.addEventListener('error', (event: ErrorEvent) => {
    log('error', 'window', 'error', { error: errorCode(event.error) });
  });
  target.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    log('error', 'window', 'unhandledrejection', { error: errorCode(event.reason) });
  });
}

/**
 * Runs the data steps before the first render and schedules the idle steps. Rejects when the database can't be
 * opened (IndexedDB missing or broken, or the open failed); the failure is logged first, and `main.tsx` shows its
 * error screen.
 */
export async function boot(options: BootOptions): Promise<BootResult> {
  installWindowErrorLogging();
  const db = getDb();
  registerDiagnosticsSink(db);
  // `log` sanitizes its input: the boundaries pass an area, a code and the error's name, never its message. `name` is a
  // sensitive log key (a food or user name elsewhere), so the boundary's error class name is logged as `error`.
  setDiagnosticsLogger({
    log: (level, area, code, data) => {
      log(level, area, code, data === undefined ? undefined : boundaryData(data));
    },
  });
  let snapshot: BootSnapshot;
  let settings: SettingsCheck;
  try {
    await openDb();
    // Independent: `ensureMeta` writes only `meta`; the other two only read synced stores.
    [, snapshot, settings] = await Promise.all([
      ensureMeta(db),
      fillBootSnapshot(db),
      checkSettings(db),
    ]);
  } catch (err) {
    log('error', 'boot', 'open.failed', { error: errorCode(err) });
    throw err;
  }
  log('info', 'boot', 'ready', { hasSyncedRecords: snapshot.hasSyncedRecords, settings });

  const steps: Step[] = [];
  const { restoreRestTimer, loadCatalog, startSync } = options;
  if (restoreRestTimer !== undefined) {
    steps.push([
      'restTimer',
      async () => {
        const timer = await getMeta(db, 'restTimer');
        if (timer !== undefined && timer !== null) await restoreRestTimer(timer);
      },
    ]);
  }
  if (loadCatalog !== undefined) steps.push(['catalog', loadCatalog]);
  if (startSync !== undefined) steps.push(['sync', () => startSync(options.appVersion)]);
  steps.push(['housekeeping', () => runHousekeeping({ appVersion: options.appVersion }, db)]);
  return { snapshot, ...runIdleSteps(steps, options.idleTimeout ?? 2000) };
}

/** Forgets that the window handlers were installed. For tests. */
export function resetBootForTests(): void {
  windowHandlersInstalled = false;
}
