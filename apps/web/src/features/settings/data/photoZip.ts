/**
 * Streaming progress-photo `.zip` export (`B8.md` deliverable 8, `B8-review.md` #7).
 *
 * Lazily imports `fflate` (`Zip` + `ZipPassThrough`), reads one photo blob at a time from `@/db`,
 * validates `isDay(day)`, `PHOTO_POSES`, and `UUID_RE` before constructing entry names so corrupted
 * or untrusted fields can never traverse paths (`../`), and appends `photos.json`.
 */
import { UUID_RE, isDay } from '@castiron/core/schema';
import {
  PHOTO_POSES,
  getPhoto,
  listPhotos,
  type CastironDb,
  type PhotoPose,
  type PhotoRow,
} from '@/db';
import { todayDay } from '@/lib/dates';
import { log } from '@/lib/log';

export interface PhotoManifestEntry {
  readonly id: string;
  readonly day: string;
  readonly takenAt: number;
  readonly pose: PhotoPose;
  readonly width: number;
  readonly height: number;
}

export interface PhotoZipResult {
  readonly file: File;
  readonly exportedCount: number;
  readonly skippedCount: number;
}

export function isValidPhotoEntryFields(
  row: Pick<PhotoRow, 'id' | 'day' | 'pose'>,
): row is Pick<PhotoRow, 'id' | 'day'> & { readonly pose: PhotoPose } {
  return (
    isDay(row.day) &&
    (PHOTO_POSES as readonly string[]).includes(row.pose) &&
    UUID_RE.test(row.id)
  );
}

export function buildPhotoZipEntryName(row: Pick<PhotoRow, 'id' | 'day' | 'pose'>): string | null {
  if (!isValidPhotoEntryFields(row)) return null;
  return `photos/${row.day}_${row.pose}_${row.id}.jpg`;
}

async function readPhotoBytes(raw: unknown): Promise<Uint8Array | null> {
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw);
  }
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'arrayBuffer' in raw &&
    typeof (raw as { readonly arrayBuffer?: unknown }).arrayBuffer === 'function'
  ) {
    const buf = await (raw as { readonly arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer();
    return new Uint8Array(buf);
  }
  return null;
}
export async function exportPhotosZip(options?: {
  readonly now?: Date;
  readonly db?: CastironDb;
  readonly onProgress?: (completed: number, total: number) => void;
}): Promise<PhotoZipResult> {
  const { Zip, ZipPassThrough, strToU8 } = await import('fflate');
  const rows = await listPhotos({}, options?.db);
  const total = rows.length;

  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let zipError: unknown = null;

  const zip = new Zip((err, data) => {
    if (err) {
      zipError = err;
      return;
    }
    // Copy chunk into a plain ArrayBuffer-backed Uint8Array for File constructor compatibility.
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    chunks.push(copy);
  });

  const manifest: PhotoManifestEntry[] = [];
  let skippedCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const summary = rows[i];
    if (!summary) continue;

    const entryName = buildPhotoZipEntryName(summary);
    if (!entryName) {
      skippedCount += 1;
      log('warn', 'transfer', 'export.photoSkipped', { reason: 'invalidFields' });
      options?.onProgress?.(i + 1, total);
      continue;
    }

    const full = await getPhoto(summary.id, options?.db);
    const bytes = full ? await readPhotoBytes(full.blob) : null;
    if (!full || !bytes) {
      skippedCount += 1;
      log('warn', 'transfer', 'export.photoSkipped', { reason: 'missingBlob' });
      options?.onProgress?.(i + 1, total);
      continue;
    }

    const entry = new ZipPassThrough(entryName);
    zip.add(entry);
    entry.push(bytes, true);
    if (zipError !== null) {
      throw zipError instanceof Error ? zipError : new Error('Photo ZIP stream failed');
    }

    manifest.push({
      id: full.id,
      day: full.day,
      takenAt: full.takenAt,
      pose: full.pose,
      width: full.width,
      height: full.height,
    });
    options?.onProgress?.(i + 1, total);
  }

  const manifestEntry = new ZipPassThrough('photos.json');
  zip.add(manifestEntry);
  manifestEntry.push(strToU8(JSON.stringify(manifest, null, 2)), true);
  zip.end();

  if (zipError !== null) {
    throw zipError instanceof Error ? zipError : new Error('Photo ZIP finalization failed');
  }

  const datePart = todayDay(options?.now ?? new Date());
  const filename = `castiron-photos-${datePart}.zip`;
  const file = new File(chunks, filename, { type: 'application/zip' });

  log('info', 'transfer', 'export.photosZip', {
    exported: manifest.length,
    skipped: skippedCount,
  });

  return {
    file,
    exportedCount: manifest.length,
    skippedCount,
  };
}
