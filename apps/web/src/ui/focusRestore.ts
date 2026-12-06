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

/**
 * Restores focus to `opener` if still connected and focusable; otherwise falls back to `<main>`.
 * Scheduled across two animation frames so it runs strictly after React Aria's `ModalOverlay`
 * `inert`/`aria-hidden` cleanup and `FocusScope`'s own single-rAF focus restore on unmount.
 */
export function restoreFocusAfterModalClose(opener: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  const run = () => {
    // If focus already moved into another open modal, do not yank it away.
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.closest('[aria-modal="true"], [data-ui="dialog"], [data-ui="sheet"]')
    ) {
      return;
    }

    if (opener && isElementFocusable(opener)) {
      opener.focus({ preventScroll: true });
      if (document.activeElement === opener) return;
    }

    const main = document.querySelector<HTMLElement>('main');
    if (main && isElementFocusable(main)) {
      main.focus({ preventScroll: true });
    }
  };

  // Nested rAF guarantees we execute after React Aria FocusScope's single-rAF restoreFocus.
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        run();
      });
    });
  } else {
    queueMicrotask(run);
  }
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

  useEffect(() => {
    modeRef.current = closeFocusMode;
  }, [closeFocusMode]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (opener !== undefined) {
        capturedOpenerRef.current = opener;
      } else {
        const active = document.activeElement;
        capturedOpenerRef.current = active instanceof HTMLElement ? active : null;
      }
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
  }, [isOpen, opener, closeFocusMode]);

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
