import { useEffect, useRef } from 'react';

function isElementFocusable(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

const MODAL_SELECTOR = '[aria-modal="true"], [data-ui="dialog"], [data-ui="sheet"]';

/** How long an unfinished restore keeps watching the page for the closing overlay to unmount. */
const RESTORE_DEADLINE_MS = 1000;

/** Cancels the restore that is still waiting for its overlay to unmount (at most one at a time). */
let cancelPendingRestore: (() => void) | null = null;

/**
 * Moves focus to `opener` if it is still connected and focusable; otherwise to `<main>`.
 * Returns whether focus landed on one of them.
 */
function focusOpenerOrMain(opener: HTMLElement | null): boolean {
  for (const el of [opener, document.querySelector<HTMLElement>('main')]) {
    if (el && isElementFocusable(el)) {
      el.focus({ preventScroll: true });
      if (document.activeElement === el) return true;
    }
  }
  return false;
}

/**
 * Returns focus to `opener` (a connected, focusable element), otherwise to `<main>`, once the overlay that
 * had focus has actually left the page. It does not depend on animation frames: the first attempt runs
 * immediately (callers invoke it from the commit that unmounted the overlay, when focus has already fallen
 * to `<body>`), and while the closing overlay still holds focus or the page is still `inert`/`aria-hidden`
 * (React Aria clears that after unmount) it retries on every DOM change, for at most one second. It stops as soon as focus is on a real element outside every dialog (React Aria's `FocusScope`
 * or the user already put it there), after any key or pointer press (the user has moved on), when a newer
 * restore starts, or at the deadline, so a late restore can never steal focus from the user.
 *
 * `opener === null` asks for `<main>` (a close that navigates): that also moves focus off any other element
 * that is not inside a dialog, e.g. the opener that `FocusScope` restored first.
 */
export function restoreFocusAfterModalClose(opener: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  cancelPendingRestore?.();
  cancelPendingRestore = null;

  /** `true` when the restore is finished and nothing more has to be watched. */
  const attempt = (): boolean => {
    const active = document.activeElement;
    // Focus is still inside a dialog (the closing one, still mounted, or another open one): wait.
    if (active?.closest(MODAL_SELECTOR)) return false;
    // Focus sits on a real element: the opener was already restored, or the user moved it on purpose.
    if (opener !== null && active !== null && active !== document.body) return true;
    return focusOpenerOrMain(opener);
  };

  if (attempt()) return;

  // Aborting this controller ends the observer, the deadline and the key/pointer listeners together.
  const watch = new AbortController();
  const observer = new MutationObserver(() => {
    if (attempt()) finish();
  });
  const deadline = window.setTimeout(finish, RESTORE_DEADLINE_MS);
  function finish(): void {
    watch.abort();
    observer.disconnect();
    window.clearTimeout(deadline);
    if (cancelPendingRestore === finish) cancelPendingRestore = null;
  }
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-hidden', 'inert', 'hidden'],
  });
  // The user has moved on: leave focus alone from now on.
  for (const type of ['keydown', 'pointerdown']) {
    document.addEventListener(type, finish, { capture: true, signal: watch.signal });
  }
  cancelPendingRestore = finish;
}

export type CloseFocusMode = 'opener' | 'main' | 'none';

export interface UseRestoreFocusOptions {
  /** Explicit opener captured synchronously before opening (useful for lazily mounted modals). */
  readonly opener?: HTMLElement | null;
  /** Target to focus on close: `'opener'` (default), `'main'` (navigating close), or `'none'`. */
  readonly closeFocusMode?: CloseFocusMode;
}

/**
 * Shared focus-return hook for controlled `ModalDialog`, `AlertDialog`, `Sheet`, and Command Palette.
 * Kept in its own zero-React-Aria module so eager shell code can use it without pulling `Dialog.tsx`
 * into the initial route bundle.
 */
export function useRestoreFocus(isOpen: boolean, options: UseRestoreFocusOptions = {}): void {
  const { opener, closeFocusMode = 'opener' } = options;
  const capturedOpenerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const modeRef = useRef<CloseFocusMode>(closeFocusMode);

  // Read `document.activeElement` during render before React commits `<ModalOverlay>` / `<Dialog>`
  // children, whose effects move focus into the modal before this hook's `useEffect` runs.
  const activeAtRender =
    isOpen && opener === undefined && typeof document !== 'undefined'
      ? document.activeElement
      : null;
  const openerCandidate = activeAtRender instanceof HTMLElement ? activeAtRender : null;

  useEffect(() => {
    modeRef.current = closeFocusMode;
  }, [closeFocusMode]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      // A restore from an earlier close must not pull focus out of the overlay that is opening now.
      cancelPendingRestore?.();
      cancelPendingRestore = null;
      capturedOpenerRef.current = opener !== undefined ? opener : openerCandidate;
      return;
    }

    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const target = capturedOpenerRef.current;
      capturedOpenerRef.current = null;
      if (closeFocusMode === 'main') {
        restoreFocusAfterModalClose(null);
      } else if (closeFocusMode === 'opener') {
        restoreFocusAfterModalClose(target);
      }
    }
  }, [isOpen, opener, openerCandidate, closeFocusMode]);

  // Also restore focus if a lazily-mounted modal unmounts directly while `isOpen` was true.
  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const target = capturedOpenerRef.current;
        capturedOpenerRef.current = null;
        if (modeRef.current === 'main') {
          restoreFocusAfterModalClose(null);
        } else if (modeRef.current === 'opener') {
          restoreFocusAfterModalClose(target);
        }
      }
    };
  }, []);
}
