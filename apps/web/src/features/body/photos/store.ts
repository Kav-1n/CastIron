import { useEffect, useRef, useState } from 'react';
import {
  StorageFullError,
  deletePhoto,
  isQuotaError,
  putPhoto,
  restorePhoto,
  type PhotoPose,
  type PhotoRow,
} from '@/db';
import { pushToast } from '@/ui/Toast';
import { isDay, type Day } from '@/lib/dates';
import { ImageReadError, processImage } from './image';

export type AddPhotoResult =
  | { readonly ok: true; readonly photo: PhotoRow }
  | { readonly ok: false; readonly reason: 'unreadable' | 'storage' | 'failed' };

/**
 * Reads, shrinks and stores one photo. A file that is too large or will not decode, and a full device, write
 * nothing (the `photos` store is untouched). Photos never go through the outbox or the network.
 */
export async function addPhoto(file: Blob, pose: PhotoPose, day: Day): Promise<AddPhotoResult> {
  // An empty or partial date (a cleared date input) must never reach the store: a row without a valid `day`
  // would break the photos list and every read that sorts by it.
  if (!isDay(day)) return { ok: false, reason: 'failed' };
  let processed;
  try {
    processed = await processImage(file);
  } catch (error) {
    return { ok: false, reason: error instanceof ImageReadError ? 'unreadable' : 'failed' };
  }
  const photo: PhotoRow = {
    id: crypto.randomUUID(),
    day,
    takenAt: Date.now(),
    pose,
    blob: processed.blob,
    thumb: processed.thumb,
    width: processed.width,
    height: processed.height,
  };
  try {
    await putPhoto(photo);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof StorageFullError || isQuotaError(error) ? 'storage' : 'failed',
    };
  }
  return { ok: true, photo };
}

/** Deletes a photo and offers Undo (restores the exact stored row, bytes included). */
export async function removePhoto(photo: PhotoRow): Promise<void> {
  const snapshot = await deletePhoto(photo.id);
  if (snapshot === null) return;
  pushToast({
    message: 'Photo deleted',
    variant: 'undo',
    action: {
      label: 'Undo',
      onAction: async () => {
        await restorePhoto(snapshot);
      },
    },
  });
}

export interface BlobItem {
  readonly id: string;
  readonly blob: Blob;
}

/**
 * Object URLs for stored blobs, created once per id and revoked when the id disappears or the screen unmounts, so
 * a long grid never leaks. Photos are immutable once stored, so an id is a stable cache key.
 */
export function useBlobUrls(items: readonly BlobItem[]): ReadonlyMap<string, string> {
  const cache = useRef(new Map<string, string>());
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(() => new Map());

  useEffect(() => {
    const ids = new Set(items.map((item) => item.id));
    let changed = false;
    for (const item of items) {
      if (!cache.current.has(item.id)) {
        cache.current.set(item.id, URL.createObjectURL(item.blob));
        changed = true;
      }
    }
    for (const [id, url] of [...cache.current]) {
      if (!ids.has(id)) {
        URL.revokeObjectURL(url);
        cache.current.delete(id);
        changed = true;
      }
    }
    if (changed) setUrls(new Map(cache.current));
  }, [items]);

  useEffect(() => {
    const held = cache.current;
    return () => {
      for (const url of held.values()) URL.revokeObjectURL(url);
      held.clear();
    };
  }, []);

  return urls;
}
