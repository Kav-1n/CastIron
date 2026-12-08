import { createElement, type FunctionComponent } from 'react';
import { errorCode, log } from '@/lib/log';

const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/;

let unloading = false;
let listening = false;
const guarded = new WeakSet<object>();

function initListeners(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('pagehide', () => {
    unloading = true;
  });
  window.addEventListener('pageshow', () => {
    unloading = false;
  });
  // Never call event.preventDefault(): Vite turns a prevented preload error into a resolved
  // undefined module instead of letting lazyRouteComponent / RouteErrorScreen handle the failure.
  window.addEventListener('vite:preloadError', (event) => {
    if (unloading) return;
    const payload = (event as Event & { readonly payload?: unknown }).payload;
    log('warn', 'app', 'route.preload_failed', { error: errorCode(payload) });
  });
}

/** True after `pagehide` fires until a subsequent `pageshow` (e.g. bfcache restore). */
export function isPageUnloading(): boolean {
  initListeners();
  return unloading;
}

/** Matches browser dynamic-import / Vite preload failures across Chromium, Firefox, and WebKit. */
export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR_RE.test(error.message);
}

/** Ensures `pagehide`, `pageshow`, and `vite:preloadError` listeners are attached once. */
export function installPreloadErrorLogger(): void {
  initListeners();
}

export type PreloadableRouteComponent<P extends object = Record<string, never>> =
  FunctionComponent<P> & {
    preload?: () => Promise<void> | undefined;
  };

/**
 * Wraps a TanStack Router `lazyRouteComponent` so that while the page is unloading (`pagehide`),
 * an import aborted by an outgoing navigation neither triggers `lazyRouteComponent`'s
 * `window.location.reload()` on the old URL nor throws into `CatchBoundary` / React's error log.
 */
export function guardLazyRouteComponent<P extends object>(
  comp: PreloadableRouteComponent<P>,
): PreloadableRouteComponent<P> {
  initListeners();
  if (guarded.has(comp) || typeof comp.preload !== 'function') return comp;

  const Guarded = function GuardedLazyRoute(props: P) {
    return unloading ? null : createElement(comp, props);
  } as PreloadableRouteComponent<P>;

  Object.defineProperty(Guarded, 'preload', {
    configurable: true,
    get: () => (unloading ? undefined : comp.preload),
    set: (value: (() => Promise<void> | undefined) | undefined) => {
      if (value === undefined) delete comp.preload;
      else comp.preload = value;
    },
  });

  guarded.add(Guarded);
  return Guarded;
}

/** Test hook: reset `pagehide` unload state between unit tests. */
export function resetRouteChunkGuardForTests(): void {
  unloading = false;
}
