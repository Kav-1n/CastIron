import { Component, Suspense, type ReactNode } from 'react';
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

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2);
    });

    const retryBtn = await screen.findByRole('button', { name: 'Try again' });
    expect(load).toHaveBeenCalledTimes(1);

    online = true;
    await user.click(retryBtn);
    expect(await screen.findByText('Loaded body')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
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
