import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { addDays, isDay, todayDay, type Day } from './dates';
import { readStorage, removeStorage, writeStorage } from './storage';

/**
 * Install-to-Home-Screen helpers shared by onboarding (B7a1) and the Today install card (B8).
 *
 * Chromium-family browsers fire `beforeinstallprompt`; Safari (iOS and macOS) never does, so
 * `initInstallPrompt()` is a harmless no-op there and `isIosSafari()` drives the manual Share steps.
 */

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

/** The non-standard Chromium event (not in `lib.dom`). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return deferredPrompt !== null;
}

function onBeforeInstallPrompt(event: Event): void {
  // Keep the event so a visible button (not the browser mini-infobar) decides when to ask.
  event.preventDefault();
  deferredPrompt = event as BeforeInstallPromptEvent;
  emit();
}

function onAppInstalled(): void {
  deferredPrompt = null;
  emit();
}

/**
 * Starts listening for `beforeinstallprompt` and `appinstalled`. Idempotent: call it once at module
 * start, before the app renders, so an early event is not missed.
 */
export function initInstallPrompt(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);
}

async function promptInstall(): Promise<InstallOutcome> {
  const event = deferredPrompt;
  if (event === null) return 'unavailable';
  // A kept event can only be used once, accepted or not.
  deferredPrompt = null;
  emit();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

export interface InstallPromptState {
  /** True while a native install prompt is available (never on Safari or when already installed). */
  readonly canPrompt: boolean;
  /** Shows the native prompt. Resolves `'unavailable'` when there is nothing to show. */
  readonly prompt: () => Promise<InstallOutcome>;
}

export function useInstallPrompt(): InstallPromptState {
  const canPrompt = useSyncExternalStore(subscribe, getSnapshot, () => false);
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
