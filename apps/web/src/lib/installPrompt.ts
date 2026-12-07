/**
 * The boot half of the install helpers: it listens for `beforeinstallprompt` and `appinstalled` from the first moment
 * and keeps the deferred prompt. `main.tsx` imports only this file, so the hooks and platform checks in `install.ts`
 * stay out of the entry chunk. `install.ts` re-exports `initInstallPrompt`, so `@/lib/install` is still the one public
 * path for B8 and everything else.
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

/** Subscribes to prompt availability changes (for `useSyncExternalStore`). */
export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while a native install prompt is kept and unused. */
export function canPromptInstall(): boolean {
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

/** Shows the kept native prompt once. Resolves `'unavailable'` when there is none. */
export async function promptInstall(): Promise<InstallOutcome> {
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
