import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pendingLogEntries, resetLog } from '@/lib/log';
import { getUpdateWaiting, requestUpdateCheck, setUpdateWaiting } from '@/lib/updateStatus';

type Handler = (event: unknown) => void;

class FakeWorkbox {
  static last: FakeWorkbox | undefined;
  static failRegister = false;
  static registrationResult: ServiceWorkerRegistration | undefined = undefined;
  handlers = new Map<string, Handler>();
  register = vi.fn(() =>
    FakeWorkbox.failRegister
      ? Promise.reject(new Error('nope'))
      : Promise.resolve(FakeWorkbox.registrationResult),
  );
  messageSkipWaiting = vi.fn();
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeWorkbox.last = this;
  }
  addEventListener(name: string, handler: Handler): void {
    this.handlers.set(name, handler);
  }
  emit(name: string): void {
    this.handlers.get(name)?.({});
  }
}

vi.mock('workbox-window', () => ({ Workbox: FakeWorkbox }));

const pwa = await import('./pwa.ts');

function makeRegistration(overrides: Partial<ServiceWorkerRegistration> = {}) {
  return {
    waiting: null,
    update: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as ServiceWorkerRegistration;
}

/** Stubs `navigator`; `controller: null` is a first visit, an object is a page the worker controls. */
function stubNavigator(state: { controller?: ServiceWorker | null; onLine?: boolean } = {}): void {
  vi.stubGlobal('navigator', {
    onLine: state.onLine ?? true,
    serviceWorker: {
      controller: state.controller === undefined ? ({} as ServiceWorker) : state.controller,
      getRegistration: vi.fn().mockResolvedValue(undefined),
    },
  });
}

beforeEach(() => {
  pwa.resetUpdateStateForTests();
  resetLog();
  FakeWorkbox.last = undefined;
  FakeWorkbox.failRegister = false;
  FakeWorkbox.registrationResult = undefined;
  stubNavigator();
});

afterEach(() => {
  pwa.resetUpdateStateForTests();
  resetLog();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('service worker registration', () => {
  it('registers /sw.js and runs the first checkForUpdate once registered', async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    FakeWorkbox.registrationResult = makeRegistration({ update: updateMock });
    const wb = pwa.registerServiceWorker();
    expect(wb).toBeDefined();
    expect(FakeWorkbox.last?.url).toBe('/sw.js');
    expect(FakeWorkbox.last?.register).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      expect(updateMock).toHaveBeenCalledTimes(1);
    });
  });

  it('runs no startup check after a first install, when the page had no controller', async () => {
    stubNavigator({ controller: null });
    const updateMock = vi.fn().mockResolvedValue(undefined);
    FakeWorkbox.registrationResult = makeRegistration({ update: updateMock });
    pwa.registerServiceWorker();
    await vi.waitFor(() => {
      expect(FakeWorkbox.last?.register).toHaveBeenCalledOnce();
    });
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(updateMock).not.toHaveBeenCalled();
    // A later automatic check (the app coming to the foreground) still runs.
    expect(await pwa.checkForUpdate()).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('does nothing where service workers are unsupported', async () => {
    vi.stubGlobal('navigator', {});
    expect(pwa.registerServiceWorker()).toBeUndefined();
    expect(await pwa.checkForUpdate()).toBe('unsupported');
  });

  it('logs pwa register.failed and survives a registration failure without throwing', async () => {
    const unhandled: unknown[] = [];
    const onNodeUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    const onDomUnhandled = (event: PromiseRejectionEvent) => {
      unhandled.push(event.reason);
    };
    process.on('unhandledRejection', onNodeUnhandled);
    window.addEventListener('unhandledrejection', onDomUnhandled);
    try {
      FakeWorkbox.failRegister = true;
      expect(() => pwa.registerServiceWorker()).not.toThrow();
      await vi.waitFor(() => {
        expect(pendingLogEntries()).toContainEqual(
          expect.objectContaining({
            level: 'warn',
            area: 'pwa',
            code: 'register.failed',
            data: { error: 'Error' },
          }),
        );
      });
      // Node dispatches `process.on('unhandledRejection')` on the next macrotask turn; wait for it
      // so re-throwing inside `registerServiceWorker`'s `.catch` fails `expect(unhandled)` directly.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onNodeUnhandled);
      window.removeEventListener('unhandledrejection', onDomUnhandled);
    }
  });
});

describe('update signal (prompt mode)', () => {
  it('is false until a worker is waiting, then true', () => {
    const { result } = renderHook(() => pwa.useUpdateAvailable());
    expect(result.current).toBe(false);
    pwa.registerServiceWorker();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });
    expect(result.current).toBe(true);
    expect(pwa.getUpdateAvailable()).toBe(true);
  });

  it('applyUpdate asks the waiting worker to take over, and only then', () => {
    pwa.registerServiceWorker();
    pwa.applyUpdate();
    expect(FakeWorkbox.last?.messageSkipWaiting).not.toHaveBeenCalled();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });
    pwa.applyUpdate();
    expect(FakeWorkbox.last?.messageSkipWaiting).toHaveBeenCalledOnce();
  });

  it('applyUpdate is a no-op before registration', () => {
    setUpdateWaiting(true);
    expect(() => {
      pwa.applyUpdate();
    }).not.toThrow();
    expect(FakeWorkbox.last).toBeUndefined();
  });

  it('reloads on controlling only after this user applied the update', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    pwa.registerServiceWorker();
    // Another tab activating a service worker must never reload this tab unprompted.
    FakeWorkbox.last?.emit('controlling');
    expect(reload).not.toHaveBeenCalled();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });
    FakeWorkbox.last?.emit('controlling');
    expect(reload).not.toHaveBeenCalled();
    pwa.applyUpdate();
    FakeWorkbox.last?.emit('controlling');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('unsubscribes listeners', () => {
    const listener = vi.fn();
    const off = pwa.subscribeToUpdate(listener);
    off();
    pwa.registerServiceWorker();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it('updates the shared lib/updateStatus store on waiting and clears it on reset', () => {
    expect(getUpdateWaiting()).toBe(false);
    pwa.registerServiceWorker();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });
    expect(getUpdateWaiting()).toBe(true);

    pwa.resetUpdateStateForTests();
    expect(getUpdateWaiting()).toBe(false);
  });
});

describe('hourly update checks and update deferral', () => {
  it('throttles automatic update checks to at most once per hour while allowing forced checks', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T12:00:00Z'));

    const updateMock = vi.fn().mockResolvedValue(undefined);
    const reg = makeRegistration({ update: updateMock });
    pwa.setServiceWorkerRegistrationForTests(reg);

    expect(await pwa.checkForUpdate()).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Within the hour: throttled on manual unforced call and on visibilitychange -> visible.
    vi.advanceTimersByTime(pwa.UPDATE_CHECK_INTERVAL_MS - 1_000);
    expect(await pwa.checkForUpdate()).toBe('throttled');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Forced check from Diagnostics bypasses the hourly throttle.
    expect(await pwa.checkForUpdate({ force: true })).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(2);

    // Advancing a full hour allows visibilitychange -> visible to check again.
    vi.advanceTimersByTime(pwa.UPDATE_CHECK_INTERVAL_MS);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(updateMock).toHaveBeenCalledTimes(3);
    });
  });

  it('runs no automatic check while offline, and one deferred check when the browser is back online', async () => {
    const addListener = vi.spyOn(window, 'addEventListener');
    stubNavigator({ onLine: false });
    const updateMock = vi.fn().mockResolvedValue(undefined);
    FakeWorkbox.registrationResult = makeRegistration({ update: updateMock });
    pwa.registerServiceWorker();
    await vi.waitFor(() => {
      expect(FakeWorkbox.last?.register).toHaveBeenCalledOnce();
    });
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(await pwa.checkForUpdate()).toBe('offline');
    expect(await pwa.checkForUpdate()).toBe('offline');
    // Skipped checks share one pending online listener.
    expect(addListener.mock.calls.filter(([type]) => type === 'online')).toHaveLength(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(updateMock).not.toHaveBeenCalled();

    stubNavigator({ onLine: true });
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(updateMock).toHaveBeenCalledTimes(1);
    });
    // The deferred check runs once: the listener is one-shot and the hourly throttle applies again.
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(await pwa.checkForUpdate()).toBe('throttled');
  });

  it('lets features request a forced check through lib/updateStatus once the worker is registered', async () => {
    expect(await requestUpdateCheck()).toBe('unsupported');
    const updateMock = vi.fn().mockResolvedValue(undefined);
    FakeWorkbox.registrationResult = makeRegistration({ update: updateMock });
    pwa.registerServiceWorker();
    await vi.waitFor(() => {
      expect(updateMock).toHaveBeenCalledTimes(1);
    });

    // The hourly throttle does not apply: a button press always checks.
    expect(await pwa.checkForUpdate()).toBe('throttled');
    expect(await requestUpdateCheck()).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(2);

    stubNavigator({ onLine: false });
    expect(await requestUpdateCheck()).toBe('offline');
    expect(updateMock).toHaveBeenCalledTimes(2);
  });

  it('keeps requestUpdateCheck unsupported where service workers are unsupported', async () => {
    vi.stubGlobal('navigator', {});
    expect(pwa.registerServiceWorker()).toBeUndefined();
    expect(await requestUpdateCheck()).toBe('unsupported');
  });

  it('does not fetch for a forced check while offline, and runs it again once online', async () => {
    stubNavigator({ onLine: false });
    const updateMock = vi.fn().mockResolvedValue(undefined);
    pwa.setServiceWorkerRegistrationForTests(makeRegistration({ update: updateMock }));
    expect(await pwa.checkForUpdate({ force: true })).toBe('offline');
    expect(updateMock).not.toHaveBeenCalled();
    // A forced check is not deferred: nothing runs when the browser comes back online.
    stubNavigator({ onLine: true });
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(updateMock).not.toHaveBeenCalled();
    expect(await pwa.checkForUpdate({ force: true })).toBe('upToDate');
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('marks an update waiting when registration.waiting is present and logs failed checks without throwing', async () => {
    const waitingReg = makeRegistration({
      waiting: {} as ServiceWorker,
      update: vi.fn().mockResolvedValue(undefined),
    });
    pwa.setServiceWorkerRegistrationForTests(waitingReg);

    expect(await pwa.checkForUpdate({ force: true })).toBe('waiting');
    expect(pwa.getUpdateAvailable()).toBe(true);

    pwa.resetUpdateStateForTests();
    const failingReg = makeRegistration({
      update: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    });
    pwa.setServiceWorkerRegistrationForTests(failingReg);

    expect(await pwa.checkForUpdate({ force: true })).toBe('failed');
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
    pwa.registerServiceWorker();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });

    pwa.setUpdateDeferred(true);
    expect(pwa.isUpdateDeferred()).toBe(true);
    pwa.applyUpdate();
    expect(FakeWorkbox.last?.messageSkipWaiting).not.toHaveBeenCalled();

    pwa.setUpdateDeferred(false);
    pwa.applyUpdate();
    expect(FakeWorkbox.last?.messageSkipWaiting).toHaveBeenCalledTimes(1);
  });
});
