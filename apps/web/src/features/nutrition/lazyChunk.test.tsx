import { Component, Suspense, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHUNK_FAILURE_GRACE_MS,
  quietChunk,
  resetQuietChunkForTests,
  retryableLazy,
} from './lazyChunk';

function pageshow(persisted: boolean): Event {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: persisted });
  return event;
}

describe('quietChunk', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetQuietChunkForTests();
  });

  it('passes a loaded module through unchanged', async () => {
    const mod = { default: () => null };
    await expect(quietChunk(() => Promise.resolve(mod))()).resolves.toBe(mod);
  });

  it('reports a failed import after the grace period and one re-import while the page stays', async () => {
    const failure = new TypeError('Importing a module script failed.');
    const settled = vi.fn();
    const load = vi.fn(() => Promise.reject(failure));
    const result = quietChunk(load)().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    // The grace ended online: one automatic re-import (K44), which fails too.
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(settled).toHaveBeenCalledWith(failure);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('resolves with the re-imported module when the first download was cut', async () => {
    const mod = { default: () => null };
    const load = vi
      .fn<() => Promise<typeof mod>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValue(mod);
    const result = quietChunk(load)();
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    await expect(result).resolves.toBe(mod);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('reports the failure after one grace period, without a re-import, while offline', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const failure = new TypeError('Importing a module script failed.');
    const settled = vi.fn();
    const load = vi.fn(() => Promise.reject(failure));
    const result = quietChunk(load)().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    await result;
    expect(settled).toHaveBeenCalledWith(failure);
    expect(load).toHaveBeenCalledTimes(1);
    onLine.mockRestore();
  });

  it('holds the failure while the page is unloading, so a cancelled download is not logged', async () => {
    const settled = vi.fn();
    void quietChunk(() =>
      Promise.reject(new TypeError('Importing a module script failed.')),
    )().then(settled, settled);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 4);
    expect(settled).not.toHaveBeenCalled();
  });

  it('rejects a held failure when the page comes back from the back/forward cache', async () => {
    const failure = new TypeError('Importing a module script failed.');
    const settled = vi.fn();
    const result = quietChunk(() => Promise.reject(failure))().catch((error: unknown) => {
      settled(error);
    });
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2);
    expect(settled).not.toHaveBeenCalled();
    window.dispatchEvent(pageshow(true));
    await result;
    expect(settled).toHaveBeenCalledWith(failure);
  });

  it('ignores beforeunload, which can fire without the page leaving', async () => {
    window.dispatchEvent(new Event('beforeunload'));
    const settled = vi.fn();
    const result = quietChunk(() => Promise.reject(new Error('gone')))().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2);
    await result;
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('reports failures again after the page is shown', async () => {
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(pageshow(false));
    const settled = vi.fn();
    const result = quietChunk(() => Promise.reject(new Error('gone')))().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2);
    await result;
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('wraps a non-Error rejection in an Error', async () => {
    const settled = vi.fn();
    // A thrown string, as some loaders do; the wrapper must still reject with an Error.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    const result = quietChunk(() => Promise.reject('plain'))().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2);
    await result;
    expect(settled.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });
});

class TestBoundary extends Component<{ readonly children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <button
        type="button"
        onClick={() => {
          this.setState({ failed: false });
        }}
      >
        Try again
      </button>
    );
  }
}

describe('retryableLazy', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // React logs the caught chunk error; this test expects it.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetQuietChunkForTests();
  });

  it('imports the chunk again when the error boundary retries', async () => {
    let online = false;
    const load = vi.fn(() =>
      online
        ? Promise.resolve({ default: ({ label }: { readonly label: string }) => <p>{label}</p> })
        : Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    );
    const Card = retryableLazy(load);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });

    render(
      <TestBoundary>
        <Suspense fallback={<p>Loading</p>}>
          <Card label="Nutrition card" />
        </Suspense>
      </TestBoundary>,
    );
    expect(screen.getByText('Loading')).toBeInTheDocument();
    // Two imports (the first and its one automatic re-import), then the error card: no loop.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    const tryAgain = await screen.findByRole('button', { name: 'Try again' });
    expect(load).toHaveBeenCalledTimes(2);

    online = true;
    await user.click(tryAgain);
    expect(await screen.findByText('Nutrition card')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(3);
  });
});
