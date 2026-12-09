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
 * Protocol: the page posts `{ type: 'load' }`; the worker replies with any number of `{ type: 'log', entry }` and
 * then one `{ type: 'done', result }`. `handleCatalogWorkerMessage` runs in-process for tests; the listener is
 * installed only in a dedicated worker scope.
 *
 * It lives in `db/`, not `workers/`, because it runs `db/`'s own loader (ARCHITECTURE §2.1: `workers/` never imports
 * the write path). The loader writes only the local catalog stores and `meta`, never a synced table, the outbox or
 * the HLC clock, so moving it off the main thread changes no ordering the sync engine relies on.
 */
import { runCatalogLoad, type CatalogLoadOptions, type CatalogLoadResult } from './catalog.ts';
import { setLogSink, type LogEntry } from '../lib/log.ts';

export interface CatalogWorkerRequest {
  readonly type: 'load';
}

export type CatalogWorkerReply =
  | { readonly type: 'log'; readonly entry: LogEntry }
  | { readonly type: 'done'; readonly result: CatalogLoadResult };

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
 * Handles one message from the page. A `load` request runs the catalog load, relaying its log lines, and posts
 * `done` with the result; it resolves after posting. Any other message is ignored and resolves null at once.
 * `options` are for tests (a fake-indexeddb database, a fixtures fetch).
 */
export async function handleCatalogWorkerMessage(
  data: unknown,
  post: (reply: CatalogWorkerReply) => void,
  options: CatalogLoadOptions = {},
): Promise<CatalogLoadResult | null> {
  if (!isLoadRequest(data)) return null;
  setLogSink((entry) => {
    post({ type: 'log', entry });
  });
  const result = await runCatalogLoad({ pause: yieldToEventLoop, ...options });
  post({ type: 'done', result });
  return result;
}

function isDedicatedWorkerScope(): boolean {
  const scope = globalThis as {
    WorkerGlobalScope?: unknown;
    importScripts?: unknown;
    document?: unknown;
  };
  return (
    typeof scope.WorkerGlobalScope === 'function' &&
    typeof scope.importScripts === 'function' &&
    scope.document === undefined
  );
}

if (isDedicatedWorkerScope()) {
  const scope = globalThis as unknown as {
    postMessage(message: CatalogWorkerReply): void;
    addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  };
  scope.addEventListener('message', (event) => {
    void handleCatalogWorkerMessage(event.data, (reply) => {
      scope.postMessage(reply);
    });
  });
}
