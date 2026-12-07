/**
 * The public sync API (B4b deliverable 6). Everything else in `sync/` is internal.
 *
 * Only this file, `status.ts` and `lifecycle.ts` are in the initial bundle. The account operations load
 * `account.ts` (and with it the crypto worker client) on first call, and the lifecycle loads the engine only when a
 * signed-in identity with a stored key exists, so a local-only visit never downloads either.
 */
import type * as Account from './account.ts';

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
  SYNC_STATES,
  getSyncStatus,
  resetSyncStatusForTests,
  setSyncStatus,
  subscribeSyncStatus,
  useSyncStatus,
  type SyncState,
  type SyncStatus,
} from './status.ts';

// Engine start/stop and Sync now.
export { startSync, stopSync, syncNow } from './lifecycle.ts';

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
