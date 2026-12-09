/**
 * The root's `onCaughtError` (K72): React 19 logs every error an error boundary catches, once per boundary.
 *
 * A failed `retryableLazy` chunk passes through two boundaries: its own `ChunkBoundary`, which only waits for the
 * failure to commit and hands it on, and the host's error boundary, which shows the card's error and "Try again". With
 * React's default handler that is two `console.error` lines for one failure. `ChunkBoundary` carries
 * `CHUNK_BOUNDARY_MARK`, and this handler skips what a marked boundary catches; every other caught error is logged
 * as React's default `onCaughtError` does, with `console.error`.
 *
 * The mark lives here rather than in `quietLazy.ts` so the entry chunk, which imports this file, does not pull in the
 * lazy-loading code.
 */
import type { Component } from 'react';

/** Static marker on a class error boundary that only hands its errors on, so catching one is not worth a log. */
export const CHUNK_BOUNDARY_MARK: unique symbol = Symbol('castiron.chunkBoundary');

/** What React passes to `onCaughtError` (`react-dom/client` `RootOptions`). */
export interface CaughtErrorInfo {
  readonly componentStack?: string | undefined;
  readonly errorBoundary?: Component<unknown> | null | undefined;
}

/** Whether the boundary instance's class carries `CHUNK_BOUNDARY_MARK`. */
export function isMarkedChunkBoundary(boundary: unknown): boolean {
  if (typeof boundary !== 'object' || boundary === null) return false;
  const type: unknown = boundary.constructor;
  return typeof type === 'function' && CHUNK_BOUNDARY_MARK in type;
}

/**
 * `createRoot(container, { onCaughtError })`: logs a caught error once, at the boundary that handles it. Production
 * logs exactly what React's default does, `console.error(error)`; a development build adds the component stack to the
 * same call, as React's development default shows where the error happened (B16-SYNC fix round, finding 2).
 */
export function onCaughtError(error: unknown, errorInfo: CaughtErrorInfo): void {
  if (isMarkedChunkBoundary(errorInfo.errorBoundary)) return;
  const stack = errorInfo.componentStack;
  if (import.meta.env.DEV && stack !== undefined && stack !== '') {
    console.error(error, `\nThe above error was caught by an error boundary at:${stack}`);
    return;
  }
  console.error(error);
}
