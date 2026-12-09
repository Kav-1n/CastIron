/**
 * The account transitions of ARCHITECTURE §5.3 and the account endpoints of §8.2, as an API for B8's screens.
 *
 * Loaded lazily (through `index.ts`), so it may import the crypto client. Every operation returns a typed result and
 * never throws for an expected failure (offline, wrong secret, rate limit, server error). Prompts are callbacks the
 * caller passes in; nothing here opens a dialog. Usernames, passphrases, recovery keys and key material are never
 * logged; credential failures are uniform (`credentials`), so the UI cannot tell an unknown user from a wrong
 * passphrase.
 *
 * Operations that change the identity or keys pause the engine (`lifecycle.ts`) while they mutate, then resume it,
 * which restarts it for the new identity in this tab and tells the other tabs to re-evaluate. The Merge flow itself
 * runs in the engine's first sync (`firstSyncPending`, `merge.ts`), so a crash or a closed tab in the middle of it
 * resumes on the next start instead of leaving half-merged data.
 */
import { resetConfirmation } from '@castiron/core/sync';
import { checkUsername, normalizeUsername } from '@castiron/core/text';
import { deleteDatabase, enqueueAllSynced, wipeSyncedStores } from '../db/account.ts';
import { clearKeys } from '../db/keys.ts';
import { getDb } from '../db/open.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb, type SyncIdentity } from '../db/schema.ts';
import { postSync } from '../lib/broadcast.ts';
import { log } from '../lib/log.ts';
import type { CryptoFailure, PassphraseCheck, PassphraseReason } from '../workers/crypto.worker.ts';
import { getCrypto, terminateCrypto, type CryptoClient } from './crypto-client.ts';
import { DELETING_STATUS, pauseSync, releaseSyncHold, resumeSync, stopSync } from './lifecycle.ts';
import {
  clearTransitionState,
  getIdentity,
  setCursor,
  setFlag,
  setIdentity,
  STATE,
} from './state.ts';
import {
  createTransport,
  isUnauthorized,
  type Transport,
  type TransportError,
} from './transport.ts';

// --- Results -----------------------------------------------------------------------------------------------------

/** Why an account operation failed. The UI maps each to its copy. */
export type AccountErrorCode =
  /** No network, or the server could not be reached. Local data is unaffected. */
  | 'offline'
  /** Username or passphrase is incorrect (uniform: never says which). */
  | 'credentials'
  /** Too many attempts; `retryAfterSec` says when to try again (null when the server gave no time). */
  | 'rateLimited'
  | 'usernameTaken'
  | 'signupClosed'
  /**
   * The server refused the request for this session (403 `forbidden`), for example a cross-origin request or a
   * session the server will not use for this action. Not a wrong secret and not retryable by waiting.
   */
  | 'forbidden'
  /** The username breaks `checkUsername` (`@castiron/core/text`), checked before any request. */
  | 'invalidUsername'
  /** The server refused the request as malformed (for example an over-long device name). */
  | 'invalidInput'
  /** The request body exceeded the server's size limit (413 `payload_too_large`). */
  | 'payloadTooLarge'
  /** The new passphrase breaks a rule; `reason` says which. */
  | 'weakPassphrase'
  /** The server needs a newer app version. */
  | 'updateRequired'
  /** A server error or a response this client could not read. */
  | 'server'
  /** The caller's prompt answered Cancel. Nothing changed. */
  | 'cancelled'
  /** The recovery key does not match this account (or is not a valid key). */
  | 'wrongKey'
  /** The reset confirmation text is not exactly `RESET <username>`. */
  | 'confirmMismatch'
  /** The operation needs a signed-in account (or the session expired). */
  | 'notSignedIn'
  /** Sign out first: this device is signed in to an account. */
  | 'alreadySignedIn'
  /** The session to revoke no longer exists. */
  | 'notFound'
  /** A prompt took longer than 10 minutes and the prepared key material expired; start again. */
  | 'expired';

export type AccountFailure =
  | {
      readonly ok: false;
      readonly error: Exclude<AccountErrorCode, 'rateLimited' | 'weakPassphrase'>;
    }
  | { readonly ok: false; readonly error: 'rateLimited'; readonly retryAfterSec: number | null }
  | { readonly ok: false; readonly error: 'weakPassphrase'; readonly reason: PassphraseReason };

export type AccountResult<T extends object = object> = ({ readonly ok: true } & T) | AccountFailure;

// --- Prompts -----------------------------------------------------------------------------------------------------

/**
 * Why the sign-in asks what to do with this device's data (§5.3): it has local data and no account yet, it holds
 * another account's data, or the same account was reset elsewhere (its key generation changed).
 */
export type DataChoiceReason = 'localData' | 'differentAccount' | 'accountReset';

/** `merge`: combine this device's data into the account. `replace`: use the account's data only. */
export type DataChoice = 'merge' | 'replace' | 'cancel';

export interface SignInChoices {
  /** Asked only when this device has data the account does not know about; never for a plain re-sign-in. */
  readonly chooseData: (reason: DataChoiceReason) => DataChoice | Promise<DataChoice>;
  /** Asked after `replace`: keep the local progress photos (they never sync)? */
  readonly keepPhotos: () => boolean | Promise<boolean>;
}

// --- Dependencies --------------------------------------------------------------------------------------------------

export interface AccountDeps {
  readonly db: () => CastironDb;
  readonly transport: Transport;
  readonly crypto: () => CryptoClient;
}

let defaultDeps: AccountDeps | null = null;
let override: Partial<AccountDeps> | null = null;

function deps(): AccountDeps {
  defaultDeps ??= { db: getDb, transport: createTransport(), crypto: getCrypto };
  return override === null ? defaultDeps : { ...defaultDeps, ...override };
}

/** Test seam: replaces the database, transport or crypto client (`null` restores them). */
export function setAccountDepsForTests(next: Partial<AccountDeps> | null): void {
  override = next;
}

/** One account operation at a time, so two taps cannot interleave two transitions. */
let chain: Promise<unknown> = Promise.resolve();

function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const run = chain.then(operation, operation);
  chain = run.catch(() => undefined);
  return run;
}

/** Runs `mutate` with the engine paused, and resumes it afterwards whatever happens. */
async function paused<T>(mutate: () => Promise<T>): Promise<T> {
  await pauseSync();
  try {
    return await mutate();
  } finally {
    await resumeSync();
  }
}

// --- Error mapping -------------------------------------------------------------------------------------------------

type On401 = 'credentials' | 'notSignedIn' | 'wrongKey' | 'expired';

function fail(error: Exclude<AccountErrorCode, 'rateLimited' | 'weakPassphrase'>): AccountFailure {
  return { ok: false, error };
}

/**
 * Maps a transport failure. `on401` says what a 401 means on this route. A 401 is read by status, schema-valid or not,
 * and never by its order against other errors; a 403 is a refused request, not a wrong secret.
 */
function fromTransport(err: TransportError, on401: On401): AccountFailure {
  if (err.kind === 'offline') return fail('offline');
  // Aborted on purpose (the screen closed, or sign-out began): nothing changed and nothing is wrong.
  if (err.kind === 'aborted') return fail('cancelled');
  if (isUnauthorized(err)) return fail(on401);
  if (err.kind === 'invalid') return fail('server');
  switch (err.code) {
    case 'rate_limited':
      return { ok: false, error: 'rateLimited', retryAfterSec: err.retryAfterSec };
    case 'username_taken':
      return fail('usernameTaken');
    case 'signup_closed':
      return fail('signupClosed');
    case 'forbidden':
      return fail(err.status === 403 ? 'forbidden' : 'server');
    case 'update_required':
      return fail('updateRequired');
    case 'bad_request':
      return fail('invalidInput');
    case 'payload_too_large':
      return fail('payloadTooLarge');
    case 'not_found':
      return fail('notFound');
    default:
      return fail('server');
  }
}

/** Maps a crypto failure. A failed unwrap means the secret was wrong: `credentials` or `wrongKey`. */
function fromCrypto(err: CryptoFailure, onUnwrap: 'credentials' | 'wrongKey'): AccountFailure {
  switch (err.error) {
    case 'weakPassphrase':
      return { ok: false, error: 'weakPassphrase', reason: err.reason };
    case 'unwrapFailed':
      return fail(onUnwrap);
    case 'invalidRecoveryKey':
      return fail('wrongKey');
    case 'expired':
      return fail('expired');
    case 'noKey':
      return fail('notSignedIn');
    case 'invalidKdf':
      // The server sent parameters this client does not support.
      return fail('server');
  }
}

// --- Local transitions ---------------------------------------------------------------------------------------------

/**
 * A failure on a route that needs the session. A 401 there means the session expired or was revoked: this device
 * makes the engine's signed-out transition (§7.4: identity kept but signed out, key and worker material forgotten,
 * outbox and pending batch kept), and the caller gets `notSignedIn`.
 */
async function fromSessionRoute(err: TransportError): Promise<AccountFailure> {
  if (isUnauthorized(err)) await expireLocalSession();
  return fromTransport(err, 'notSignedIn');
}

async function expireLocalSession(): Promise<void> {
  const { db: getDbFn, crypto } = deps();
  const db = getDbFn();
  const identity = await getIdentity(db);
  if (identity?.signedIn !== true) return;
  await paused(async () => {
    await setIdentity(db, { ...identity, signedIn: false });
    await clearKeys(db);
    await crypto().forget();
  });
  log('info', 'account', 'session.expired');
}

/** True when any synced store holds a record (live or tombstone). */
async function hasLocalData(db: CastironDb): Promise<boolean> {
  for (const name of SYNCED_TABLES) {
    if ((await syncedTable(db, name).count()) > 0) return true;
  }
  return false;
}

type Plan =
  | { readonly kind: 'resume' }
  /** `fresh`: forget the old account's seqs and cursor first (new device, other user, or reset key). */
  | { readonly kind: 'merge'; readonly fresh: boolean }
  | { readonly kind: 'replace'; readonly keepPhotos: boolean }
  | { readonly kind: 'cancel' };

/** Decides the §5.3 row for signing in as `userId` with key generation `dekGen`, asking the caller when needed. */
async function planSignIn(
  db: CastironDb,
  userId: string,
  dekGen: number,
  choices: SignInChoices,
): Promise<Plan> {
  const identity = await getIdentity(db);
  if (identity?.userId === userId && identity.dekGen === dekGen) return { kind: 'resume' };
  let reason: DataChoiceReason;
  if (identity === null) {
    // Nothing to merge or replace: the Merge flow is a plain first pull.
    if (!(await hasLocalData(db))) return { kind: 'merge', fresh: true };
    reason = 'localData';
  } else {
    reason = identity.userId === userId ? 'accountReset' : 'differentAccount';
  }
  const choice = await choices.chooseData(reason);
  if (choice === 'cancel') return { kind: 'cancel' };
  if (choice === 'merge') return { kind: 'merge', fresh: true };
  return { kind: 'replace', keepPhotos: await choices.keepPhotos() };
}

/** Forgets what the server told this device about the previous account: seqs, cursor, quarantine. */
async function forgetServerState(db: CastironDb): Promise<void> {
  await db.recordSeq.clear();
  await db.foreign.clear();
  await setCursor(db, 0);
}

/** Applies a sign-in plan once the DEK is stored, and writes the signed-in identity last. */
async function applySignIn(db: CastironDb, plan: Plan, identity: SyncIdentity): Promise<void> {
  if (plan.kind === 'replace') {
    await wipeSyncedStores({ keepPhotos: plan.keepPhotos }, db);
  }
  await db.transaction('rw', ['syncState', 'recordSeq', 'foreign'], async () => {
    if (plan.kind === 'replace' || (plan.kind === 'merge' && plan.fresh)) {
      await forgetServerState(db);
    }
    await clearTransitionState(db);
    if (plan.kind === 'merge') await setFlag(db, STATE.firstSyncPending, true);
    if (plan.kind === 'replace') await setFlag(db, STATE.firstSyncPending, false);
    await setIdentity(db, identity);
  });
}

/** Removes every trace of the account and keeps the data as local-only (account deleted, local copy kept). */
async function becomeLocalOnly(db: CastironDb): Promise<void> {
  await db.transaction('rw', ['syncState', 'recordSeq', 'foreign', 'outbox'], async () => {
    await db.syncState.bulkDelete(Object.values(STATE));
    await db.recordSeq.clear();
    await db.foreign.clear();
    await db.outbox.clear();
  });
  await clearKeys(db);
}

/**
 * Deletes the database and device keys (§5.3 "Sign out, remove data"). The engine stays stopped (a sign-in in this
 * tab starts it again); the app should reload next. Other tabs are told to stop first, so no engine there writes while
 * the database goes away. The sync lock taken by `pauseSync` is released only once the database is gone (K52), so no
 * other tab can lead and sync in between. A failed deletion (a throw) keeps it until the caller's `resumeSync`.
 */
async function removeAllData(): Promise<void> {
  await stopSync();
  postSync({ type: 'status', status: DELETING_STATUS });
  terminateCrypto();
  await deleteDatabase();
  releaseSyncHold();
}

async function requireSignedOut(db: CastironDb): Promise<AccountFailure | null> {
  const identity = await getIdentity(db);
  return identity?.signedIn === true ? fail('alreadySignedIn') : null;
}

async function requireSignedIn(db: CastironDb): Promise<SyncIdentity | AccountFailure> {
  const identity = await getIdentity(db);
  return identity?.signedIn === true ? identity : fail('notSignedIn');
}

function isFailure(value: SyncIdentity | AccountFailure): value is AccountFailure {
  return 'ok' in value;
}

// --- Operations ----------------------------------------------------------------------------------------------------

/**
 * Create account (§5.3 row 1, §10): new keys in the worker, registration, the DEK stored, `identity` written, then
 * every synced record on this device (tombstones younger than 90 days included) queued for the first push. Returns
 * the recovery key, which the UI must show once for the user to save; it is never stored.
 */
export function createAccount(
  username: string,
  passphrase: string,
  deviceName: string,
): Promise<AccountResult<{ recoveryKey: string }>> {
  return exclusive(async () => {
    const { db: getDbFn, transport, crypto } = deps();
    const db = getDbFn();
    const signedIn = await requireSignedOut(db);
    if (signedIn !== null) return signedIn;
    const checked = checkUsername(username);
    if (!checked.ok) return fail('invalidUsername');
    const name = checked.username;
    const prepared = await crypto().prepareSignup(name, passphrase);
    if (!prepared.ok) return fromCrypto(prepared, 'credentials');
    const registered = await transport.register({ username: name, ...prepared.body, deviceName });
    if (!registered.ok) {
      await crypto().release(prepared.handle);
      return fromTransport(registered, 'credentials');
    }
    const { userId, dekGen } = registered.value;
    return paused(async () => {
      const committed = await crypto().commitSignup(prepared.handle, userId);
      if (!committed.ok) return fromCrypto(committed, 'credentials');
      await db.transaction('rw', ['syncState', 'recordSeq', 'foreign'], async () => {
        await forgetServerState(db);
        await clearTransitionState(db);
        await setFlag(db, STATE.firstSyncPending, false);
        await setIdentity(db, { userId, username: name, dekGen, deviceName, signedIn: true });
      });
      await enqueueAllSynced({}, db);
      log('info', 'account', 'create.ok');
      return { ok: true, recoveryKey: prepared.recoveryKey };
    });
  });
}

/**
 * Sign in (§5.3 rows 2–5). Same user and key generation: resume from the cursor without asking. Otherwise
 * `choices.chooseData` decides between Merge (the engine pulls everything, remote singletons win, then this device's
 * records are queued) and Replace (local synced data wiped, `choices.keepPhotos` asked, then a pull). A Cancel signs
 * the new session out again and changes nothing. Resolves once the identity and key are stored; the merge and the
 * first sync run in the engine (watch the sync status). Sign out first when signed in.
 */
export function signIn(
  username: string,
  passphrase: string,
  deviceName: string,
  choices: SignInChoices,
): Promise<AccountResult> {
  return exclusive(async () => {
    const { db: getDbFn, transport, crypto } = deps();
    const db = getDbFn();
    const signedIn = await requireSignedOut(db);
    if (signedIn !== null) return signedIn;
    const name = normalizeUsername(username);
    const pre = await transport.prelogin({ username: name });
    if (!pre.ok) return fromTransport(pre, 'credentials');
    const derived = await crypto().deriveLogin(passphrase, pre.value.salt, pre.value.kdf);
    // Unsupported parameters only come from a damaged or foreign server answer; stay uniform.
    if (!derived.ok) return fail('credentials');
    const login = await transport.login({ username: name, authKey: derived.authKey, deviceName });
    if (!login.ok) {
      await crypto().release(derived.handle);
      return fromTransport(login, 'credentials');
    }
    const { userId, wrappedDekPw, dekGen } = login.value;
    const plan = await planSignIn(db, userId, dekGen, choices);
    if (plan.kind === 'cancel') {
      await crypto().release(derived.handle);
      await transport.logout();
      return fail('cancelled');
    }
    return paused(async () => {
      const completed = await crypto().completeLogin(derived.handle, userId, wrappedDekPw, dekGen);
      if (!completed.ok) {
        await transport.logout();
        return fromCrypto(completed, 'credentials');
      }
      await applySignIn(db, plan, { userId, username: name, dekGen, deviceName, signedIn: true });
      log('info', 'account', 'signIn.ok', { plan: plan.kind });
      return { ok: true };
    });
  });
}

/**
 * Sign out (§5.3 rows 6–7). Keeping data clears the stored key and the worker's pending material and keeps the
 * identity (signed out), cursor, seqs and outbox, so writes keep queueing for the next sign-in. Removing data deletes
 * the whole database and every device key; reload the app afterwards. The local sign-out happens even offline;
 * `serverSignedOut` is false when the server session could not be revoked (it expires on its own).
 *
 * Order matters (K42): sync is stopped, and every request in flight is aborted, before the server session is
 * revoked. Otherwise a sync request could reach the server after the logout and get a 401, and a request still
 * running when the page navigates away is cancelled by the browser, which WebKit reports as a console error. Nothing
 * starts a request again until the sign-out has finished (the quiesce is released only afterwards).
 *
 * The same holds across tabs (K52): `pauseSync` steals the sync lock before this tab's engine stops, so a leader in
 * another tab steps down and no other tab is granted the lock until the sign-out's database changes are final.
 */
export function signOut(options: {
  readonly removeData: boolean;
}): Promise<AccountResult<{ serverSignedOut: boolean }>> {
  return exclusive(async () => {
    const { db: getDbFn, transport, crypto } = deps();
    const db = getDbFn();
    // 1. Stop the engine; its stop aborts the engine's own request in flight.
    await pauseSync();
    // 2. Abort this module's requests in flight (the account summary, the sessions list) and refuse new ones.
    const release = transport.quiesce();
    let resume = true;
    try {
      // 3. Only now revoke the session. `logout` is exempt from the quiesce.
      const out = await transport.logout();
      const serverSignedOut = out.ok || (out.kind === 'http' && out.status === 401);
      if (options.removeData) {
        await removeAllData();
        // After a removal sync stays stopped until a sign-in; a failed removal (a throw) resumes it below.
        resume = false;
        log('info', 'account', 'signOut.removed');
        return { ok: true, serverSignedOut };
      }
      await clearKeys(db);
      await crypto().forget();
      const identity = await getIdentity(db);
      await db.transaction('rw', ['syncState'], async () => {
        await clearTransitionState(db);
        if (identity !== null) await setIdentity(db, { ...identity, signedIn: false });
      });
      log('info', 'account', 'signOut.kept');
      return { ok: true, serverSignedOut };
    } finally {
      // Released before sync resumes, so the engine's first request is not refused.
      release();
      if (resume) await resumeSync();
    }
  });
}

/**
 * Recovery with the kit (§10): proves the recovery key, sets a new passphrase and a new kit, and signs this device
 * in (the server signs out every other session). The data choice is asked before anything changes on the server.
 * Returns the new recovery key for the user to save.
 */
export function recover(
  username: string,
  recoveryKey: string,
  newPassphrase: string,
  deviceName: string,
  choices: SignInChoices,
): Promise<AccountResult<{ recoveryKey: string }>> {
  return exclusive(async () => {
    const { db: getDbFn, transport, crypto } = deps();
    const db = getDbFn();
    const signedIn = await requireSignedOut(db);
    if (signedIn !== null) return signedIn;
    const name = normalizeUsername(username);
    const prepared = await crypto().prepareRecovery(recoveryKey);
    if (!prepared.ok) return fromCrypto(prepared, 'wrongKey');
    const { handle } = prepared;
    const started = await transport.recoverStart({
      username: name,
      recoveryAuthKey: prepared.recoveryAuthKey,
    });
    if (!started.ok) {
      await crypto().release(handle);
      return fromTransport(started, 'wrongKey');
    }
    const { userId, wrappedDekRec, dekGen, token } = started.value;
    const material = await crypto().completeRecovery(handle, wrappedDekRec, newPassphrase, name);
    if (!material.ok) {
      await crypto().release(handle);
      return fromCrypto(material, 'wrongKey');
    }
    const plan = await planSignIn(db, userId, dekGen, choices);
    if (plan.kind === 'cancel') {
      await crypto().release(handle);
      return fail('cancelled');
    }
    const finished = await transport.recoverFinish({ token, ...material.body, deviceName });
    if (!finished.ok) {
      await crypto().release(handle);
      return fromTransport(finished, 'expired');
    }
    const finalGen = finished.value.dekGen;
    return paused(async () => {
      const committed = await crypto().commitRecovery(handle, userId, finalGen);
      if (!committed.ok) return fromCrypto(committed, 'wrongKey');
      await applySignIn(db, plan, {
        userId,
        username: name,
        dekGen: finalGen,
        deviceName,
        signedIn: true,
      });
      log('info', 'account', 'recover.ok', { plan: plan.kind });
      return { ok: true, recoveryKey: material.recoveryKey };
    });
  });
}

/**
 * The recovery-kit check (S1 proposal 2): `recover/start`, then a test unwrap of `wrappedDekRec` in the worker, then
 * the token and all key material are discarded without finishing recovery. Counts toward the server's recovery rate
 * limit. Works signed in or out; changes nothing.
 */
export async function verifyRecoveryKit(
  username: string,
  recoveryKey: string,
): Promise<AccountResult> {
  const { transport, crypto } = deps();
  const prepared = await crypto().prepareRecovery(recoveryKey);
  if (!prepared.ok) return fromCrypto(prepared, 'wrongKey');
  const started = await transport.recoverStart({
    username: normalizeUsername(username),
    recoveryAuthKey: prepared.recoveryAuthKey,
  });
  if (!started.ok) {
    await crypto().release(prepared.handle);
    return fromTransport(started, 'wrongKey');
  }
  // Always releases the handle.
  const checked = await crypto().checkRecoveryKit(prepared.handle, started.value.wrappedDekRec);
  return checked.ok ? { ok: true } : fromCrypto(checked, 'wrongKey');
}

/**
 * Passphrase change (§10): re-wraps the same DEK, so nothing is re-uploaded; the server signs out the other sessions.
 * The current passphrase is checked locally against the account's keys first.
 */
export function changePassphrase(
  currentPassphrase: string,
  newPassphrase: string,
): Promise<AccountResult> {
  return exclusive(async () => {
    const { db, transport, crypto } = deps();
    const identity = await requireSignedIn(db());
    if (isFailure(identity)) return identity;
    const keys = await transport.accountKeys();
    if (!keys.ok) return fromSessionRoute(keys);
    const prepared = await crypto().preparePassphraseChange(
      currentPassphrase,
      newPassphrase,
      keys.value,
      identity.username,
    );
    if (!prepared.ok) return fromCrypto(prepared, 'credentials');
    const changed = await transport.changePassphrase(prepared.body);
    if (!changed.ok) return fromSessionRoute(changed);
    log('info', 'account', 'passphrase.ok');
    return { ok: true };
  });
}

/** Kit rotation: a new recovery key wraps the same DEK; the old kit stops working. Returns the new key. */
export function rotateRecoveryKit(
  passphrase: string,
): Promise<AccountResult<{ recoveryKey: string }>> {
  return exclusive(async () => {
    const { db, transport, crypto } = deps();
    const identity = await requireSignedIn(db());
    if (isFailure(identity)) return identity;
    const keys = await transport.accountKeys();
    if (!keys.ok) return fromSessionRoute(keys);
    const prepared = await crypto().prepareKitRotation(passphrase, keys.value);
    if (!prepared.ok) return fromCrypto(prepared, 'credentials');
    const rotated = await transport.rotateRecoveryKit(prepared.body);
    if (!rotated.ok) return fromSessionRoute(rotated);
    log('info', 'account', 'kit.ok');
    return { ok: true, recoveryKey: prepared.recoveryKey };
  });
}

/**
 * Account reset (§9.5): the server wipes the cloud copy and every other session, and the account gets a new DEK,
 * passphrase and kit. This device then forgets its cursor and seqs and re-uploads all of its data. `confirmText`
 * must be exactly `RESET <username>` (the normalized username). Returns the new recovery key.
 */
export function resetAccount(
  confirmText: string,
  newPassphrase: string,
): Promise<AccountResult<{ recoveryKey: string }>> {
  return exclusive(async () => {
    const { db: getDbFn, transport, crypto } = deps();
    const db = getDbFn();
    const identity = await requireSignedIn(db);
    if (isFailure(identity)) return identity;
    const confirm = resetConfirmation(identity.username);
    if (confirmText.trim() !== confirm) return fail('confirmMismatch');
    return paused(async () => {
      const prepared = await crypto().prepareReset(newPassphrase, identity.username);
      if (!prepared.ok) return fromCrypto(prepared, 'credentials');
      const reset = await transport.reset({ confirm, ...prepared.body });
      if (!reset.ok) {
        await crypto().release(prepared.handle);
        return fromSessionRoute(reset);
      }
      const { dekGen } = reset.value;
      const committed = await crypto().commitReset(prepared.handle, dekGen);
      if (!committed.ok) return fromCrypto(committed, 'credentials');
      await db.transaction('rw', ['syncState', 'recordSeq', 'foreign'], async () => {
        await forgetServerState(db);
        await clearTransitionState(db);
        await setFlag(db, STATE.firstSyncPending, false);
        await setIdentity(db, { ...identity, dekGen });
      });
      await enqueueAllSynced({}, db);
      log('info', 'account', 'reset.ok');
      return { ok: true, recoveryKey: prepared.recoveryKey };
    });
  });
}

/**
 * Checks that `passphrase` opens the account's wrapped key without changing anything, so a destructive flow can
 * confirm the passphrase before it asks "are you sure?" (Q3-1s-2). The kit the check builds is discarded.
 */
export function checkAccountPassphrase(passphrase: string): Promise<AccountResult> {
  return exclusive(async () => {
    const { db, transport, crypto } = deps();
    const identity = await requireSignedIn(db());
    if (isFailure(identity)) return identity;
    const keys = await transport.accountKeys();
    if (!keys.ok) return fromSessionRoute(keys);
    const proven = await crypto().prepareKitRotation(passphrase, keys.value);
    if (!proven.ok) return fromCrypto(proven, 'credentials');
    return { ok: true };
  });
}

/**
 * Account deletion (§9.5): proves the passphrase, deletes the account and every cloud record. `keepLocalCopy` keeps
 * this device's data as a local-only app (identity, keys, seqs and outbox removed); otherwise the whole database
 * and every device key are deleted and the app should reload. The passphrase is checked locally (it must open the
 * account's wrapped key), so a 401 from the server always means the session expired, never a wrong passphrase.
 */
export function deleteAccount(
  passphrase: string,
  options: { readonly keepLocalCopy: boolean },
): Promise<AccountResult> {
  return exclusive(async () => {
    const { db: getDbFn, transport, crypto } = deps();
    const db = getDbFn();
    const identity = await requireSignedIn(db);
    if (isFailure(identity)) return identity;
    const keys = await transport.accountKeys();
    if (!keys.ok) return fromSessionRoute(keys);
    // Opens the wrapped key with the passphrase; the new kit it also builds is discarded.
    const proven = await crypto().prepareKitRotation(passphrase, keys.value);
    if (!proven.ok) return fromCrypto(proven, 'credentials');
    await pauseSync();
    let removed = false;
    try {
      const deleted = await transport.deleteAccount({ authKey: proven.body.authKey });
      if (!deleted.ok) return await fromSessionRoute(deleted);
      if (options.keepLocalCopy) {
        await becomeLocalOnly(db);
        await crypto().forget();
      } else {
        await removeAllData();
        removed = true;
      }
      log('info', 'account', 'delete.ok', { keepLocalCopy: options.keepLocalCopy });
      return { ok: true };
    } finally {
      // After removing the database the engine stays stopped until the app reloads.
      if (!removed) await resumeSync();
    }
  });
}

export interface AccountSession {
  readonly id: string;
  readonly deviceName: string;
  readonly createdAt: number;
  readonly lastUsedAt: number;
  readonly current: boolean;
}

/** The account's signed-in sessions (`GET /api/account/sessions`). */
export async function listSessions(options?: {
  readonly signal?: AbortSignal;
}): Promise<AccountResult<{ sessions: readonly AccountSession[] }>> {
  const result = await deps().transport.sessions({ ...options, keepalive: true });
  if (!result.ok) return fromSessionRoute(result);
  const sessions = result.value.sessions.map(
    ({ id, deviceName, createdAt, lastUsedAt, current }) => ({
      id,
      deviceName,
      createdAt,
      lastUsedAt,
      current,
    }),
  );
  return { ok: true, sessions };
}

/** Signs another session out (`DELETE /api/account/sessions/:id`). */
export async function revokeSession(id: string): Promise<AccountResult> {
  const result = await deps().transport.revokeSession(id);
  return result.ok ? { ok: true } : fromSessionRoute(result);
}

export interface AccountSummary {
  readonly username: string;
  readonly createdAt: number;
  readonly bytesUsed: number;
  readonly quotaBytes: number;
  readonly recordCount: number;
}

/**
 * `GET /api/account`, parsed with B3's schema. Nothing is cached. Pass a `signal` to cancel the request when the
 * screen goes away; an aborted request resolves as `cancelled`, never throws.
 */
export async function fetchAccountSummary(options?: {
  readonly signal?: AbortSignal;
}): Promise<AccountResult<{ summary: AccountSummary }>> {
  // `keepalive`: a request still running when the page navigates away is not cancelled by the browser, which WebKit
  // would report as a console error. Aborting through `signal` still works.
  const result = await deps().transport.account({ ...options, keepalive: true });
  if (!result.ok) return fromSessionRoute(result);
  const { username, createdAt, bytesUsed, quotaBytes, recordCount } = result.value;
  return { ok: true, summary: { username, createdAt, bytesUsed, quotaBytes, recordCount } };
}

/** The passphrase rules (length after NFKC, blocklist, username, repeated character) for live form validation. */
export function checkPassphrase(
  passphrase: string,
  username: string | null,
): Promise<PassphraseCheck> {
  return deps().crypto().checkPassphrase(passphrase, username);
}

/** Six random EFF words joined by spaces. */
export function generatePassphrase(): Promise<string> {
  return deps().crypto().generatePassphrase();
}

/** Milliseconds one real Argon2id derivation takes on this device (§19 #3). */
export function benchmarkKdf(): Promise<number> {
  return deps().crypto().benchmarkKdf();
}
