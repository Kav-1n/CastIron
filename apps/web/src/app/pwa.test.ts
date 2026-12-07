import type { Workbox } from 'workbox-window';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pendingLogEntries, resetLog } from '@/lib/log';
import { setUpdateWaiting } from '@/lib/updateStatus';
import {
  UPDATE_CHECK_INTERVAL_MS,
  applyUpdate,
  checkForUpdate,
  getUpdateAvailable,
  isUpdateDeferred,
  resetUpdateStateForTests,
  setServiceWorkerRegistrationForTests,
  setUpdateDeferred,
} from './pwa';

function makeRegistration(overrides: Partial<ServiceWorkerRegistration> = {}) {
  return {
    waiting: null,
    update: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as ServiceWorkerRegistration;
}

describe('app/pwa', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T12:00:00Z'));
    resetLog();
    resetUpdateStateForTests();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  afterEach(() => {
    resetUpdateStateForTests();
    resetLog();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('throttles automatic update checks to at most once per hour while allowing forced checks', async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    const reg = makeRegistration({ update: updateMock });
    setServiceWorkerRegistrationForTests(reg);

    expect(await checkForUpdate()).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Within the hour: throttled on manual unforced call and on visibilitychange -> visible.
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS - 1_000);
    expect(await checkForUpdate()).toBe('throttled');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Forced check from Diagnostics bypasses the hourly throttle.
    expect(await checkForUpdate({ force: true })).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(2);

    // Advancing a full hour allows visibilitychange -> visible to check again.
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(updateMock).toHaveBeenCalledTimes(3);
    });
  });

  it('marks an update waiting when registration.waiting is present and logs failed checks without throwing', async () => {
    const waitingReg = makeRegistration({
      waiting: {} as ServiceWorker,
      update: vi.fn().mockResolvedValue(undefined),
    });
    setServiceWorkerRegistrationForTests(waitingReg);

    expect(await checkForUpdate({ force: true })).toBe('waiting');
    expect(getUpdateAvailable()).toBe(true);

    resetUpdateStateForTests();
    const failingReg = makeRegistration({
      update: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    });
    setServiceWorkerRegistrationForTests(failingReg);

    expect(await checkForUpdate({ force: true })).toBe('failed');
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        area: 'pwa',
        code: 'update.checkFailed',
        data: { error: 'TypeError' },
      }),
    );
  });

  it('keeps applyUpdate as a no-op while update deferral is active', () => {
    const messageSkipWaiting = vi.fn();
    const wb = { messageSkipWaiting } as unknown as Workbox;
    setServiceWorkerRegistrationForTests(makeRegistration(), wb);
    setUpdateWaiting(true);

    setUpdateDeferred(true);
    expect(isUpdateDeferred()).toBe(true);
    applyUpdate();
    expect(messageSkipWaiting).not.toHaveBeenCalled();

    setUpdateDeferred(false);
    applyUpdate();
    expect(messageSkipWaiting).toHaveBeenCalledTimes(1);
  });
});
