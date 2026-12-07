import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS, quietChunk, resetQuietChunkForTests } from './lazyChunk';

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

  it('reports a failed import after the grace period while the page stays', async () => {
    const failure = new TypeError('Importing a module script failed.');
    const settled = vi.fn();
    const result = quietChunk(() => Promise.reject(failure))().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(settled).toHaveBeenCalledWith(failure);
  });

  it('stays pending when the page is unloading, so a cancelled download is not logged', async () => {
    const settled = vi.fn();
    void quietChunk(() =>
      Promise.reject(new TypeError('Importing a module script failed.')),
    )().then(settled, settled);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 4);
    expect(settled).not.toHaveBeenCalled();
  });

  it('reports failures again after a back/forward cache restore', async () => {
    window.dispatchEvent(new Event('beforeunload'));
    window.dispatchEvent(new Event('pageshow'));
    const settled = vi.fn();
    const result = quietChunk(() => Promise.reject(new Error('gone')))().catch((error: unknown) => {
      settled(error);
    });
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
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
    await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    await result;
    expect(settled.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });
});
