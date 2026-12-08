/**
 * File-saving helper shared by `/data` exports and recovery-kit `.txt` downloads (B8 deliverable 8).
 *
 * Uses Web Share (`navigator.share({ files: [file] })`) when `navigator.canShare?.({ files: [file] })`
 * reports support (iOS Safari / PWA). User-cancelled shares (`AbortError`) return `'cancelled'`
 * silently; any other share rejection (for example `NotAllowedError` on iOS when transient user
 * activation expired while building a large ZIP) falls through to the `<a download>` anchor path so
 * a built file can still be saved. Anchor blob URLs are revoked after 60 seconds — never
 * synchronously right after `click()`, which would break WebKit downloads.
 */
import { errorCode, log } from '@/lib/log';

export const URL_REVOKE_DELAY_MS = 60_000;

export type DownloadOutcome = 'shared' | 'downloaded' | 'cancelled';

function isAbortError(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (typeof err === 'object' && err !== null && 'name' in err) {
    return (err as { readonly name?: unknown }).name === 'AbortError';
  }
  return false;
}

export async function saveDownloadFile(file: File): Promise<DownloadOutcome> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    let shareSupported: boolean;
    try {
      shareSupported = navigator.canShare({ files: [file] });
    } catch {
      shareSupported = false;
    }
    if (shareSupported) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (err) {
        if (isAbortError(err)) return 'cancelled';
        log('warn', 'settings', 'download.shareFallback', { error: errorCode(err) });
      }
    }
  }

  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.hidden = true;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, URL_REVOKE_DELAY_MS);
  }
  return 'downloaded';
}
