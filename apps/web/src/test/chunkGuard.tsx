/**
 * Shared harness for the K57 "chunk guard" tests: a lazy chunk whose import rejects must stay quiet while the page
 * is leaving (WebKit cancels the in-flight download on navigation) and must reach the nearest error boundary after
 * `CHUNK_FAILURE_GRACE_MS` while the page stays active.
 *
 * A test file mocks the chunk's module with an export whose getter throws `failChunkImport()`, so the chunk's
 * `.then((mod) => mod.Export)` rejects the way a failed download does.
 *
 * The lazy components are module singletons: run `expectSurfacedAfterGrace` before `expectHeldWhilePageLeaves` in a
 * file (a held failure never settles, so the same `lazy()` could not be reused after it).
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

/** Resolves once a mocked chunk import has rejected, without moving the fake clock much. */
async function untilImportRejected(): Promise<void> {
  for (let i = 0; i < 2000 && importFailures === 0; i += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
  }
  expect(importFailures).toBeGreaterThan(0);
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
): Promise<void> {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  window.dispatchEvent(new Event('pagehide'));
  mount(element);
  await afterMount?.();
  await untilImportRejected();
  await advance(CHUNK_FAILURE_GRACE_MS * 3);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(isStillLoading()).toBe(true);
  expect(consoleError).not.toHaveBeenCalled();
}

/** A rejection while the page stays active waits out the grace period, then reaches the boundary. */
export async function expectSurfacedAfterGrace(
  element: ReactElement,
  afterMount?: () => Promise<void>,
): Promise<void> {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mount(element);
  await afterMount?.();
  await untilImportRejected();
  await advance(1000);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await advance(CHUNK_FAILURE_GRACE_MS);
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  // Let the lazy component swap in its fresh `lazy()` (a 0 ms timeout), as it does before a real "Try again".
  await advance(10);
}
