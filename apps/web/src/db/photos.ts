/**
 * Progress photos, a local-only store (§5.1, ADR-0004): photos never sync, so these helpers never stamp, never
 * touch the outbox and never change `meta.clock`.
 *
 * A full disk (`QuotaExceededError`) aborts the transaction with nothing written and reaches the caller as
 * {@link StorageFullError}, so B7a can show its storage-full copy.
 */
import Dexie from 'dexie';
import { errorCode, log } from '../lib/log.ts';
import { getDb } from './open.ts';
import type { CastironDb, PhotoPose, PhotoRow } from './schema.ts';

export type { PhotoPose, PhotoRow } from './schema.ts';
export { PHOTO_POSES } from './schema.ts';

/** The device ran out of storage; nothing was written. */
export class StorageFullError extends Error {
  override readonly name = 'StorageFullError';

  constructor(cause: unknown) {
    super('Storage is full', { cause });
  }
}

/** True for a `QuotaExceededError`, raw or wrapped by Dexie (an `AbortError` whose `inner` is the quota error). */
export function isQuotaError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth += 1) {
    const e = current as { name?: unknown; inner?: unknown; cause?: unknown };
    if (e.name === 'QuotaExceededError' || e.name === Dexie.errnames.QuotaExceeded) return true;
    current = e.inner ?? e.cause;
  }
  return false;
}

/** Runs a local-only write, turning a quota error into {@link StorageFullError}. */
export async function withQuotaGuard<R>(area: string, fn: () => Promise<R>): Promise<R> {
  try {
    return await fn();
  } catch (err) {
    if (isQuotaError(err)) {
      log('warn', area, 'quota.exceeded');
      throw new StorageFullError(err);
    }
    log('error', area, 'write.failed', { error: errorCode(err) });
    throw err;
  }
}

/** Stores (or replaces) a photo. */
export async function putPhoto(photo: PhotoRow, db: CastironDb = getDb()): Promise<void> {
  await withQuotaGuard('photos', () =>
    db.transaction('rw', db.photos, async () => {
      await db.photos.put(photo);
    }),
  );
}

export interface ListPhotosOptions {
  /** First day, inclusive (`YYYY-MM-DD`). */
  readonly from?: string;
  /** Last day, inclusive. */
  readonly to?: string;
  readonly pose?: PhotoPose;
}

/** Photos, newest `takenAt` first, optionally within days `from`..`to` and of one pose. */
export async function listPhotos(
  options: ListPhotosOptions = {},
  db: CastironDb = getDb(),
): Promise<PhotoRow[]> {
  const { from, to, pose } = options;
  return db.photos
    .orderBy('takenAt')
    .reverse()
    .filter(
      (p) =>
        (from === undefined || p.day >= from) &&
        (to === undefined || p.day <= to) &&
        (pose === undefined || p.pose === pose),
    )
    .toArray();
}

export async function getPhoto(
  id: string,
  db: CastironDb = getDb(),
): Promise<PhotoRow | undefined> {
  return db.photos.get(id);
}

/**
 * Deletes a photo and returns it, so {@link restorePhoto} can bring it back (Undo). Returns null when there was no
 * such photo.
 */
export async function deletePhoto(id: string, db: CastironDb = getDb()): Promise<PhotoRow | null> {
  return db.transaction('rw', db.photos, async () => {
    const photo = await db.photos.get(id);
    if (photo === undefined) return null;
    await db.photos.delete(id);
    return photo;
  });
}

/** Undo of {@link deletePhoto}: stores the snapshot again, unchanged. */
export async function restorePhoto(snapshot: PhotoRow, db: CastironDb = getDb()): Promise<void> {
  await putPhoto(snapshot, db);
}

export async function photoCount(db: CastironDb = getDb()): Promise<number> {
  return db.photos.count();
}
