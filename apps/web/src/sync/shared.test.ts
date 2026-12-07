import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  awaitClientVersion,
  bootedVersion,
  CLIENT_VERSION_WAIT_MS,
  getClientVersion,
  hasBootListeners,
  holdBootListeners,
  noteBoot,
  releaseBootListeners,
  resetBootForTests,
  resetClientVersionForTests,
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
