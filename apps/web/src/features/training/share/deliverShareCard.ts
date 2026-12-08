/**
 * Share & download delivery for the Workout Share Card PNG (PRD TR-11).
 *
 * - Prefers Web Share API with files when `navigator.canShare?.({ files })` returns `true`.
 * - A user-cancelled share (`DOMException` with `name === 'AbortError'`) resolves quietly as
 *   `{ method: 'cancelled' }` without triggering a download or an error toast.
 * - Falls back to an `<a download="castiron-workout-<day>.png">` click using
 *   `URL.createObjectURL(blob)` followed by `URL.revokeObjectURL(url)` right after the click.
 */
import type { Day } from '@castiron/core/schema';

export type ShareDeliveryResult =
  | { readonly method: 'shared'; readonly fileName: string }
  | { readonly method: 'downloaded'; readonly fileName: string }
  | { readonly method: 'cancelled'; readonly fileName: string };

export function shareCardFileName(day: Day): string {
  return `castiron-workout-${day}.png`;
}

export interface DeliverShareCardOptions {
  readonly blob: Blob;
  readonly day: Day;
  readonly title: string;
  readonly nav?: Pick<Navigator, 'canShare' | 'share'>;
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { readonly name: unknown }).name === 'AbortError'
  );
}

/**
 * Triggers native file share when `canShare({ files })` is true, or downloads
 * `castiron-workout-<day>.png` and revokes the object URL immediately after the click.
 */
export async function deliverShareCardPng(
  options: DeliverShareCardOptions,
): Promise<ShareDeliveryResult> {
  const { blob, day, title } = options;
  const fileName = shareCardFileName(day);
  const nav = options.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);

  if (nav && typeof nav.canShare === 'function' && typeof nav.share === 'function') {
    const file = new File([blob], fileName, { type: 'image/png' });
    let canShareFiles: boolean;
    try {
      canShareFiles = nav.canShare({ files: [file] });
    } catch {
      canShareFiles = false;
    }

    if (canShareFiles) {
      try {
        await nav.share({ files: [file], title });
        return { method: 'shared', fileName };
      } catch (err) {
        if (isAbortError(err)) {
          return { method: 'cancelled', fileName };
        }
        // Any non-abort Web Share failure falls through to the download fallback.
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
  return { method: 'downloaded', fileName };
}
