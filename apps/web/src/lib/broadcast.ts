/**
 * Typed `BroadcastChannel` helpers (ARCHITECTURE §3.1, §5.2).
 *
 * - `castiron-sync`: `{type: 'dirty'}` after a local write that has an outbox row, and sync status updates.
 * - `castiron-data`: `{type: 'tables', tables}` after every committed write, so other contexts (tabs, the search
 *   worker) refresh their caches.
 * - `castiron-device`: `{type: 'sessionWipe', source?}` after removing this device's data, so other open tabs clear
 *   their per-tab `sessionStorage` keys and in-memory owners.
 *
 * A `BroadcastChannel` does not deliver to itself, so same-context listeners rely on Dexie's `liveQuery` (and
 * `castiron-device` carries a per-tab `source` token so a tab's subscriber ignores its own sender). Every helper is a
 * no-op when the API is missing. Incoming messages are validated; malformed ones are ignored.
 */

export const SYNC_CHANNEL = 'castiron-sync';
export const DATA_CHANNEL = 'castiron-data';
export const DEVICE_CHANNEL = 'castiron-device';

/** Messages on `castiron-sync`. `status` carries a short code such as `idle`, `pushing` or `offline`. */
export type SyncMessage =
  { readonly type: 'dirty' } | { readonly type: 'status'; readonly status: string };

/** Messages on `castiron-data`. `tables` lists table or store names whose `meta.tableVersions` was bumped. */
export interface DataMessage {
  readonly type: 'tables';
  readonly tables: readonly string[];
}

/**
 * Messages on `castiron-device`. `sessionWipe` tells other open tabs to clear their per-tab session data after a
 * device wipe; `source` optionally identifies the sending tab so it ignores its own echo.
 */
export interface DeviceMessage {
  readonly type: 'sessionWipe';
  readonly source?: string;
}

const NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

export function isSyncMessage(value: unknown): value is SyncMessage {
  if (typeof value !== 'object' || value === null) return false;
  const msg = value as { type?: unknown; status?: unknown };
  if (msg.type === 'dirty') return true;
  return msg.type === 'status' && typeof msg.status === 'string' && NAME_RE.test(msg.status);
}

export function isDataMessage(value: unknown): value is DataMessage {
  if (typeof value !== 'object' || value === null) return false;
  const msg = value as { type?: unknown; tables?: unknown };
  return (
    msg.type === 'tables' &&
    Array.isArray(msg.tables) &&
    msg.tables.length <= 64 &&
    msg.tables.every((t) => typeof t === 'string' && NAME_RE.test(t))
  );
}

export function isDeviceMessage(value: unknown): value is DeviceMessage {
  if (typeof value !== 'object' || value === null) return false;
  const msg = value as { type?: unknown; source?: unknown };
  if (msg.type !== 'sessionWipe') return false;
  return msg.source === undefined || (typeof msg.source === 'string' && NAME_RE.test(msg.source));
}

function hasBroadcastChannel(): boolean {
  return typeof BroadcastChannel === 'function';
}

/** One sending channel per name, opened lazily and kept for the life of the context. */
const senders = new Map<string, BroadcastChannel>();

function sender(name: string): BroadcastChannel | null {
  if (!hasBroadcastChannel()) return null;
  let channel = senders.get(name);
  if (channel === undefined) {
    channel = new BroadcastChannel(name);
    senders.set(name, channel);
  }
  return channel;
}

function post(name: string, message: SyncMessage | DataMessage | DeviceMessage): void {
  try {
    sender(name)?.postMessage(message);
  } catch {
    // A closed or unavailable channel must never fail a write.
  }
}

export function postSync(message: SyncMessage): void {
  post(SYNC_CHANNEL, message);
}

export function postData(message: DataMessage): void {
  post(DATA_CHANNEL, message);
}

export function postDevice(message: DeviceMessage): void {
  post(DEVICE_CHANNEL, message);
}

function subscribe<M>(
  name: string,
  guard: (value: unknown) => value is M,
  listener: (message: M) => void,
): () => void {
  if (!hasBroadcastChannel()) return () => undefined;
  const channel = new BroadcastChannel(name);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    if (guard(event.data)) listener(event.data);
  };
  return () => {
    channel.onmessage = null;
    channel.close();
  };
}

/** Listens on `castiron-sync`. Returns the unsubscribe function. */
export function subscribeSync(listener: (message: SyncMessage) => void): () => void {
  return subscribe(SYNC_CHANNEL, isSyncMessage, listener);
}

/** Listens on `castiron-data`. Returns the unsubscribe function. */
export function subscribeData(listener: (message: DataMessage) => void): () => void {
  return subscribe(DATA_CHANNEL, isDataMessage, listener);
}

/** Listens on `castiron-device`. Returns the unsubscribe function. */
export function subscribeDevice(listener: (message: DeviceMessage) => void): () => void {
  return subscribe(DEVICE_CHANNEL, isDeviceMessage, listener);
}

/** Closes the sending channels (tests, account deletion). */
export function closeChannels(): void {
  for (const channel of senders.values()) channel.close();
  senders.clear();
}
