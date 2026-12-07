import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { addDays, isDay, todayDay, type Day } from './dates';
import {
  canPromptInstall,
  promptInstall,
  subscribeInstall,
  type InstallOutcome,
} from './installPrompt';
import { readStorage, removeStorage, writeStorage } from './storage';

/**
 * Install-to-Home-Screen helpers shared by onboarding (B7a1) and the Today install card (B8). This is the one public
 * path: the boot listener lives in `installPrompt.ts` (so `main.tsx` does not pull the hooks into the entry chunk) and
 * is re-exported here.
 *
 * Chromium-family browsers fire `beforeinstallprompt`; Safari (iOS and macOS) never does, so
 * `initInstallPrompt()` is a harmless no-op there and `isIosSafari()` drives the manual Share steps.
 */

export { initInstallPrompt } from './installPrompt';
export type { InstallOutcome };

export interface InstallPromptState {
  /** True while a native install prompt is available (never on Safari or when already installed). */
  readonly canPrompt: boolean;
  /** Shows the native prompt. Resolves `'unavailable'` when there is nothing to show. */
  readonly prompt: () => Promise<InstallOutcome>;
}

export function useInstallPrompt(): InstallPromptState {
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const prompt = useCallback(() => promptInstall(), []);
  return useMemo(() => ({ canPrompt, prompt }), [canPrompt, prompt]);
}

interface NavigatorWithStandalone extends Navigator {
  readonly standalone?: boolean;
}

/** True when the app runs as an installed app (display-mode standalone, or iOS `navigator.standalone`). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if ((navigator as NavigatorWithStandalone).standalone === true) return true;
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(display-mode: standalone)').matches;
}

/** True for Safari on iPhone and iPad (including iPadOS's desktop-class user agent), not other iOS browsers. */
export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const iPadDesktopClass = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isIos = /iPhone|iPad|iPod/.test(ua) || iPadDesktopClass;
  if (!isIos) return false;
  // Chrome, Firefox, Edge, Opera and in-app browsers on iOS cannot add to the Home Screen the same way.
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//.test(ua)) return false;
  return /Safari/.test(ua) || iPadDesktopClass;
}

const DISMISSED_KEY = 'castiron.install.dismissedUntil';

/** The day (inclusive) until which the install nudges stay hidden, or `null` when not dismissed. */
export function installDismissedUntil(): Day | null {
  const raw = readStorage(DISMISSED_KEY);
  if (raw === null || !isDay(raw)) return null;
  return raw;
}

/**
 * Hides the install nudges for `days` days from today (B8's card uses 30). A non-positive count clears the
 * dismissal.
 */
export function dismissInstall(days: number, now: Date = new Date()): void {
  if (!Number.isFinite(days) || days <= 0) {
    removeStorage(DISMISSED_KEY);
    return;
  }
  writeStorage(DISMISSED_KEY, addDays(todayDay(now), Math.floor(days)));
}
