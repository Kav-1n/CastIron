/**
 * The catalog worker (PERF-K99, ARCHITECTURE §3.2, §11). Runs the whole catalog load off the main thread: the fetches,
 * the SHA-256 digests, the JSON parse, the bundle validation, the chunked writes, the delete pass, the `meta` swap and
 * the `castiron-data` message all happen here, under the same `castiron-catalog` Web Lock as an in-process load.
 *
 * The page learns of the writes the way another tab would: Dexie relays every committed transaction on its
 * `x-storagemutated-1` BroadcastChannel, so the page's live queries (`meta.catalog`, `meta.tableVersions`) refresh, and
 * `bumpLocalStores` posts `castiron-data` for the search worker. The worker has no log sink of its own, so it relays
 * each log line to the page, which records it in the diagnostics log.
 *
 * Protocol (`catalogWorker.ts` is the other side):
 * - `{ type: 'ready' }` once, right after the message listener is attached (the K34 handshake: a worker whose script
 *   never ran never says it, and the page gives up on it).
 * - The page posts `{ type: 'load' }`. The worker answers with `{ type: 'heartbeat' }` every `HEARTBEAT_MS` while
 *   the load runs (also while it waits for another tab's Web Lock or a slow download), any number of
 *   `{ type: 'log', entry }`, and then exactly one of:
 *   - `{ type: 'done', result }`: the load's result; `failed` is a data or network failure and is final;
 *   - `{ type: 'unavailable', missing }`: this worker scope lacks an API the load needs, so the page runs it;
 *   - `{ type: 'error', error }`: the handler threw, so the page runs the load itself.
 *
 * `handleCatalogWorkerMessage` runs in-process for tests; the listener is installed only in a dedicated worker scope.
 *
 * It lives in `db/`, not `workers/`, because it runs `db/`'s own loader (ARCHITECTURE §2.1: `workers/` never imports
 * the write path). The loader writes only the local catalog stores and `meta`, never a synced table, the outbox or
 * the HLC clock, so moving it off the main thread changes no ordering the sync engine relies on.
 */
import { runCatalogLoad, type CatalogLoadOptions, type CatalogLoadResult } from './catalog.ts';
import { errorCode, setLogSink, type LogEntry } from '../lib/log.ts';

export interface CatalogWorkerRequest {
  readonly type: 'load';
  readonly verifyCounts?: boolean;
}

export type CatalogWorkerReply =
  | { readonly type: 'ready' }
  | { readonly type: 'heartbeat' }
  | { readonly type: 'log'; readonly entry: LogEntry }
  | { readonly type: 'done'; readonly result: CatalogLoadResult }
  | { readonly type: 'unavailable'; readonly missing: string }
  | { readonly type: 'error'; readonly error: string };

/**
 * How often a running load tells the page it is alive. The page's watchdog (`catalogWorker.ts`) allows several
 * missed beats, so only a dead or wedged worker is dropped.
 */
export const HEARTBEAT_MS = 5_000;

export interface CatalogWorkerHandlerOptions {
  /** Load options, for tests (a fake-indexeddb database, a fixtures fetch). */
  readonly load?: CatalogLoadOptions;
  readonly heartbeatMs?: number;
  /** The scope whose APIs are checked before a load; the worker's own global scope by default. */
  readonly scope?: unknown;
}

/** Yields to the worker's event loop between write transactions. Nothing here paints, so no idle wait is needed. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function isLoadRequest(value: unknown): value is CatalogWorkerRequest {
  return (
    typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'load'
  );
}

/**
 * The APIs the load needs that `scope` lacks, joined with `+` (a diagnostics-safe code); empty when all are there.
 * The load needs IndexedDB for the writes and SubtleCrypto for the bundle digests. It also needs the Web Lock API
 * here: an in-process load runs unlocked only where the page has no locks at all, but a worker without them could
 * overlap a locked load in another tab, so a worker without locks hands the load back to the page.
 */
export function missingWorkerApis(scope: unknown = globalThis): string {
  const s = (scope ?? {}) as {
    indexedDB?: unknown;
    crypto?: { subtle?: { digest?: unknown } };
    navigator?: { locks?: { request?: unknown } };
  };
  const missing: string[] = [];
  if (typeof s.indexedDB !== 'object' || s.indexedDB === null) missing.push('indexedDB');
  if (typeof s.crypto?.subtle?.digest !== 'function') missing.push('crypto.subtle');
  if (typeof s.navigator?.locks?.request !== 'function') missing.push('navigator.locks');
  return missing.join('+');
}

/**
 * Handles one message from the page. A `load` request checks the scope's APIs, runs the catalog load while posting
 * heartbeats and relaying its log lines, and posts one final reply (`done`, `unavailable` or `error`). It resolves
 * with the load's result after posting, or null when there was none. Any other message is ignored.
 */
export async function handleCatalogWorkerMessage(
  data: unknown,
  post: (reply: CatalogWorkerReply) => void,
  options: CatalogWorkerHandlerOptions = {},
): Promise<CatalogLoadResult | null> {
  if (!isLoadRequest(data)) return null;
  const missing = missingWorkerApis(options.scope);
  if (missing !== '') {
    post({ type: 'unavailable', missing });
    return null;
  }
  const beat = setInterval(() => {
    post({ type: 'heartbeat' });
  }, options.heartbeatMs ?? HEARTBEAT_MS);
  try {
    setLogSink((entry) => {
      post({ type: 'log', entry });
    });
    const result = await runCatalogLoad({
      pause: yieldToEventLoop,
      ...options.load,
      verifyCounts: data.verifyCounts === true,
    });
    post({ type: 'done', result });
    return result;
  } catch (err) {
    post({ type: 'error', error: errorCode(err) });
    return null;
  } finally {
    clearInterval(beat);
  }
}

// Install only inside a dedicated worker; importing this module elsewhere (tests) has no side effects. Like
// crypto.worker.ts, it checks the scope class itself rather than `importScripts`, which a module worker may lack.
const workerScope = (globalThis as { WorkerGlobalScope?: abstract new () => unknown })
  .WorkerGlobalScope;
if (workerScope !== undefined && globalThis instanceof workerScope) {
  const scope = globalThis as unknown as {
    postMessage(message: CatalogWorkerReply): void;
    addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  };
  const post = (reply: CatalogWorkerReply): void => {
    scope.postMessage(reply);
  };
  scope.addEventListener('message', (event) => {
    handleCatalogWorkerMessage(event.data, post).catch((err: unknown) => {
      post({ type: 'error', error: errorCode(err) });
    });
  });
  post({ type: 'ready' });
}
