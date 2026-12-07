/**
 * Opening the database (ARCHITECTURE §3.2): one lazily created handle per context, `blocked`/`versionchange`
 * handling, and the per-install `meta.nodeId` and `meta.clock` (§4.5).
 *
 * The data layer never reloads the page itself. It emits typed events; the shell shows "Close other Castiron windows
 * to finish updating." for `blocked` and a reload banner for `versionchange`.
 */
import { initialClock, NODE_ID_RE, withNodeId } from '@castiron/core/sync';
import { log } from '../lib/log.ts';
import { createDb, type CastironDb } from './schema.ts';
import { getMeta, setMeta } from './meta.ts';

/**
 * - `blocked`: this tab's open waits for another tab, on an older version, to close.
 * - `versionchange`: another tab upgraded or deleted the database; this tab closed its connection and must reload.
 *   `deleted` is true for a delete (for example "Sign out and remove data" in another tab).
 * - `ready`: the database is open.
 */
export type DbEvent =
  | { readonly type: 'blocked' }
  | { readonly type: 'versionchange'; readonly deleted: boolean }
  | { readonly type: 'ready' };

type Listener = (event: DbEvent) => void;

const listeners = new Set<Listener>();
let instance: CastironDb | null = null;
let lastEvent: DbEvent | null = null;

function emit(event: DbEvent): void {
  lastEvent = event;
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch {
      // A failing listener must not stop the others.
    }
  }
}

/** Subscribes to database events. Returns the unsubscribe function. */
export function onDbEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The last event emitted (the shell reads it on mount, in case the event fired before it subscribed). */
export function lastDbEvent(): DbEvent | null {
  return lastEvent;
}

function attach(db: CastironDb): void {
  db.on('blocked', () => {
    log('warn', 'db', 'open.blocked');
    emit({ type: 'blocked' });
  });
  // Dexie's own handler (registered first) closes the connection so the other tab's upgrade can proceed. This one
  // then disables auto-open, so no later operation silently reopens an outdated schema, and tells the shell.
  db.on('versionchange', (event: IDBVersionChangeEvent) => {
    const deleted = event.newVersion === null || event.newVersion === 0;
    db.close({ disableAutoOpen: true });
    log('warn', 'db', 'versionchange', { deleted });
    emit({ type: 'versionchange', deleted });
    return false;
  });
}

/** The context's database handle, created on first use (Dexie opens it on the first operation). */
export function getDb(): CastironDb {
  if (instance === null) {
    instance = createDb();
    attach(instance);
  }
  return instance;
}

/** Opens the database and emits `ready`. Rejects when IndexedDB is unavailable or the open fails. */
export async function openDb(): Promise<CastironDb> {
  const db = getDb();
  if (!db.isOpen()) await db.open();
  emit({ type: 'ready' });
  return db;
}

/**
 * Closes and forgets the handle, so the next {@link getDb} creates a fresh one. For account deletion and tests.
 */
export function closeDb(): void {
  instance?.close();
  instance = null;
  lastEvent = null;
}

/** A new random node id: 8 random bytes as 16 lowercase hex digits (§4.5). */
export function newNodeId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Creates `meta.nodeId` and `meta.clock` when missing, in one read-write transaction, and returns them. Idempotent:
 * an existing node id is never replaced. A stored clock on another node id (it can't normally happen) is moved to
 * this node id, keeping its time.
 */
export async function ensureMeta(
  db: CastironDb = getDb(),
): Promise<{ nodeId: string; clock: string }> {
  return db.transaction('rw', db.meta, async () => {
    let nodeId = await getMeta(db, 'nodeId');
    if (nodeId === undefined || !NODE_ID_RE.test(nodeId)) {
      nodeId = newNodeId();
      await setMeta(db, 'nodeId', nodeId);
    }
    let clock = await getMeta(db, 'clock');
    if (clock === undefined) {
      clock = initialClock(nodeId);
      await setMeta(db, 'clock', clock);
    } else if (!clock.endsWith(nodeId)) {
      clock = withNodeId(clock, nodeId);
      await setMeta(db, 'clock', clock);
    }
    return { nodeId, clock };
  });
}
