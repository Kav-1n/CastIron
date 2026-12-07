/**
 * Chunk loader for the nutrition `React.lazy` wrappers that stays quiet when the page is being left.
 *
 * Leaving Today while a card chunk is still downloading makes WebKit cancel the request, and the dynamic import then
 * rejects with "Importing a module script failed". React would hand that to an error boundary and log it, although
 * nothing is wrong: the page is going away. So a failed import waits briefly, and rejects only if the page is still
 * here, which keeps real failures (offline with no cached chunk, a deploy that removed the file) visible.
 */

/** How long a failed import waits for the page to unload before the failure counts. */
export const CHUNK_FAILURE_GRACE_MS = 1500;

let leaving = false;
let listening = false;

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  const leave = () => {
    leaving = true;
  };
  window.addEventListener('beforeunload', leave);
  window.addEventListener('pagehide', leave);
  // Back/forward cache restore: the page is live again.
  window.addEventListener('pageshow', () => {
    leaving = false;
  });
}

/** Wraps a dynamic import for `React.lazy`; see the module comment. */
export function quietChunk<T>(load: () => Promise<T>): () => Promise<T> {
  listen();
  return () =>
    load().catch(
      (error: unknown) =>
        new Promise<T>((_resolve, reject) => {
          setTimeout(() => {
            // The page is unloading: leave the promise pending instead of reporting a cancelled download.
            if (!leaving) reject(error instanceof Error ? error : new Error(String(error)));
          }, CHUNK_FAILURE_GRACE_MS);
        }),
    );
}

/** Test hook: forget the unload state between tests. */
export function resetQuietChunkForTests(): void {
  leaving = false;
}
