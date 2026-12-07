import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  awaitClientVersion,
  CLIENT_VERSION_WAIT_MS,
  getClientVersion,
  resetClientVersionForTests,
  setClientVersion,
} from './version.ts';

afterEach(() => {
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
