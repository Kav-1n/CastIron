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
 * - A download cut by a passing network drop (K44: the device went offline and back while a chunk
 *   was in flight) is imported once more by itself when the grace ends and the browser says it is
 *   online, so the card renders without reaching its error boundary. Only one automatic retry per
 *   load: if it fails too (the file is gone after a deploy, or the network is still down), the
 *   failure counts as before. While the browser says it is offline at the end of the grace, the
 *   failure counts at once, so the card shows its error and "Try again" instead of a skeleton that
 *   waits for a network that may not come back.
 * - `preload()` imports the chunk ahead of the first render (Today's cards, PERF-START). A component that mounts
 *   after it finished renders in the same commit, with no Suspense fallback; React holds a lazy card back for up to
 *   300 ms once a fallback has shown. A preload never rejects and reports nothing: when it fails or has not finished,
 *   the component loads as described above.
 */
import {
  Component,
  createContext,
  createElement,
  lazy,
  useContext,
  useLayoutEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { CHUNK_BOUNDARY_MARK } from './caughtErrors';

const CHUNK_LOAD_ERROR_RE = new RegExp(
  [
    'Failed to fetch dynamically imported module',
    'error loading dynamically imported module',
    'Importing a module script failed',
    'Unable to preload CSS',
  ].join('|'),
);

/** Matches browser dynamic-import / Vite preload failures across Chromium, Firefox, and WebKit. */
export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_LOAD_ERROR_RE.test(error.message);
}

/**
 * Optional callback provided by a reserved Today notice slot so a hinted card that settles on
 * rendering nothing releases its reserved height at once (N7). Chunk-load failures intentionally
 * keep the reserve until `CardErrorBoundary` mounts the error card after `CHUNK_FAILURE_GRACE_MS`
 * (avoiding an up-then-down double shift, N12).
 */
export const LazySlotReleaseContext = createContext<(() => void) | null>(null);

/** Releases the enclosing reserved Today notice slot as soon as `settledEmpty` becomes true. */
export function useReleaseTodayNotice(settledEmpty: boolean): void {
  const release = useContext(LazySlotReleaseContext);
  // A layout effect, so the slot closes in the same frame as Today shows its cards (`useTodayCardReady`).
  useLayoutEffect(() => {
    if (settledEmpty) release?.();
  }, [release, settledEmpty]);
}

/** Provided by Today around a card it waits for before it shows its cards. */
export const TodayCardReadyContext = createContext<(() => void) | null>(null);

/**
 * Tells Today that this card's first reads are done, so what it draws now keeps its height. A card that draws nothing
 * is ready too.
 */
export function useTodayCardReady(ready: boolean): void {
  const report = useContext(TodayCardReadyContext);
  useLayoutEffect(() => {
    if (ready) report?.();
  }, [report, ready]);
}

/** How long a failed import waits for the page to unload before the failure counts. */
export const CHUNK_FAILURE_GRACE_MS = 1500;

/** False only when the browser says it is offline (no navigator at all counts as online). */
function online(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}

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

/**
 * Wraps a dynamic import for `React.lazy` so unload-cancelled downloads do not reject, and a download
 * cut by a passing network drop is imported once more before the failure counts.
 */
export function quietChunk<T>(load: () => Promise<T>): () => Promise<T> {
  listen();
  const attempt = (retried: boolean): Promise<T> =>
    load().catch(
      (error: unknown) =>
        new Promise<T>((resolve, reject) => {
          setTimeout(() => {
            const failure: HeldFailure = { reject, error: asError(error) };
            // The page is unloading: hold the failure instead of reporting a cancelled download.
            // It rejects if the page returns from bfcache, and is discarded with the page otherwise.
            if (leaving) {
              held.add(failure);
              return;
            }
            // Back online after a cut download: one more import, whose own failure counts (K44).
            if (!retried && online()) {
              attempt(true).then(resolve, reject);
              return;
            }
            reject(failure.error);
          }, CHUNK_FAILURE_GRACE_MS);
        }),
    );
  return () => attempt(false);
}

/** Carries a committed chunk failure from `ErrorRelay` back up through its `ChunkBoundary`. */
class RelayedChunkError extends Error {
  readonly chunkError: Error;

  constructor(chunkError: Error) {
    super(chunkError.message);
    this.name = 'RelayedChunkError';
    this.chunkError = chunkError;
  }
}

/** A component whose chunk can be fetched before it first renders. */
export type Preloadable<C> = C & { readonly preload: () => Promise<void> };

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
): Preloadable<ComponentType<LazyProps<M>>> {
  type P = LazyProps<M>;
  const typedLoad = load as unknown as () => Promise<{ readonly default: ComponentType<P> }>;
  const create = () => lazy(quietChunk(typedLoad));
  type Lazy = ReturnType<typeof create>;
  let current = create();
  let loaded: ComponentType<P> | null = null;

  // The failed lazy is swapped for a fresh one only after the failure has committed. React renders the
  // whole root again from its committed state when a concurrent render throws; a swap before that commit
  // (it used to run on a 0 ms timer, which can fire while a slow render yields) made that re-render import
  // the chunk again instead of showing the error, every grace period, without end.
  interface RelayProps {
    readonly error: Error;
    readonly failed: Lazy;
  }

  class ErrorRelay extends Component<RelayProps, { readonly relay: boolean }> {
    override state = { relay: false };

    override componentDidMount(): void {
      if (current === this.props.failed) current = create();
      this.setState({ relay: true });
    }

    override render(): ReactNode {
      if (this.state.relay) throw new RelayedChunkError(this.props.error);
      return null;
    }
  }

  interface BoundaryState {
    readonly error: Error | null;
    readonly relayed: boolean;
  }

  class ChunkBoundary extends Component<{ readonly props: P }, BoundaryState> {
    // Marker only: it hands every error on, so the root's `onCaughtError` logs it at the host boundary alone (K72).
    static readonly [CHUNK_BOUNDARY_MARK] = true;

    override state: BoundaryState = { error: null, relayed: false };

    // The lazy this boundary started with. A swap made by another instance's failure must not
    // change what a mounted boundary renders (a new type would remount its card and import the
    // chunk again); a remount (the host's "Try again", a reset key) picks up the fresh lazy.
    private readonly lazy: Lazy = current;

    static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
      if (error instanceof RelayedChunkError) return { error: error.chunkError, relayed: true };
      return { error: asError(error), relayed: false };
    }

    override render(): ReactNode {
      const { error, relayed } = this.state;
      // Committed and swapped: hand the failure to the host's error boundary.
      if (error && relayed) throw error;
      if (error) return createElement(ErrorRelay, { error, failed: this.lazy });
      return createElement(this.lazy, this.props.props);
    }
  }

  function RetryableLazy(props: P) {
    // Chosen once per mount: a preload that finishes later must not swap the type under a mounted card.
    const [ready] = useState(() => loaded);
    if (ready) return createElement(ready, props);
    return createElement(ChunkBoundary, { props });
  }
  return Object.assign(RetryableLazy, {
    preload: (): Promise<void> =>
      typedLoad().then(
        (module) => {
          loaded = module.default;
        },
        () => undefined,
      ),
  });
}

/** Test hook: forget unload state and held failures between tests. */
export function resetQuietChunkForTests(): void {
  leaving = false;
  held.clear();
}
