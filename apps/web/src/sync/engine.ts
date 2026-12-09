/**
 * The sync engine (ARCHITECTURE §7.1–7.5 with B3's follow-ups). It runs only in the leader tab: the one holding the
 * Web Lock `castiron-sync`, requested once and held for the tab's lifetime, so another tab takes over when the leader
 * closes or crashes (ADR-0007). An in-memory mutex keeps runs from overlapping inside the leader. An account
 * operation in any tab steals the lock while it changes the identity, keys or database (K52, `lifecycle.ts`): the
 * leader then steps down, aborts its request in flight and queues for the lock again behind the operation.
 *
 * A run pulls every page, then pushes at most 5 rounds (a `refetch` conflict pulls again before the next round). When
 * the cap leaves changes queued the status stays `syncing` and the push continues 5 s later (Q3-1s-1); "up to date" is
 * published only once nothing sendable is left. `offline` publishes Offline at once (Q3-1s-5).
 * Triggers: start-up, a local write (`dirty` on `castiron-sync`, debounced 2 s), `online`, the page becoming
 * visible, every 5 minutes while visible, sign-in and Sync now. Failures follow §7.4 row by row; backoff doubles
 * from 2 s to 5 min with ±20 % jitter, and a 429 waits at least `Retry-After`. When the page is hidden or leaving,
 * the pending batch is resent with `keepalive` if it is at most 60 KiB (§7.5, follow-up 7).
 *
 * This module, the crypto client and the worker are loaded only when a signed-in identity with a stored DEK
 * exists (`sync/index.ts`), so a signed-out visit never downloads them.
 */
import { LIMITS } from '@castiron/core/sync';
import { enqueueAllSynced } from '../db/account.ts';
import { clearKeys } from '../db/keys.ts';
import { getDb } from '../db/open.ts';
import type { CastironDb, SyncIdentity } from '../db/schema.ts';
import { postSync, subscribeSync, type SyncMessage } from '../lib/broadcast.ts';
import { errorCode, log } from '../lib/log.ts';
import { getCrypto, type CryptoClient } from './crypto-client.ts';
import { completeMerge, dropLocalCheckIns } from './merge.ts';
import { pullAll, retryForeignRows, type PullFailure, type PullResult } from './pull.ts';
import {
  heldTooLargeCount,
  pushRound,
  sendKeepalive,
  type PendingCache,
  type PushDeps,
} from './push.ts';
import { clearPendingBatch, getFlag, getIdentity, setFlag, setIdentity, STATE } from './state.ts';
import { defaultLocks, SYNC_LOCK, type LockManagerLike } from './lock.ts';
import { getSyncStatus, type SyncAttentionCode, type SyncState } from './shared.ts';
import { publishSyncStatus, setStatusLeader } from './statusShare.ts';
import {
  createTransport,
  isUnauthorized,
  type Transport,
  type TransportError,
} from './transport.ts';

export { SYNC_LOCK, type LockManagerLike };
export const DEBOUNCE_MS = 2000;
export const INTERVAL_MS = 5 * 60 * 1000;
export const BACKOFF_BASE_MS = 2000;
export const BACKOFF_MAX_MS = 5 * 60 * 1000;
export const JITTER = 0.2;
export const MAX_PUSH_ROUNDS = 5;
/**
 * A run that hits the round cap with changes left continues after this pause instead of waiting for the 5-minute
 * interval (Q3-1s-1). Each continuation sends at most `MAX_PUSH_ROUNDS` requests and never pulls first, so a long
 * backlog costs at most 5 requests per 5 s (60 a minute), half the server's default `SYNC_RATE_PER_MIN` of 120.
 */
export const CONTINUE_DELAY_MS = 5000;
/** 413 halving (200 → 1 is 8 steps) and a 422 rebuild don't use up rounds; this caps the loop regardless. */
const MAX_PUSH_ITERATIONS = MAX_PUSH_ROUNDS + 9;

/** Status copy (docs/design/content.md). Other states have fixed copy in the badge, so their `message` is null. */
export const STATUS_COPY = {
  staleKey:
    "Your account was reset on another device. Choose whether to merge this device's data or start fresh from your account.",
  quota:
    'Your encrypted sync storage is full (50 MB). You can still log locally and export your data.',
  tooLarge:
    'This item is too large to sync (over 40 KB). Split large recipes into two smaller ones.',
  clock: 'Device clock differs by over 24 hours',
  badRequest:
    "Castiron sent something the server couldn't read. Try again; if it keeps happening, copy a report from Diagnostics.",
  forbidden: 'The server blocked this request for security. Reload Castiron and try again.',
} as const;

export type StatusCopyKey = keyof typeof STATUS_COPY;

/**
 * Status payload passed to the engine's internal `publish` helper. Unlike the persisted wire type
 * `SyncStatus` (where `attentionCode` stays optional for older rows), every engine publish site must
 * supply `attentionCode` explicitly: a typed {@link SyncAttentionCode} for `needsAttention`, and
 * `null` for every other state.
 */
export type EngineStatusUpdate =
  | {
      readonly state: 'needsAttention';
      readonly lastSyncAt: number | null;
      readonly message: string;
      readonly attentionCode: SyncAttentionCode;
    }
  | {
      readonly state: Exclude<SyncState, 'needsAttention'>;
      readonly lastSyncAt: number | null;
      readonly message: null;
      readonly attentionCode: null;
    };

/** Structured reason code paired with each `STATUS_COPY` message when publishing `needsAttention`. */
export const STATUS_ATTENTION_CODES: Readonly<
  Record<StatusCopyKey, Exclude<SyncAttentionCode, 'other'>>
> = {
  staleKey: 'stale_key',
  quota: 'quota_exceeded',
  tooLarge: 'payload_too_large',
  clock: 'clock_skew',
  badRequest: 'bad_request',
  forbidden: 'forbidden',
};

export interface EngineDeps {
  readonly db?: () => CastironDb;
  readonly transport?: Transport;
  readonly crypto?: () => CryptoClient;
  readonly now?: () => number;
  /** In [0, 1), for the backoff jitter. */
  readonly random?: () => number;
  readonly newBatchId?: () => string;
  /** `null`: no Web Locks (the tab is always the leader). Defaults to `navigator.locks` when present. */
  readonly locks?: LockManagerLike | null;
  readonly subscribeSync?: (listener: (message: SyncMessage) => void) => () => void;
  readonly postSync?: (message: SyncMessage) => void;
}

export interface Engine {
  /** Requests the leader lock; resolves at once (never after a sync run). */
  start(): void;
  /** Releases the lock, removes listeners and timers, and waits for an in-flight run. */
  stop(): Promise<void>;
  /** Sync now: a run in the leader (resolving when it ends), a `dirty` message to the leader otherwise. */
  requestSync(): Promise<void>;
  /** For tests and Diagnostics. */
  isLeader(): boolean;
  /**
   * Retries the `foreign` rows (housekeeping's `setForeignRetry`, registered by the lifecycle when the engine
   * starts). Safe in any tab: each row is applied in one transaction and skipped once `recordSeq` passed it.
   */
  retryForeign(): Promise<void>;
}

/** `continue`: push the rest of a backlog after the round cap, without pulling first. */
type Mode = 'full' | 'pushOnce' | 'continue';

/** The backoff delay for the `attempt`-th consecutive failure (0-based), with jitter. */
export function backoffDelay(attempt: number, random: () => number): number {
  const base = Math.min(BACKOFF_BASE_MS * 2 ** Math.min(attempt, 30), BACKOFF_MAX_MS);
  return Math.round(base * (1 - JITTER + 2 * JITTER * random()));
}

function hasDom(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

export function createEngine(deps: EngineDeps = {}): Engine {
  const dbOf = deps.db ?? getDb;
  const transport = deps.transport ?? createTransport();
  const cryptoOf = deps.crypto ?? getCrypto;
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const newBatchId = deps.newBatchId ?? (() => crypto.randomUUID());
  const locks = deps.locks === undefined ? defaultLocks() : deps.locks;
  const subscribe = deps.subscribeSync ?? subscribeSync;
  const post = deps.postSync ?? postSync;

  const cache: PendingCache = { current: null };
  let started = false;
  let leader = false;
  let halted = false;
  let abort: AbortController | null = null;
  let releaseLock: (() => void) | null = null;
  let running: Promise<void> | null = null;
  let rerun: Mode | null = null;
  let attempt = 0;
  let rateLimitedUntil = 0;
  /**
   * A future-dated record was applied (§4.3). Sticky for the engine's life: the record is stored after the first run,
   * so a later run can't see it again and must not quietly report "up to date" over the clock warning.
   */
  let clockWarning = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let continueTimer: ReturnType<typeof setTimeout> | null = null;
  /** A full run was asked for while a continuation was pending; the continuation runs in full instead. */
  let continueFull = false;
  let intervalTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;

  function pushDeps(db: CastironDb): PushDeps {
    return { db, transport, crypto: cryptoOf(), now, newBatchId };
  }

  async function publish(db: CastironDb, status: EngineStatusUpdate): Promise<void> {
    const pending = await db.outbox.count();
    await publishSyncStatus(db, { ...status, pending });
  }

  function clearRetry(): void {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }

  /** Schedules the next attempt after `delay` ms (a backoff delay, or a 429's wait computed once by the caller). */
  function scheduleRetry(delay: number = backoffDelay(attempt, random)): void {
    clearRetry();
    attempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void run('full');
    }, delay);
  }

  function clearContinue(): void {
    if (continueTimer !== null) clearTimeout(continueTimer);
    continueTimer = null;
    continueFull = false;
  }

  /**
   * A trigger that arrived during a capped run waits for the continuation pause instead of starting a run at once
   * (the pause keeps the request budget); a full request makes the continuation pull too.
   */
  function deferRerunToContinuation(): void {
    if (rerun === null || continueTimer === null) return;
    if (rerun === 'full') continueFull = true;
    rerun = null;
  }

  /** Pushes the rest of a backlog after a short pause (see `CONTINUE_DELAY_MS`). */
  function scheduleContinue(): void {
    clearContinue();
    continueTimer = setTimeout(() => {
      continueTimer = null;
      const mode: Mode = continueFull ? 'full' : 'continue';
      continueFull = false;
      void run(mode);
    }, CONTINUE_DELAY_MS);
  }

  function halt(): void {
    halted = true;
    clearRetry();
    clearContinue();
  }

  async function signedOut(db: CastironDb, identity: SyncIdentity): Promise<void> {
    // 401 or a missing DEK: the session is gone. Keep the outbox and identity (sign-in resumes this user).
    halt();
    await setIdentity(db, { ...identity, signedIn: false });
    await clearKeys(db);
    await cryptoOf().forget();
    cache.current = null;
    await publish(db, {
      state: 'signedOut',
      lastSyncAt: getSyncStatus().lastSyncAt,
      message: null,
      attentionCode: null,
    });
    log('info', 'sync', 'engine.signedOut');
  }

  async function staleKey(db: CastironDb): Promise<void> {
    halt();
    await publish(db, {
      state: 'needsAttention',
      lastSyncAt: getSyncStatus().lastSyncAt,
      message: STATUS_COPY.staleKey,
      attentionCode: STATUS_ATTENTION_CODES.staleKey,
    });
  }

  /** Maps a failure to its §7.4 row. */
  async function fail(
    db: CastironDb,
    identity: SyncIdentity,
    failure: PullFailure | TransportError,
  ): Promise<void> {
    const lastSyncAt = getSyncStatus().lastSyncAt;
    // Aborted on purpose (stop at sign-out or teardown): not offline, nothing to retry, nothing to publish.
    if (failure.kind === 'aborted') return;
    if (failure.kind === 'offline') {
      await publish(db, { state: 'offline', lastSyncAt, message: null, attentionCode: null });
      scheduleRetry();
      return;
    }
    if (failure.kind === 'invalid') {
      if (failure.status === 401) {
        await signedOut(db, identity);
        return;
      }
      await publish(db, { state: 'retrying', lastSyncAt, message: null, attentionCode: null });
      scheduleRetry();
      return;
    }
    if (failure.kind === 'noKey') {
      await signedOut(db, identity);
      return;
    }
    if (failure.kind === 'staleKey') {
      await staleKey(db);
      return;
    }
    log('warn', 'sync', 'engine.httpError', { status: failure.status, code: failure.code });
    const { status, code } = failure;
    if (status === 401) {
      await signedOut(db, identity);
    } else if (code === 'stale_key') {
      await staleKey(db);
    } else if (status === 426 && code === 'update_required') {
      halt();
      await publish(db, {
        state: 'updateRequired',
        lastSyncAt,
        message: null,
        attentionCode: null,
      });
    } else if (status === 429 && code === 'rate_limited') {
      const wait = (failure.retryAfterSec ?? 0) * 1000;
      const delay = Math.max(wait, backoffDelay(attempt, random));
      rateLimitedUntil = now() + delay;
      await publish(db, { state: 'retrying', lastSyncAt, message: null, attentionCode: null });
      scheduleRetry(delay);
    } else if (status === 507 && code === 'quota_exceeded') {
      // Pulls continue on the next run; pushing stops for this one. No backoff loop.
      attempt = 0;
      await publish(db, {
        state: 'needsAttention',
        lastSyncAt,
        message: STATUS_COPY.quota,
        attentionCode: STATUS_ATTENTION_CODES.quota,
      });
    } else if (status >= 500) {
      await publish(db, { state: 'retrying', lastSyncAt, message: null, attentionCode: null });
      scheduleRetry();
    } else {
      // 400, 403, 404 and anything unexpected: not retryable by waiting (follow-up 6). No backoff loop. The server
      // may answer these before it checks the session, so a 401 from a session check still means signed out.
      const session = await transport.session();
      if (!session.ok && isUnauthorized(session)) {
        await signedOut(db, identity);
        return;
      }
      attempt = 0;
      const key: StatusCopyKey =
        status === 403 && code === 'forbidden' ? 'forbidden' : 'badRequest';
      await publish(db, {
        state: 'needsAttention',
        lastSyncAt,
        message: STATUS_COPY[key],
        attentionCode: STATUS_ATTENTION_CODES[key],
      });
    }
  }

  /**
   * Pull with the 410 row: check the session; a changed `dekGen` is a reset elsewhere, a 401 is signed out, and
   * otherwise the pending batch is dropped and one full resync runs (follow-ups 2 and 4). When that 410 interrupted a
   * pending Merge (§5.3), the full resync finishes the Merge in the same run (Q3F-1s fix round 2): `completeMerge`'s
   * next incremental pull could get the same 410 again, so going back to it would never end.
   */
  async function pull(
    db: CastironDb,
    identity: SyncIdentity,
  ): Promise<PullResult | PullFailure | TransportError> {
    const deps = pushDeps(db);
    // A pending Merge flow (§5.3) runs in place of the plain pull until it completes.
    const merging = await getFlag(db, STATE.firstSyncPending);
    const first = merging ? await completeMerge(deps, identity) : await pullAll(deps, identity);
    if (first.ok || first.kind !== 'http' || first.status !== 410) return first;
    log('info', 'sync', 'pull.gone', { reason: first.reason ?? 'unknown' });
    const session = await transport.session();
    if (!session.ok) return session;
    if (session.value.dekGen !== identity.dekGen) return { ok: false, kind: 'staleKey' };
    await clearPendingBatch(db);
    cache.current = null;
    const second = await pullAll(deps, identity, { full: true, replaceSingletons: merging });
    if (!second.ok && second.kind === 'http' && second.status === 410) {
      // A full pull is never `purged`; a second `gone` means the account moved under us. Retry later.
      return { ok: false, kind: 'invalid', status: 410 };
    }
    if (second.ok && merging) await finishMerge(db);
    return second;
  }

  /** The rest of `completeMerge` after its pull: the `checkIns` rule, the enqueue and the flag (§5.3). */
  async function finishMerge(db: CastironDb): Promise<void> {
    const dropped = await dropLocalCheckIns({ db });
    const queued = await enqueueAllSynced({ withoutRecordSeq: true, now: now() }, db);
    await setFlag(db, STATE.firstSyncPending, false);
    log('info', 'sync', 'merge.done', { dropped, queued, resync: true });
  }

  async function runOnce(requested: Mode): Promise<void> {
    const db = dbOf();
    const identity = await getIdentity(db);
    if (identity?.signedIn !== true) {
      halt();
      return;
    }
    clearContinue();
    // A Merge sign-in (§5.3) queues this device's records only after its pull (`completeMerge`). Until that has run, a
    // push-only run would find an empty outbox and report "up to date" with nothing backed up, so it runs in full.
    const mergePending = await getFlag(db, STATE.firstSyncPending);
    const mode: Mode = mergePending ? 'full' : requested;
    const lastSyncAt = getSyncStatus().lastSyncAt;
    await publish(db, { state: 'syncing', lastSyncAt, message: null, attentionCode: null });
    let future = false;

    if (mode === 'full') {
      const pulled = await pull(db, identity);
      if (!pulled.ok) {
        await fail(db, identity, pulled);
        return;
      }
      future = pulled.future;
    }

    const deps = pushDeps(db);
    let rounds = 0;
    let limit: number = LIMITS.maxChanges;
    // `idle`: nothing this client can send is left (held and newer-client rows stay behind by design). Until then the
    // run must not report "up to date" (Q3-1s-1).
    let drained = false;
    for (let i = 0; i < MAX_PUSH_ITERATIONS && rounds < MAX_PUSH_ROUNDS; i += 1) {
      const result = await pushRound(deps, identity, limit, cache);
      if (result.ok) {
        if (result.kind === 'idle') {
          drained = true;
          break;
        }
        rounds += 1;
        if (result.future) future = true;
        if (mode === 'pushOnce') break;
        if (result.refetch) {
          const pulled = await pull(db, identity);
          if (!pulled.ok) {
            await fail(db, identity, pulled);
            return;
          }
          if (pulled.future) future = true;
        }
        continue;
      }
      if (result.kind === 'tooLarge') {
        if (result.size > 1) limit = Math.max(1, Math.floor(result.size / 2));
        continue;
      }
      if (result.kind === 'batchReused') continue;
      await fail(db, identity, result);
      return;
    }

    if (future) clockWarning = true;
    // A round that sent the last rows ends the loop at the cap (or after a hidden page's single round) without
    // seeing `idle`; an empty outbox means drained all the same.
    if (!drained && (await db.outbox.count()) === 0) drained = true;
    if (!drained) {
      if (rounds === 0) {
        // Every iteration was spent on 413 halving or a rebuilt batch without one accepted round: no progress, so
        // back off like any other failure instead of looping.
        log('warn', 'sync', 'engine.noProgress');
        await publish(db, { state: 'retrying', lastSyncAt, message: null, attentionCode: null });
        scheduleRetry();
        return;
      }
      // The round cap (or a single hidden-page round) left changes queued: stay in `syncing` with the pending count
      // and carry on shortly. A hidden page continues when it is shown again (its visibility trigger runs in full).
      attempt = 0;
      clearRetry();
      await publish(db, { state: 'syncing', lastSyncAt, message: null, attentionCode: null });
      if (mode !== 'pushOnce') scheduleContinue();
      return;
    }

    attempt = 0;
    clearRetry();
    if (await getFlag(db, STATE.firstSyncPending)) {
      // Every successful pull finishes a pending Merge (`completeMerge`, or `finishMerge` after a 410), so the flag is
      // set here only if something set it again during the run. The local records are not queued yet, so this is not
      // "up to date": back off like a failure, so this can never loop at the continuation's pace.
      log('warn', 'sync', 'engine.mergePending');
      await publish(db, { state: 'retrying', lastSyncAt, message: null, attentionCode: null });
      scheduleRetry();
      return;
    }
    if ((await heldTooLargeCount(db)) > 0) {
      await publish(db, {
        state: 'needsAttention',
        lastSyncAt,
        message: STATUS_COPY.tooLarge,
        attentionCode: STATUS_ATTENTION_CODES.tooLarge,
      });
    } else if (clockWarning) {
      await publish(db, {
        state: 'needsAttention',
        lastSyncAt,
        message: STATUS_COPY.clock,
        attentionCode: STATUS_ATTENTION_CODES.clock,
      });
    } else {
      await publish(db, {
        state: 'upToDate',
        lastSyncAt: now(),
        message: null,
        attentionCode: null,
      });
    }
  }

  /** A function, not a condition on the `let`s: they change while a run awaits. */
  function active(): boolean {
    return leader && !halted;
  }

  function run(mode: Mode): Promise<void> {
    if (!active()) return Promise.resolve();
    if (now() < rateLimitedUntil) {
      // A trigger inside the 429 wait. If the retry timer is gone (it fired a little early, or a stop/start dropped
      // it), schedule one for the end of the wait so the engine never stalls.
      if (retryTimer === null) {
        retryTimer = setTimeout(
          () => {
            retryTimer = null;
            void run('full');
          },
          Math.max(1, rateLimitedUntil - now()),
        );
      }
      return Promise.resolve();
    }
    if (running !== null) {
      if (rerun !== 'full') rerun = mode;
      return running;
    }
    const current = (async () => {
      let next: Mode | null = mode;
      // A rerun requested during a 429 waits for the retry like any other trigger.
      while (next !== null && active() && now() >= rateLimitedUntil) {
        rerun = null;
        try {
          await runOnce(next);
        } catch (err) {
          log('error', 'sync', 'engine.runFailed', { error: errorCode(err) });
          scheduleRetry();
          // Without this the status would stay at the run's `syncing` through the backoff (Q3F-1s fix round 2).
          await publishRetrying();
        }
        deferRerunToContinuation();
        next = rerun;
      }
    })();
    running = current.finally(() => {
      running = null;
    });
    return running;
  }

  async function publishRetrying(): Promise<void> {
    if (!active()) return;
    try {
      await publish(dbOf(), {
        state: 'retrying',
        lastSyncAt: getSyncStatus().lastSyncAt,
        message: null,
        attentionCode: null,
      });
    } catch (err) {
      log('warn', 'sync', 'engine.statusFailed', { error: errorCode(err) });
    }
  }

  async function publishPending(): Promise<void> {
    const db = dbOf();
    const pending = await db.outbox.count();
    const status = getSyncStatus();
    if (status.pending !== pending) await publishSyncStatus(db, { ...status, pending });
  }

  function onDirty(): void {
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      // A backlog continuation is due within `CONTINUE_DELAY_MS` and pushes this write too; an extra full run now
      // would break the request budget a continuation keeps (Q3-1s-1).
      if (continueTimer !== null) return;
      void run('full');
    }, DEBOUNCE_MS);
    void publishPending().catch(() => undefined);
  }

  function startInterval(): void {
    if (intervalTimer !== null) return;
    intervalTimer = setInterval(() => {
      void run('full');
    }, INTERVAL_MS);
  }

  function stopInterval(): void {
    if (intervalTimer !== null) clearInterval(intervalTimer);
    intervalTimer = null;
  }

  function leaving(): void {
    // Best effort only: iOS may suspend the page at any moment (follow-up 7).
    if (sendKeepalive({ transport }, cache)) return;
    if (running !== null) return;
    void dbOf()
      .outbox.count()
      .then((count) => (count > 0 ? run('pushOnce') : undefined))
      .catch(() => undefined);
  }

  const onOnline = (): void => {
    void run('full');
  };
  /** Shows Offline at once instead of after the next request fails (Q3-1s-5); `online` runs a sync. */
  const onOffline = (): void => {
    if (!active()) return;
    clearContinue();
    void publish(dbOf(), {
      state: 'offline',
      lastSyncAt: getSyncStatus().lastSyncAt,
      message: null,
      attentionCode: null,
    }).catch(() => undefined);
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'visible') {
      startInterval();
      void run('full');
    } else {
      stopInterval();
      leaving();
    }
  };
  const onPageHide = (): void => {
    sendKeepalive({ transport }, cache);
  };

  function becomeLeader(): void {
    if (!started) return;
    leader = true;
    setStatusLeader(true);
    unsubscribe = subscribe((message) => {
      if (message.type === 'dirty') onDirty();
    });
    if (hasDom()) {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      window.addEventListener('pagehide', onPageHide);
      document.addEventListener('visibilitychange', onVisibility);
      if (document.visibilityState === 'visible') startInterval();
    }
    log('info', 'sync', 'engine.leader');
    if (hasDom() && !navigator.onLine) {
      // Started offline: say so now; the `online` event starts the first run.
      onOffline();
      return;
    }
    void run('full');
  }

  /** Stops leading in this tab: timers, listeners and the leader flag. The caller handles the lock and the run. */
  function resign(): void {
    const wasLeader = leader;
    leader = false;
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = null;
    clearRetry();
    clearContinue();
    stopInterval();
    unsubscribe?.();
    unsubscribe = null;
    if (hasDom()) {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    }
    if (wasLeader) setStatusLeader(false);
  }

  /** Cancels the request in flight and refuses new ones until the current run has ended. */
  async function quiesceRun(): Promise<void> {
    const release = transport.quiesce();
    try {
      await running?.catch(() => undefined);
    } finally {
      release();
    }
    cache.current = null;
  }

  /**
   * The lock was stolen (an account operation took it, K52): stop syncing at once, then queue for the lock again, so
   * this tab may lead once the operation has released it. That run re-reads the identity before any request.
   */
  async function stepDown(): Promise<void> {
    releaseLock = null;
    abort = null;
    resign();
    log('info', 'sync', 'engine.stolen');
    await quiesceRun();
    // A stop() meanwhile ends it here; a stop() and start() meanwhile already queued a new request.
    if (started && !lockRequested()) requestLock();
  }

  /** A function call, so the check after an await is not narrowed away: stop() and start() can run meanwhile. */
  function lockRequested(): boolean {
    return abort !== null;
  }

  function requestLock(): void {
    if (locks === null) return;
    const controller = new AbortController();
    abort = controller;
    let granted = false;
    locks
      .request(SYNC_LOCK, { signal: controller.signal }, () => {
        // The signal withdraws a request only while it is queued: a grant called back after stop(), or after a
        // stop() and start() queued a newer request, lets the lock go at once instead of holding it or leading with a
        // lock whose steal would not make this engine step down.
        if (abort !== controller) return Promise.resolve();
        granted = true;
        becomeLeader();
        return new Promise<void>((resolve) => {
          releaseLock = resolve;
        });
      })
      .catch(() => {
        // Before the grant: aborted by stop(). After it: stolen (the spec rejects the holder's request with an
        // AbortError), unless stop() already ended this request.
        if (granted && abort === controller) void stepDown();
      });
  }

  return {
    start() {
      if (started) return;
      started = true;
      halted = false;
      if (locks === null) {
        becomeLeader();
        return;
      }
      requestLock();
    },

    async stop() {
      if (!started) return;
      started = false;
      abort?.abort();
      abort = null;
      releaseLock?.();
      releaseLock = null;
      resign();
      // Cancel the request in flight and refuse new ones until the run has ended, so none reaches the server after
      // stop() returns (sign-out revokes the session next) and none is left for a navigation to cancel.
      await quiesceRun();
    },

    requestSync() {
      if (!leader) {
        post({ type: 'dirty' });
        return Promise.resolve();
      }
      return run('full');
    },

    isLeader() {
      return leader;
    },

    async retryForeign() {
      const db = dbOf();
      const identity = await getIdentity(db);
      if (identity?.signedIn !== true) return;
      await retryForeignRows(pushDeps(db), identity);
    },
  };
}

// --- The app's engine --------------------------------------------------------------------------------------------

let engine: Engine | null = null;

/** Starts the app's engine (idempotent). Resolves once the lock is requested, never after a sync run. */
export function startEngine(deps?: EngineDeps): void {
  engine ??= createEngine(deps);
  engine.start();
}

/** Stops and discards the app's engine. */
export async function stopEngine(): Promise<void> {
  const current = engine;
  engine = null;
  await current?.stop();
}

/** Sync now. Resolves when the run ends (leader) or the leader was asked (follower); no-op when not started. */
export function requestSync(): Promise<void> {
  return engine?.requestSync() ?? Promise.resolve();
}

export function isEngineRunning(): boolean {
  return engine !== null;
}

/** Retries the `foreign` rows with the app's engine; a no-op when it is not started. */
export function retryForeign(): Promise<void> {
  return engine?.retryForeign() ?? Promise.resolve();
}
