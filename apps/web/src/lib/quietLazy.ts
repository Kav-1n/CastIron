/**
 * Unload-quiet, retryable chunk loading for component-level `React.lazy` wrappers (K36).
 *
 * Leaving a page while a lazy chunk is still downloading causes WebKit to cancel the request and
 * reject the dynamic import with "Importing a module script failed." React would otherwise hand
 * that error to an error boundary and log it via `console.error`, even though the page is going
 * away. A failed import therefore waits briefly (`CHUNK_FAILURE_GRACE_MS`) and rejects only if the
 * page is still active, keeping real failures (offline with no cached chunk, stale deploy) visible
 * with each card's "Try again" recovery path.
 *
 * - `pagehide` marks the page as leaving and `pageshow` clears it (`beforeunload` is ignored since
 *   it can fire for cancelled prompts or download links).
 * - Failures held during unload are rejected if the page returns from bfcache (`pageshow` with
 *   `persisted: true`), so cards show their error and "Try again" rather than a stuck skeleton.
 * - `retryableLazy` swaps in a fresh `React.lazy` after a rejection so "Try again" retries the
 *   import instead of re-throwing React's cached rejection.
 */
import {
  Component,
  createContext,
  createElement,
  lazy,
  useContext,
  useEffect,
  type ComponentType,
  type ReactNode,
} from 'react';

/**
 * Optional callback provided by a reserved Today notice slot so a hinted card that settles on
 * rendering nothing, or whose lazy chunk fails to load, releases its reserved height at once (N7).
 */
export const LazySlotReleaseContext = createContext<(() => void) | null>(null);

/** Releases the enclosing reserved Today notice slot as soon as `settledEmpty` becomes true. */
export function useReleaseTodayNotice(settledEmpty: boolean): void {
  const release = useContext(LazySlotReleaseContext);
  useEffect(() => {
    if (settledEmpty) release?.();
  }, [release, settledEmpty]);
}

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
    // Restored from the back/forward cache: failures held back while leaving count now.
    if (!event.persisted) return;
    const failures = [...held];
    held.clear();
    for (const failure of failures) failure.reject(failure.error);
  });
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** Wraps a dynamic import for `React.lazy` so unload-cancelled downloads do not reject. */
export function quietChunk<T>(load: () => Promise<T>): () => Promise<T> {
  listen();
  return () =>
    load().catch(
      (error: unknown) =>
        new Promise<T>((_resolve, reject) => {
          setTimeout(() => {
            const failure: HeldFailure = { reject, error: asError(error) };
            // The page is unloading: hold the failure instead of reporting a cancelled download.
            // It rejects if the page returns from bfcache, and is discarded with the page otherwise.
            if (leaving) held.add(failure);
            else reject(failure.error);
          }, CHUNK_FAILURE_GRACE_MS);
        }),
    );
}

/**
 * `React.lazy` for a chunk that can be retried: the import is wrapped in `quietChunk`, and a
 * failed chunk swaps in a fresh `React.lazy` so the host error boundary's "Try again" re-imports.
 */
type LazyProps<M> = [M] extends [never]
  ? Record<string, never>
  : M extends { readonly default: ComponentType<infer P> }
    ? P extends object
      ? P
      : Record<string, never>
    : Record<string, never>;

export function retryableLazy<M extends { readonly default: ComponentType<never> }>(
  load: () => Promise<M>,
): ComponentType<LazyProps<M>> {
  type P = LazyProps<M>;
  const typedLoad = load as unknown as () => Promise<{ readonly default: ComponentType<P> }>;
  const errorListeners = new Set<() => void>();
  let chunkFailed = false;
  const create = () => {
    chunkFailed = false;
    return lazy(
      quietChunk(() =>
        typedLoad().then(
          (mod) => {
            errorListeners.clear();
            return mod;
          },
          (err: unknown) => {
            chunkFailed = true;
            for (const fn of errorListeners) fn();
            errorListeners.clear();
            throw err;
          },
        ),
      ),
    );
  };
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
      if (this.state.error) throw this.state.error;
      return createElement(current, this.props.props);
    }
  }

  function RetryableLazy(props: P) {
    const onError = useContext(LazySlotReleaseContext);
    if (onError) {
      if (chunkFailed) queueMicrotask(onError);
      else errorListeners.add(onError);
    }
    useEffect(
      () => () => {
        if (onError) errorListeners.delete(onError);
      },
      [onError],
    );
    return createElement(ChunkBoundary, { props });
  }
  return RetryableLazy;
}

/** Test hook: forget unload state and held failures between tests. */
export function resetQuietChunkForTests(): void {
  leaving = false;
  held.clear();
}
