/**
 * The public sync API (B4b deliverable 6). Everything else in `sync/` is internal.
 *
 * Today imports this file, so it is in the initial route with what it imports statically: `status.ts` (the hook),
 * `start.ts` (the boot step) and `shared.ts` (the status store, client version and boot state). Keep it that way:
 * everything else loads on demand. The lazy lifecycle and engine import `shared.ts`, never `status.ts` (React) or
 * `start.ts`, so they share no other sync module with the initial route. The account
 * operations load `account.ts` (and with it the crypto worker client) on first call. The boot step loads
 * `lifecycle.ts` (with `state.ts`, `db/keys.ts` and `statusShare.ts`) only when an identity row exists or an account
 * notice arrives, and the lifecycle loads the engine only when that identity is signed in with a stored key, so a
 * local-only visit downloads none of them. The account wrappers and `normalizeRecoveryKey` are tree-shaken from the
 * entry chunk while no code uses them; a lazy route that imports them from here would pull them (and `db/keys.ts`)
 * into it, so import those through the wrappers only.
 */
import type * as Account from './account.ts';
import type * as Lifecycle from './lifecycle.ts';

export type { ErrorCode } from '@castiron/core/sync';
export type { PassphraseCheck, PassphraseReason } from '../workers/crypto.worker.ts';
export type {
  AccountErrorCode,
  AccountFailure,
  AccountResult,
  AccountSession,
  AccountSummary,
  DataChoice,
  DataChoiceReason,
  SignInChoices,
} from './account.ts';

// Status (§7.6). The U1 exports stay for the shell, Today and More.
export {
  DEFAULT_SYNC_STATUS,
  SYNC_ATTENTION_CODES,
  SYNC_STATES,
  getSyncStatus,
  resetSyncStatusForTests,
  setSyncStatus,
  subscribeSyncStatus,
  useSyncStatus,
  type SyncAttentionCode,
  type SyncState,
  type SyncStatus,
} from './status.ts';

// Engine start/stop and Sync now.
export { startSync } from './start.ts';

function lifecycle(): Promise<typeof Lifecycle> {
  return import('./lifecycle.ts');
}

export const stopSync: typeof Lifecycle.stopSync = async () => (await lifecycle()).stopSync();
export const syncNow: typeof Lifecycle.syncNow = async () => (await lifecycle()).syncNow();

export { normalizeRecoveryKey } from '../db/keys.ts';

function account(): Promise<typeof Account> {
  return import('./account.ts');
}

export const createAccount: typeof Account.createAccount = async (...args) =>
  (await account()).createAccount(...args);
export const signIn: typeof Account.signIn = async (...args) => (await account()).signIn(...args);
export const signOut: typeof Account.signOut = async (...args) =>
  (await account()).signOut(...args);
export const recover: typeof Account.recover = async (...args) =>
  (await account()).recover(...args);
export const verifyRecoveryKit: typeof Account.verifyRecoveryKit = async (...args) =>
  (await account()).verifyRecoveryKit(...args);
export const changePassphrase: typeof Account.changePassphrase = async (...args) =>
  (await account()).changePassphrase(...args);
export const rotateRecoveryKit: typeof Account.rotateRecoveryKit = async (...args) =>
  (await account()).rotateRecoveryKit(...args);
export const resetAccount: typeof Account.resetAccount = async (...args) =>
  (await account()).resetAccount(...args);
export const deleteAccount: typeof Account.deleteAccount = async (...args) =>
  (await account()).deleteAccount(...args);
export const checkAccountPassphrase: typeof Account.checkAccountPassphrase = async (...args) =>
  (await account()).checkAccountPassphrase(...args);
export const listSessions: typeof Account.listSessions = async (...args) =>
  (await account()).listSessions(...args);
export const revokeSession: typeof Account.revokeSession = async (...args) =>
  (await account()).revokeSession(...args);
export const fetchAccountSummary: typeof Account.fetchAccountSummary = async (...args) =>
  (await account()).fetchAccountSummary(...args);
export const checkPassphrase: typeof Account.checkPassphrase = async (...args) =>
  (await account()).checkPassphrase(...args);
export const generatePassphrase: typeof Account.generatePassphrase = async (...args) =>
  (await account()).generatePassphrase(...args);
export const benchmarkKdf: typeof Account.benchmarkKdf = async (...args) =>
  (await account()).benchmarkKdf(...args);
