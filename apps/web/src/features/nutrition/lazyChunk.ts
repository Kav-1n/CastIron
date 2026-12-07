/**
 * Chunk loading for the nutrition `React.lazy` wrappers: quiet while the page is being left, and retryable.
 *
 * Leaving Today while a card chunk is still downloading makes WebKit cancel the request, and the dynamic import then
 * rejects with "Importing a module script failed". React would hand that to an error boundary and log it, although
 * nothing is wrong: the page is going away. So a failed import waits briefly and rejects only if the page is still
 * here, which keeps real failures (offline with no cached chunk, a deploy that removed the file) visible.
 *
 * - `pagehide` marks the page as leaving and `pageshow` clears it. (`beforeunload` is not used: it also fires for a
 *   cancelled prompt or a download link, after which the page stays and a later failure would never show.)
 * - A failure held back while leaving is not dropped: when the page comes back from the back/forward cache
 *   (`pageshow` with `persisted`), it rejects, so the card shows its error and "Try again" instead of a skeleton.
 * - `retryableLazy` swaps in a fresh `React.lazy` after a rejection. React caches a rejected lazy for good, so without
 *   this the error boundary's "Try again" would re-throw the old error and never import again.
 */
import { Component, createElement, lazy, type ComponentType, type ReactNode } from 'react';

/** How long a failed import waits for the page to unload before the failure counts. */
export const CHUNK_FAILURE_GRACE_MS = 1500;

interface HeldFailure {
  readonly reject: (error: Error) => void;
  readonly error: Error;
}

let leaving = false;
let listening = false;
const held = new Set<HeldFailure>();

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('pagehide', () => {
    leaving = true;
  });
  window.addEventListener('pageshow', (event: PageTransitionEvent) => {
    leaving = false;
    // Restored from the back/forward cache: the failures held back while leaving count now.
    if (!event.persisted) return;
    const failures = [...held];
    held.clear();
    for (const failure of failures) failure.reject(failure.error);
  });
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** Wraps a dynamic import for `React.lazy`; see the module comment. */
export function quietChunk<T>(load: () => Promise<T>): () => Promise<T> {
  listen();
  return () =>
    load().catch(
      (error: unknown) =>
        new Promise<T>((_resolve, reject) => {
          setTimeout(() => {
            const failure: HeldFailure = { reject, error: asError(error) };
            // The page is unloading: hold the failure instead of reporting a cancelled download. It rejects if the
            // page is restored from the back/forward cache, and is simply discarded with the page otherwise.
            if (leaving) held.add(failure);
            else reject(failure.error);
          }, CHUNK_FAILURE_GRACE_MS);
        }),
    );
}

/**
 * `React.lazy` for a chunk that can be retried: the import is wrapped in `quietChunk`, and a failed chunk replaces the
 * lazy component so the next mount (the host error boundary's "Try again") imports the chunk again.
 *
 * The swap happens when the failure reaches a small inner boundary, which passes the error straight on to the host
 * boundary, and it is deferred to the next task. Swapping at once would not work: React renders the failed subtree
 * again before it commits the error, would find the fresh lazy, and import again in a loop without showing the error.
 */
export function retryableLazy<P extends object>(
  load: () => Promise<{ readonly default: ComponentType<P> }>,
): ComponentType<P> {
  const create = () => lazy(quietChunk(load));
  let current = create();

  class ChunkBoundary extends Component<{ readonly props: P }, { readonly error: Error | null }> {
    override state: { readonly error: Error | null } = { error: null };

    static getDerivedStateFromError(error: unknown): { error: Error } {
      const failed = current;
      setTimeout(() => {
        if (current === failed) current = create();
      }, 0);
      return { error: asError(error) };
    }

    override render(): ReactNode {
      // Rethrown, so the host boundary shows its error card; its "Try again" mounts a new boundary and lazy.
      if (this.state.error) throw this.state.error;
      return createElement(current, this.props.props);
    }
  }

  function RetryableLazy(props: P) {
    return createElement(ChunkBoundary, { props });
  }
  return RetryableLazy;
}

/** Test hook: forget the unload state and held failures between tests. */
export function resetQuietChunkForTests(): void {
  leaving = false;
  held.clear();
}
