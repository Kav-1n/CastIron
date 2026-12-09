import { Component, Suspense, useState, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHUNK_FAILURE_GRACE_MS,
  quietChunk,
  resetQuietChunkForTests,
  retryableLazy,
} from './quietLazy';

function pageshowEvent(persisted: boolean): Event {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: persisted });
  return event;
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
    return (
      <div role="alert">
        <p>Couldn&apos;t load card</p>
        <button
          type="button"
          onClick={() => {
            this.setState({ failed: false });
          }}
        >
          Try again
        </button>
      </div>
    );
  }
}

describe('lib/quietLazy (K36 unload guard & retryable lazy)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetQuietChunkForTests();
  });

  it('does not reach the error boundary or console.error when a chunk rejects while pagehide is set', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const LazyCard = retryableLazy(() =>
      Promise.reject(new TypeError('Importing a module script failed.')),
    );

    window.dispatchEvent(new Event('pagehide'));

    render(
      <CardBoundary>
        <Suspense fallback={<p>Loading card</p>}>
          <LazyCard />
        </Suspense>
      </CardBoundary>,
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });

    expect(screen.getByText('Loading card')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('surfaces a real failure on a visible page so Try again can retry and recover', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let online = false;
    const load = vi.fn(() =>
      online
        ? Promise.resolve({ default: () => <p>Loaded body</p> })
        : Promise.reject(new TypeError('Importing a module script failed.')),
    );
    const LazyCard = retryableLazy(load);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });

    render(
      <CardBoundary>
        <Suspense fallback={<p>Loading card</p>}>
          <LazyCard />
        </Suspense>
      </CardBoundary>,
    );

    // First failure, one automatic re-import (K44), which fails too: the error card shows.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });

    const retryBtn = await screen.findByRole('button', { name: 'Try again' });
    expect(load).toHaveBeenCalledTimes(2);

    online = true;
    await user.click(retryBtn);
    expect(await screen.findByText('Loaded body')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('re-imports a cut download once by itself and renders without the error boundary (K44)', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const load = vi
      .fn<() => Promise<{ default: () => ReactNode }>>()
      .mockRejectedValueOnce(new TypeError('Importing a module script failed.'))
      .mockResolvedValue({ default: () => <p>Loaded body</p> });
    const LazyCard = retryableLazy(load);

    render(
      <CardBoundary>
        <Suspense fallback={<p>Loading card</p>}>
          <LazyCard />
        </Suspense>
      </CardBoundary>,
    );

    expect(screen.getByText('Loading card')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    });
    expect(await screen.findByText('Loaded body')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('shows the error card without another import even when timers run inside the failing render (R1)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // A slow render can yield to the event loop between the boundary catching the failure and React's synchronous
    // re-render of the root. Run any timer set during getDerivedStateFromError at once to reproduce that: a lazy
    // swapped before the error commits would be imported again by the re-render instead of showing the error.
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (
        timeout === 0 &&
        typeof handler === 'function' &&
        new Error().stack?.includes('getDerivedStateFromError') === true
      ) {
        (handler as () => void)();
        return 0;
      }
      return realSetTimeout(handler, timeout, ...args);
    }) as typeof globalThis.setTimeout);
    const load = vi.fn(() => Promise.reject(new TypeError('Importing a module script failed.')));
    const LazyCard = retryableLazy(load);

    render(
      <CardBoundary>
        <Suspense fallback={<p>Loading card</p>}>
          <LazyCard />
        </Suspense>
      </CardBoundary>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 6);
    });

    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps a mounted instance on its own lazy when another instance fails and swaps in a fresh one (R1F)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Counter({ label, crash }: { readonly label: string; readonly crash: boolean }) {
      const [count, setCount] = useState(0);
      if (crash) throw new Error('Card render failed');
      return (
        <button
          type="button"
          onClick={() => {
            setCount((c) => c + 1);
          }}
        >
          {label} {count}
        </button>
      );
    }
    const load = vi.fn(() => Promise.resolve({ default: Counter }));
    const LazyCard = retryableLazy(load);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });

    function Page() {
      const [crash, setCrash] = useState(false);
      const [, setRenders] = useState(0);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setCrash((c) => !c);
            }}
          >
            Toggle crash
          </button>
          <button
            type="button"
            onClick={() => {
              setRenders((n) => n + 1);
            }}
          >
            Re-render
          </button>
          <CardBoundary>
            <Suspense fallback={<p>Loading first</p>}>
              <LazyCard label="First" crash={crash} />
            </Suspense>
          </CardBoundary>
          <CardBoundary>
            <Suspense fallback={<p>Loading second</p>}>
              <LazyCard label="Second" crash={false} />
            </Suspense>
          </CardBoundary>
        </>
      );
    }

    render(<Page />);
    await user.click(await screen.findByRole('button', { name: 'Second 0' }));
    expect(screen.getByRole('button', { name: 'Second 1' })).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);

    // The first card fails: its boundary swaps in a fresh lazy and the host shows its error card.
    await user.click(screen.getByRole('button', { name: 'Toggle crash' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();

    // The second card stays on the lazy it started with: no remount (its count survives), no new import.
    await user.click(screen.getByRole('button', { name: 'Re-render' }));
    expect(screen.getByRole('button', { name: 'Second 1' })).toBeInTheDocument();
    expect(screen.queryByText('Loading second')).not.toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);

    // "Try again" remounts the first card's boundary, which picks up the fresh lazy and imports again.
    await user.click(screen.getByRole('button', { name: 'Toggle crash' }));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'First 0' })).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Second 1' })).toBeInTheDocument();
  });

  it('retries at most once: a failed re-import rejects after its own grace, with no third import', async () => {
    const err = new TypeError('Importing a module script failed.');
    const load = vi.fn(() => Promise.reject(err));
    const onRejected = vi.fn();
    const promise = quietChunk(load)().catch((e: unknown) => {
      onRejected(e);
    });

    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    expect(load).toHaveBeenCalledTimes(2);
    expect(onRejected).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    await promise;
    expect(onRejected).toHaveBeenCalledWith(err);

    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 4);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('rejects after one grace without a re-import while the browser is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const err = new TypeError('Importing a module script failed.');
    const load = vi.fn(() => Promise.reject(err));
    const onRejected = vi.fn();
    const promise = quietChunk(load)().catch((e: unknown) => {
      onRejected(e);
    });

    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    await promise;
    expect(onRejected).toHaveBeenCalledWith(err);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('holds a failed re-import when pagehide fires during its grace', async () => {
    const err = new TypeError('Importing a module script failed.');
    const load = vi.fn(() => Promise.reject(err));
    const onRejected = vi.fn();
    const promise = quietChunk(load)().catch((e: unknown) => {
      onRejected(e);
    });

    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    expect(load).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    expect(onRejected).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(2);

    window.dispatchEvent(pageshowEvent(true));
    await promise;
    expect(onRejected).toHaveBeenCalledWith(err);
  });

  it('rejects a held failure when restored from back/forward cache (pageshow persisted)', async () => {
    const err = new TypeError('Importing a module script failed.');
    const onRejected = vi.fn();
    const promise = quietChunk(() => Promise.reject(err))().catch((e: unknown) => {
      onRejected(e);
    });

    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2);
    expect(onRejected).not.toHaveBeenCalled();

    window.dispatchEvent(pageshowEvent(true));
    await promise;
    expect(onRejected).toHaveBeenCalledWith(err);
  });
});
