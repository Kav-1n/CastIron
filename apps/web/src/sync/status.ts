import { useSyncExternalStore } from 'react';
import {
  DEFAULT_SYNC_STATUS,
  getSyncStatus,
  subscribeSyncStatus,
  type SyncStatus,
} from './shared.ts';

/**
 * Sync status shared by the shell (`SyncBadge`, More hub) and the sync engine (B4b), ARCH §7.6: the store (in
 * `shared.ts`, which the engine and lifecycle import) plus the React hook. Shell, More and Today import this module;
 * it is in the initial route and holds nothing else.
 */
export { SYNC_ATTENTION_CODES, type SyncAttentionCode } from './attention.ts';
export {
  DEFAULT_SYNC_STATUS,
  SYNC_STATES,
  getSyncStatus,
  resetSyncStatusForTests,
  setSyncStatus,
  subscribeSyncStatus,
  type SyncState,
  type SyncStatus,
} from './shared.ts';

/** Reactive hook returning the current sync status (ARCH §7.6). */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus, () => DEFAULT_SYNC_STATUS);
}
