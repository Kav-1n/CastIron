import { Component, Suspense, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_BOUNDARY_MARK, isMarkedChunkBoundary, onCaughtError } from './caughtErrors';
import { CHUNK_FAILURE_GRACE_MS, resetQuietChunkForTests, retryableLazy } from './quietLazy';

class HostBoundary extends Component<
  { readonly children: ReactNode },
  { readonly failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? <p role="alert">Couldn&apos;t load card</p> : this.props.children;
  }
}

class MarkedBoundary extends Component<{ readonly children?: ReactNode }> {
  static readonly [CHUNK_BOUNDARY_MARK] = true;

  override render(): ReactNode {
    return this.props.children;
  }
}

describe('lib/caughtErrors (K72 one log per caught chunk failure)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('recognises an instance of a marked class and nothing else', () => {
    expect(isMarkedChunkBoundary(new MarkedBoundary({}))).toBe(true);
    expect(isMarkedChunkBoundary(new HostBoundary({ children: null }))).toBe(false);
    expect(isMarkedChunkBoundary(null)).toBe(false);
    expect(isMarkedChunkBoundary(undefined)).toBe(false);
  });

  it('skips the log for an error a marked ChunkBoundary caught', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    onCaughtError(new TypeError('Failed to fetch dynamically imported module'), {
      componentStack: '\n    at ChunkBoundary',
      errorBoundary: new MarkedBoundary({}),
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('logs every other caught error with console.error, as React does by default', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const hostError = new Error('card crashed');
    onCaughtError(hostError, {
      componentStack: '',
      errorBoundary: new HostBoundary({ children: null }),
    });
    const bare = new Error('no boundary instance');
    onCaughtError(bare, { componentStack: '', errorBoundary: null });
    onCaughtError('thrown string', {});
    expect(consoleError.mock.calls).toEqual([[hostError], [bare], ['thrown string']]);
  });

  it('adds the component stack to the same single call in a development build (fix round, finding 2)', () => {
    vi.stubEnv('DEV', true);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const hostError = new Error('card crashed');
    const componentStack = '\n    at NutritionCard\n    at HostBoundary';
    onCaughtError(hostError, {
      componentStack,
      errorBoundary: new HostBoundary({ children: null }),
    });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0]?.[0]).toBe(hostError);
    expect(consoleError.mock.calls[0]?.[1]).toContain(componentStack);
    expect(consoleError.mock.calls[0]).toHaveLength(2);
  });

  it('logs only the error in a production build, exactly as React does (fix round, finding 2)', () => {
    vi.stubEnv('DEV', false);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const hostError = new Error('card crashed');
    onCaughtError(hostError, {
      componentStack: '\n    at NutritionCard\n    at HostBoundary',
      errorBoundary: new HostBoundary({ children: null }),
    });
    expect(consoleError.mock.calls).toEqual([[hostError]]);
  });
});

describe('a failing retryableLazy card under a root with onCaughtError', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetQuietChunkForTests();
  });

  async function renderFailingCard(withHandler: boolean): Promise<unknown[][]> {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new TypeError('Failed to fetch dynamically imported module: /assets/Card.js');
    const LazyCard = retryableLazy(() => Promise.reject(failure));
    render(
      <HostBoundary>
        <Suspense fallback={<p>Loading card</p>}>
          <LazyCard />
        </Suspense>
      </HostBoundary>,
      withHandler ? { onCaughtError } : {},
    );
    // The failure, the one automatic re-import (K44) and its failure: the host shows its error card.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load card");
    // React's development handler logs a format string first, with the error as an argument.
    return consoleError.mock.calls.filter((args) => args.includes(failure));
  }

  it('logs the chunk error once, from the host boundary', async () => {
    expect(await renderFailingCard(true)).toHaveLength(1);
  });

  it("logs it at every boundary with React's default handler (the K72 double log)", async () => {
    expect((await renderFailingCard(false)).length).toBeGreaterThan(1);
  });
});
