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
import { errorCode, log } from '../lib/log.ts';
import type * as Account from './account.ts';
import type { AccountResult } from './account.ts';
import type * as Lifecycle from './lifecycle.ts';
import { importDepsFirst } from './shared.ts';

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

/** Logs a lazy sync module that failed to load; the error's name only (`lib/log.ts`). */
function logLoadFailure(code: 'account.loadFailed' | 'lifecycle.loadFailed', err: unknown): void {
  log('error', 'sync', code, { error: errorCode(err) });
}

/*
 * The lazy loaders call `import()` on every call and keep no promise, so a rejected load is never cached here: the
 * next call asks the browser again. Their dependencies load first, each by its own `import()` (`importDepsFirst`),
 * because WebKit keeps a failed static dependency until a reload. A load failure is logged and rethrown; the account
 * wrappers below turn it into a result, so no caller is left with a rejected promise it does not handle.
 */
function lifecycle(): Promise<typeof Lifecycle> {
  return importDepsFirst('__SYNC_DEPS_lifecycle__', () => import('./lifecycle.ts')).catch(
    (err: unknown) => {
      logLoadFailure('lifecycle.loadFailed', err);
      throw err;
    },
  );
}

/**
 * Rejects when `lifecycle.ts` cannot load, as before: Diagnostics shows its own message. Signed in, the boot step has
 * already loaded the module, so a later call does not fetch it again.
 */
export const stopSync: typeof Lifecycle.stopSync = async () => (await lifecycle()).stopSync();
export const syncNow: typeof Lifecycle.syncNow = async () => (await lifecycle()).syncNow();

export { normalizeRecoveryKey } from '../db/keys.ts';

function account(): Promise<typeof Account> {
  return importDepsFirst('__SYNC_DEPS_account__', () => import('./account.ts')).catch(
    (err: unknown) => {
      logLoadFailure('account.loadFailed', err);
      throw err;
    },
  );
}

/**
 * Runs an account operation, or resolves as a failure when `account.ts` cannot load: `offline` when the browser is
 * offline, else `server` (the app could not reach what it needed). Only the load is caught; an error the operation
 * itself throws still rejects, as before.
 */
async function withAccount<T extends object>(
  run: (mod: typeof Account) => Promise<AccountResult<T>>,
): Promise<AccountResult<T>> {
  let mod: typeof Account;
  try {
    mod = await account();
  } catch {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    return { ok: false, error: offline ? 'offline' : 'server' };
  }
  return run(mod);
}

export const createAccount: typeof Account.createAccount = (...args) =>
  withAccount((mod) => mod.createAccount(...args));
export const signIn: typeof Account.signIn = (...args) => withAccount((mod) => mod.signIn(...args));
export const signOut: typeof Account.signOut = (...args) =>
  withAccount((mod) => mod.signOut(...args));
export const recover: typeof Account.recover = (...args) =>
  withAccount((mod) => mod.recover(...args));
export const verifyRecoveryKit: typeof Account.verifyRecoveryKit = (...args) =>
  withAccount((mod) => mod.verifyRecoveryKit(...args));
export const changePassphrase: typeof Account.changePassphrase = (...args) =>
  withAccount((mod) => mod.changePassphrase(...args));
export const rotateRecoveryKit: typeof Account.rotateRecoveryKit = (...args) =>
  withAccount((mod) => mod.rotateRecoveryKit(...args));
export const resetAccount: typeof Account.resetAccount = (...args) =>
  withAccount((mod) => mod.resetAccount(...args));
export const deleteAccount: typeof Account.deleteAccount = (...args) =>
  withAccount((mod) => mod.deleteAccount(...args));
export const checkAccountPassphrase: typeof Account.checkAccountPassphrase = (...args) =>
  withAccount((mod) => mod.checkAccountPassphrase(...args));
export const listSessions: typeof Account.listSessions = (...args) =>
  withAccount((mod) => mod.listSessions(...args));
export const revokeSession: typeof Account.revokeSession = (...args) =>
  withAccount((mod) => mod.revokeSession(...args));
export const fetchAccountSummary: typeof Account.fetchAccountSummary = (...args) =>
  withAccount((mod) => mod.fetchAccountSummary(...args));

/**
 * The live passphrase hint. When `account.ts` cannot load it shows no hint rather than a wrong one: the same rules run
 * again inside every operation that takes a new passphrase, and those cannot run without the module either.
 */
export const checkPassphrase: typeof Account.checkPassphrase = async (...args) => {
  let mod: typeof Account;
  try {
    mod = await account();
  } catch {
    return { ok: true };
  }
  return mod.checkPassphrase(...args);
};

/** These two reject when `account.ts` cannot load; their callers catch it. */
export const generatePassphrase: typeof Account.generatePassphrase = async (...args) =>
  (await account()).generatePassphrase(...args);
export const benchmarkKdf: typeof Account.benchmarkKdf = async (...args) =>
  (await account()).benchmarkKdf(...args);
