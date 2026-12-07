import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type InstallModule = typeof import('./install');

interface FakePromptEvent extends Event {
  prompt: ReturnType<typeof vi.fn>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function promptEvent(outcome: 'accepted' | 'dismissed'): FakePromptEvent {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as FakePromptEvent;
  event.prompt = vi.fn(() => Promise.resolve());
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

async function freshInstall(): Promise<InstallModule> {
  vi.resetModules();
  return import('./install');
}

function setNavigator(values: { ua?: string; platform?: string; touch?: number }): void {
  if (values.ua !== undefined) {
    Object.defineProperty(navigator, 'userAgent', { value: values.ua, configurable: true });
  }
  if (values.platform !== undefined) {
    Object.defineProperty(navigator, 'platform', { value: values.platform, configurable: true });
  }
  if (values.touch !== undefined) {
    Object.defineProperty(navigator, 'maxTouchPoints', { value: values.touch, configurable: true });
  }
}

const ORIGINAL_UA = navigator.userAgent;
const ORIGINAL_PLATFORM = navigator.platform;

describe('lib/install', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    setNavigator({ ua: ORIGINAL_UA, platform: ORIGINAL_PLATFORM, touch: 0 });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is idempotent and keeps the event after preventDefault', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const install = await freshInstall();
    install.initInstallPrompt();
    install.initInstallPrompt();
    const types = add.mock.calls.map(([type]) => type);
    expect(types.filter((type) => type === 'beforeinstallprompt')).toHaveLength(1);
    expect(types.filter((type) => type === 'appinstalled')).toHaveLength(1);

    const { result } = renderHook(() => install.useInstallPrompt());
    expect(result.current.canPrompt).toBe(false);
    const event = promptEvent('accepted');
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.canPrompt).toBe(true);
  });

  it('is a no-op without beforeinstallprompt (Safari)', async () => {
    const install = await freshInstall();
    install.initInstallPrompt();
    const { result } = renderHook(() => install.useInstallPrompt());
    expect(result.current.canPrompt).toBe(false);
    await expect(result.current.prompt()).resolves.toBe('unavailable');
  });

  it.each(['accepted', 'dismissed'] as const)('prompts once and reports %s', async (outcome) => {
    const install = await freshInstall();
    install.initInstallPrompt();
    const { result } = renderHook(() => install.useInstallPrompt());
    const event = promptEvent(outcome);
    act(() => {
      window.dispatchEvent(event);
    });
    let answer: string | undefined;
    await act(async () => {
      answer = await result.current.prompt();
    });
    expect(answer).toBe(outcome);
    expect(event.prompt).toHaveBeenCalledTimes(1);
    // A kept event works once; the button disappears until the browser fires another.
    expect(result.current.canPrompt).toBe(false);
    await expect(result.current.prompt()).resolves.toBe('unavailable');
  });

  it('reports unavailable when the native prompt throws', async () => {
    const install = await freshInstall();
    install.initInstallPrompt();
    const { result } = renderHook(() => install.useInstallPrompt());
    const event = promptEvent('accepted');
    event.prompt.mockRejectedValue(new Error('not allowed'));
    act(() => {
      window.dispatchEvent(event);
    });
    let answer: string | undefined;
    await act(async () => {
      answer = await result.current.prompt();
    });
    expect(answer).toBe('unavailable');
  });

  it('forgets the event on appinstalled', async () => {
    const install = await freshInstall();
    install.initInstallPrompt();
    const { result } = renderHook(() => install.useInstallPrompt());
    act(() => {
      window.dispatchEvent(promptEvent('accepted'));
    });
    expect(result.current.canPrompt).toBe(true);
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current.canPrompt).toBe(false);
  });

  it('detects standalone mode through display-mode and navigator.standalone', async () => {
    const install = await freshInstall();
    expect(install.isStandalone()).toBe(false);
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(display-mode: standalone)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    expect(install.isStandalone()).toBe(true);
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    expect(install.isStandalone()).toBe(true);
    Reflect.deleteProperty(navigator, 'standalone');
  });

  it('detects iOS Safari but not other iOS browsers or desktop', async () => {
    const install = await freshInstall();
    const safariIphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    setNavigator({ ua: safariIphone, platform: 'iPhone', touch: 5 });
    expect(install.isIosSafari()).toBe(true);

    setNavigator({
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1',
    });
    expect(install.isIosSafari()).toBe(false);

    setNavigator({
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      platform: 'MacIntel',
      touch: 5,
    });
    expect(install.isIosSafari()).toBe(true); // iPadOS desktop-class user agent

    setNavigator({ platform: 'MacIntel', touch: 0 });
    expect(install.isIosSafari()).toBe(false); // a real Mac

    setNavigator({
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
      platform: 'Win32',
    });
    expect(install.isIosSafari()).toBe(false);
  });

  it('stores the dismissal as a day string and ignores malformed values', async () => {
    const install = await freshInstall();
    expect(install.installDismissedUntil()).toBeNull();
    install.dismissInstall(30, new Date(2026, 11, 6, 12));
    expect(window.localStorage.getItem('castiron.install.dismissedUntil')).toBe('2027-01-05');
    expect(install.installDismissedUntil()).toBe('2027-01-05');

    install.dismissInstall(0);
    expect(install.installDismissedUntil()).toBeNull();

    window.localStorage.setItem('castiron.install.dismissedUntil', 'soon');
    expect(install.installDismissedUntil()).toBeNull();
  });
});
