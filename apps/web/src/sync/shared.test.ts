import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  awaitClientVersion,
  bootedVersion,
  CLIENT_VERSION_WAIT_MS,
  getClientVersion,
  hasBootListeners,
  holdBootListeners,
  importDepsFirst,
  noteBoot,
  releaseBootListeners,
  resetBootForTests,
  LOAD_RETRY_BASE_MS,
  LOAD_RETRY_MAX_MS,
  resetClientVersionForTests,
  retryLoadLater,
  setClientVersion,
} from './shared.ts';

afterEach(() => {
  resetBootForTests();
  resetClientVersionForTests();
  vi.useRealTimers();
});

describe('client version', () => {
  it('is null until the boot step sets it', async () => {
    expect(getClientVersion()).toBeNull();
    setClientVersion('1.2.3');
    expect(getClientVersion()).toBe('1.2.3');
    await expect(awaitClientVersion()).resolves.toBe('1.2.3');
  });

  it('wakes a request that was waiting for it', async () => {
    const waiting = awaitClientVersion();
    setClientVersion('2.0.0');
    await expect(waiting).resolves.toBe('2.0.0');
  });

  it('gives up after the wait and forgets the waiter', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const waiting = awaitClientVersion();
    await vi.advanceTimersByTimeAsync(CLIENT_VERSION_WAIT_MS);
    await expect(waiting).resolves.toBeNull();
    setClientVersion('3.0.0');
    expect(getClientVersion()).toBe('3.0.0');
  });
});

describe('boot state', () => {
  it('remembers the boot version and sets the client version with it', () => {
    expect(bootedVersion()).toBeNull();
    noteBoot('4.5.6');
    expect(bootedVersion()).toBe('4.5.6');
    expect(getClientVersion()).toBe('4.5.6');
  });

  it('releases the boot listeners once', () => {
    const release = vi.fn();
    holdBootListeners(release);
    expect(hasBootListeners()).toBe(true);
    releaseBootListeners();
    releaseBootListeners();
    expect(release).toHaveBeenCalledTimes(1);
    expect(hasBootListeners()).toBe(false);
  });

  it('forgets the boot and drops its listeners on a test reset', () => {
    const release = vi.fn();
    noteBoot('1.0.0');
    holdBootListeners(release);
    resetBootForTests();
    expect(release).toHaveBeenCalledTimes(1);
    expect(bootedVersion()).toBeNull();
    expect(hasBootListeners()).toBe(false);
  });
});

describe('retryLoadLater', () => {
  it('retries once after the backoff delay', () => {
    vi.useFakeTimers();
    const retry = vi.fn();
    retryLoadLater(0, retry);
    vi.advanceTimersByTime(LOAD_RETRY_BASE_MS - 1);
    expect(retry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(retry).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('retries at once on reconnect, and not again when the timer comes due', () => {
    vi.useFakeTimers();
    const retry = vi.fn();
    retryLoadLater(0, retry);
    window.dispatchEvent(new Event('online'));
    expect(retry).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LOAD_RETRY_MAX_MS);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('doubles the delay up to the maximum', () => {
    vi.useFakeTimers();
    const second = vi.fn();
    retryLoadLater(1, second);
    vi.advanceTimersByTime(2 * LOAD_RETRY_BASE_MS - 1);
    expect(second).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(second).toHaveBeenCalledTimes(1);
    const late = vi.fn();
    retryLoadLater(40, late);
    vi.advanceTimersByTime(LOAD_RETRY_MAX_MS);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('never retries once cancelled', () => {
    vi.useFakeTimers();
    const retry = vi.fn();
    const cancel = retryLoadLater(0, retry);
    cancel();
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(LOAD_RETRY_MAX_MS);
    expect(retry).not.toHaveBeenCalled();
  });
});

describe('importDepsFirst', () => {
  it('loads the chunk after its dependencies', async () => {
    const load = vi.fn(() => Promise.resolve('chunk'));
    await expect(importDepsFirst('__SYNC_DEPS_engine__', load)).resolves.toBe('chunk');
    await expect(importDepsFirst('', load)).resolves.toBe('chunk');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not load the chunk when a dependency fails', async () => {
    const load = vi.fn(() => Promise.resolve('chunk'));
    await expect(importDepsFirst('/no-such-chunk.js', load)).rejects.toThrow();
    expect(load).not.toHaveBeenCalled();
  });
});
