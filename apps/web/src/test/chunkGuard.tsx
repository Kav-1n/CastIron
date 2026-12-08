/**
 * Shared harness for the K57 "chunk guard" tests: a lazy chunk whose import rejects must stay quiet while the page
 * is leaving (WebKit cancels the in-flight download on navigation) and must reach the nearest error boundary after
 * `CHUNK_FAILURE_GRACE_MS` while the page stays active.
 *
 * A test file mocks the chunk's module with an export whose getter throws `failChunkImport()`, so the chunk's
 * `.then((mod) => mod.Export)` rejects the way a failed download does.
 *
 * **Test order matters (n3).** The lazy components are module singletons: in a `*.chunk.test.tsx` file the test that
 * calls `expectSurfacedAfterGrace` must come before the one that calls `expectHeldWhilePageLeaves`. A held failure
 * never settles, so the same `lazy()` cannot be reused after it, and a surfaced-after-held test would then wait for a
 * rejection that never comes. Vitest runs the tests of a file in order and this repo does not set `sequence.shuffle`;
 * turning shuffling on would make these files order-dependent flaky. Keep the two tests in that order, and in one
 * `describe`.
 *
 * A boundary of the code under test may show the failure with another role than the stand-in boundary below (the
 * `ChunkCardBoundary` is `role="status"`): pass `{ role: 'status' }` to the helpers then.
 */
import { Component, Suspense, type ReactElement, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS, resetQuietChunkForTests } from '@/lib/quietLazy';

/** The message a failed Vite chunk import carries in Chromium and Safari. */
const CHUNK_IMPORT_ERROR = 'Importing a module script failed.';

let importFailures = 0;

/**
 * For a throwing getter on a mocked module: `throw failChunkImport()` rejects the chunk, and lets the test know it
 * happened (a dynamic import takes real time on a loaded machine, so fake timers alone cannot).
 */
export function failChunkImport(): Error {
  importFailures += 1;
  return new Error(CHUNK_IMPORT_ERROR);
}

/** Resolves once a mocked chunk import has rejected `count` times, without moving the fake clock much. */
async function untilImportRejected(count = 1): Promise<void> {
  for (let i = 0; i < 2000 && importFailures < count; i += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
  }
  expect(importFailures).toBeGreaterThanOrEqual(count);
}

class CardBoundary extends Component<
  { readonly children: ReactNode },
  { readonly failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return <div role="alert">Couldn&apos;t load this part</div>;
  }
}

interface SurfaceOptions {
  /** The role of the element that shows the failure (default: the stand-in boundary's `alert`). */
  readonly role?: 'alert' | 'status';
}

/** Fake timers and a clean quiet-chunk state for every test in the file. */
export function useChunkGuardTimers(): void {
  beforeEach(() => {
    importFailures = 0;
    // `setImmediate` stays real so the test can wait for the (real-time) dynamic import to reject.
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    resetQuietChunkForTests();
  });
}

function mount(element: ReactElement): void {
  render(
    <CardBoundary>
      <Suspense fallback={<p>Loading chunk</p>}>{element}</Suspense>
    </CardBoundary>,
  );
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/**
 * A rejection after `pagehide` is held: no boundary, no `console.error`, the loading state stays.
 * `afterMount` drives anything the element needs before it asks for the chunk. `isStillLoading` checks the element's own loading state (it may be a placeholder, not the outer fallback).
 */
export async function expectHeldWhilePageLeaves(
  element: ReactElement,
  isStillLoading: () => boolean,
  afterMount?: () => Promise<void>,
  { role = 'alert' }: SurfaceOptions = {},
): Promise<void> {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  window.dispatchEvent(new Event('pagehide'));
  mount(element);
  await afterMount?.();
  await untilImportRejected();
  await advance(CHUNK_FAILURE_GRACE_MS * 3);
  expect(screen.queryByRole(role)).not.toBeInTheDocument();
  expect(isStillLoading()).toBe(true);
  expect(consoleError).not.toHaveBeenCalled();
}

/**
 * A rejection while the page stays active waits out the grace period and is imported once more by itself (K44);
 * when that import rejects too, the failure reaches the boundary after a second grace period.
 */
export async function expectSurfacedAfterGrace(
  element: ReactElement,
  afterMount?: () => Promise<void>,
  { role = 'alert' }: SurfaceOptions = {},
): Promise<void> {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mount(element);
  await afterMount?.();
  await untilImportRejected();
  await advance(1000);
  expect(screen.queryByRole(role)).not.toBeInTheDocument();
  // The first grace ends: one automatic re-import, which rejects as well.
  await advance(CHUNK_FAILURE_GRACE_MS - 1000);
  await untilImportRejected(2);
  await advance(1000);
  expect(screen.queryByRole(role)).not.toBeInTheDocument();
  await advance(CHUNK_FAILURE_GRACE_MS);
  expect(await screen.findByRole(role)).toBeInTheDocument();
  // Never more than one automatic retry.
  expect(importFailures).toBe(2);
  // Let the lazy component swap in its fresh `lazy()` (a 0 ms timeout), as it does before a real "Try again".
  await advance(10);
}
