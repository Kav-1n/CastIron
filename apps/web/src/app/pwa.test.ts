import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getUpdateWaiting } from '@/lib/updateStatus';

type Handler = (event: unknown) => void;

class FakeWorkbox {
  static last: FakeWorkbox | undefined;
  static failRegister = false;
  handlers = new Map<string, Handler>();
  register = vi.fn(() =>
    FakeWorkbox.failRegister ? Promise.reject(new Error('nope')) : Promise.resolve(undefined),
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

beforeEach(() => {
  pwa.resetUpdateStateForTests();
  FakeWorkbox.last = undefined;
  FakeWorkbox.failRegister = false;
  vi.stubGlobal('navigator', { serviceWorker: {} });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('service worker registration', () => {
  it('registers /sw.js', () => {
    const wb = pwa.registerServiceWorker();
    expect(wb).toBeDefined();
    expect(FakeWorkbox.last?.url).toBe('/sw.js');
    expect(FakeWorkbox.last?.register).toHaveBeenCalledOnce();
  });

  it('does nothing where service workers are unsupported', () => {
    vi.stubGlobal('navigator', {});
    expect(pwa.registerServiceWorker()).toBeUndefined();
  });

  it('logs and survives a registration failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    FakeWorkbox.failRegister = true;
    pwa.registerServiceWorker();
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalled();
    });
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
    expect(() => {
      pwa.applyUpdate();
    }).not.toThrow();
  });

  it('reloads on controlling only after the user applied the update', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    pwa.registerServiceWorker();
    FakeWorkbox.last?.emit('controlling');
    expect(reload).not.toHaveBeenCalled();
    act(() => {
      FakeWorkbox.last?.emit('waiting');
    });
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
