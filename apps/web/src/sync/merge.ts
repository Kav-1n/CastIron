/**
 * The Merge flow's sync part (ARCHITECTURE §5.3, "Sign in with local data, choose Merge"). `account.ts` sets
 * `syncState.firstSyncPending` and the engine's next run calls `completeMerge` instead of a plain pull, so a crash
 * in the middle simply runs it again on the next start:
 *
 * 1. Pull everything (from the cursor, which the sign-in reset to 0); remote singletons replace the local ones and
 *    their outbox rows are dropped.
 * 2. If the account already has `targets`, the local `checkIns` it never sent are hard-deleted, so the account's
 *    targets history wins.
 * 3. Enqueue every local record without a `recordSeq`, then clear the flag.
 */
import { SINGLETON_IDS } from '@castiron/core/schema';
import { enqueueAllSynced } from '../db/account.ts';
import { afterCommit, bumpTableVersions } from '../db/meta.ts';
import type { CastironDb, SyncIdentity } from '../db/schema.ts';
import { postData } from '../lib/broadcast.ts';
import { log } from '../lib/log.ts';
import { pullAll, type PullDeps, type PullResult } from './pull.ts';
import { setFlag, STATE } from './state.ts';

/** Hard-deletes the local `checkIns` the server never sent, when the account has `targets` (§5.3). */
export async function dropLocalCheckIns(deps: Pick<PullDeps, 'db'>): Promise<number> {
  const { db } = deps;
  return db.transaction('rw', ['checkIns', 'recordSeq', 'outbox', 'meta'], async () => {
    const targets = await db.recordSeq.get(SINGLETON_IDS.targets);
    if (targets === undefined || targets.seq <= 0) return 0;
    const ids = await db.checkIns.toCollection().primaryKeys();
    if (ids.length === 0) return 0;
    const seqs = await db.recordSeq.bulkGet(ids);
    const local = ids.filter((_, i) => seqs[i] === undefined);
    if (local.length === 0) return 0;
    await db.checkIns.bulkDelete(local);
    await db.outbox.bulkDelete(local);
    await bumpTableVersions(db, ['checkIns']);
    afterCommit(() => {
      postData({ type: 'tables', tables: ['checkIns'] });
    });
    return local.length;
  });
}

/** Runs the Merge flow's pull, `checkIns` rule and enqueue (see the module comment). */
export async function completeMerge(deps: PullDeps, identity: SyncIdentity): Promise<PullResult> {
  const pulled = await pullAll(deps, identity, { replaceSingletons: true });
  if (!pulled.ok) return pulled;
  await finishMerge(deps.db, deps.now());
  return pulled;
}

/**
 * Steps 2 and 3 after the Merge pull: the `checkIns` rule, the enqueue and the flag. `completeMerge` calls it after
 * its own pull, and the engine after the full resync that replaces a pull a 410 interrupted (`resync`).
 */
export async function finishMerge(
  db: CastironDb,
  now: number,
  details: { readonly resync?: true } = {},
): Promise<void> {
  const dropped = await dropLocalCheckIns({ db });
  const queued = await enqueueAllSynced({ withoutRecordSeq: true, now }, db);
  await setFlag(db, STATE.firstSyncPending, false);
  log('info', 'sync', 'merge.done', { dropped, queued, ...details });
}
