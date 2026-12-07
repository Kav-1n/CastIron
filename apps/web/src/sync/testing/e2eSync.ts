/**
 * The browser entry of the Playwright sync helper (`e2e/support/sync-harness.ts`). The helper bundles this file on
 * demand as ES modules (exposed as the global `castironSync`) and serves it, with a crypto worker built from the real
 * `workers/crypto.worker.ts`, on a routed same-origin page under `/__e2e/`, so nothing here ships in the app bundle
 * and the app CSP is unchanged.
 *
 * It does only what B8's account and Diagnostics screens will do, through the public `@/sync` API: create an
 * account, sign in with Merge, sign out removing the data, and run the Argon2id benchmark (§19 #3). Every step stops
 * this page's copy of the engine before it resolves, so the only engine that ever syncs is the app's own, started by
 * boot after the test navigates to the app.
 *
 * Test-only. Never imported by production code (nothing outside `e2e/` imports `sync/testing/`).
 */
import {
  benchmarkKdf,
  createAccount,
  signIn,
  signOut,
  stopSync,
  type AccountResult,
} from '../index.ts';
import { setClientVersion } from '../version.ts';

/** A serializable account result: the failure code, or what the step returned. */
export type HarnessResult<T extends object = object> = AccountResult<T>;

/** Runs `step` with the client version set, then stops this page's engine (see the module comment). */
async function run<T>(appVersion: string, step: () => Promise<T>): Promise<T> {
  setClientVersion(appVersion);
  try {
    return await step();
  } finally {
    await stopSync();
  }
}

/** Create account (§5.3 row 1). Returns the recovery key. */
export function createAccountStep(
  appVersion: string,
  username: string,
  passphrase: string,
  deviceName: string,
): Promise<HarnessResult<{ recoveryKey: string }>> {
  return run(appVersion, () => createAccount(username, passphrase, deviceName));
}

/** Sign in, answering Merge if this device's data needs a choice (§5.3 rows 2–5). */
export function signInMergeStep(
  appVersion: string,
  username: string,
  passphrase: string,
  deviceName: string,
): Promise<HarnessResult> {
  return run(appVersion, () =>
    signIn(username, passphrase, deviceName, {
      chooseData: () => 'merge',
      keepPhotos: () => true,
    }),
  );
}

/** Sign out and remove this device's data (§5.3 row 7). */
export function signOutRemoveDataStep(
  appVersion: string,
): Promise<HarnessResult<{ serverSignedOut: boolean }>> {
  return run(appVersion, () => signOut({ removeData: true }));
}

/** One run of the real Argon2id parameters in the crypto worker, in milliseconds (§19 #3, B8's Diagnostics). */
export function benchmarkKdfStep(appVersion: string): Promise<number> {
  return run(appVersion, () => benchmarkKdf());
}
