import { useEffect, useRef, type ReactNode } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { X } from 'lucide-react';
import { IconButton } from './Button';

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
 * Scheduled after React Aria cleans up modal `inert`/`aria-hidden` attributes on the document.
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

  // Run after React Aria's ModalOverlay unmount/inert cleanup finishes.
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      run();
    });
  } else {
    queueMicrotask(run);
  }
}

export interface UseRestoreFocusOptions {
  /** Explicit opener captured synchronously before opening (useful for lazily mounted modals). */
  readonly opener?: HTMLElement | null;
  /** When true on close (e.g. a palette command navigated), skip restoration so route-change focus wins. */
  readonly skipRestore?: boolean;
}

/**
 * Shared focus-return hook for controlled `ModalDialog`, `AlertDialog`, `Sheet`, and `CommandOverlays`.
 * Captures the opener when `isOpen` becomes `true` and restores focus to it (or `<main>`) on close/unmount.
 */
export function useRestoreFocus(isOpen: boolean, options: UseRestoreFocusOptions = {}): void {
  const { opener, skipRestore = false } = options;
  const capturedOpenerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const skipRestoreRef = useRef(skipRestore);
  useEffect(() => {
    skipRestoreRef.current = skipRestore;
  }, [skipRestore]);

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
      if (!skipRestoreRef.current) {
        restoreFocusAfterModalClose(target);
      }
    }
  }, [isOpen, opener]);

  // Also restore focus if a lazily-mounted modal unmounts directly while `isOpen` was true.
  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const target = capturedOpenerRef.current;
        capturedOpenerRef.current = null;
        if (!skipRestoreRef.current) {
          restoreFocusAfterModalClose(target);
        }
      }
    };
  }, []);
}

export interface ModalDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly isDismissable?: boolean;
  readonly footer?: ReactNode;
  readonly className?: string;
  readonly opener?: HTMLElement | null;
  readonly skipFocusRestore?: boolean;
  readonly dialogDataAttr?: Record<string, string>;
  readonly children: ReactNode;
}

export function ModalDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  isDismissable = true,
  footer,
  className = '',
  opener,
  skipFocusRestore = false,
  dialogDataAttr,
  children,
}: ModalDialogProps) {
  useRestoreFocus(isOpen, {
    ...(opener !== undefined ? { opener } : {}),
    skipRestore: skipFocusRestore,
  });

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={!isDismissable}
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
    >
      <Modal
        data-ui="dialog"
        className={`flex max-h-[90dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-[var(--radius-xl)] border border-line bg-surface-overlay shadow-[var(--shadow-lg)] outline-none ${className}`.trim()}
      >
        <Dialog
          aria-modal="true"
          {...dialogDataAttr}
          className="flex max-h-[90dvh] flex-col outline-none"
        >
          {({ close }) => (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-4">
                <div className="flex flex-col gap-1">
                  <Heading
                    slot="title"
                    className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                  >
                    {title}
                  </Heading>
                  {description ? (
                    <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{description}</p>
                  ) : null}
                </div>
                {isDismissable ? (
                  <IconButton aria-label={`Close ${title}`} onPress={close}>
                    <X className="h-5 w-5" aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
              {footer ? (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle px-5 py-3">
                  {footer}
                </div>
              ) : null}
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

export interface AlertDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
  readonly opener?: HTMLElement | null;
  readonly skipFocusRestore?: boolean;
  readonly children: ReactNode;
  readonly footer: ReactNode;
}

/** Non-scrim-dismissable confirmation dialog (`role="alertdialog"`) for destructive actions. */
export function AlertDialog({
  isOpen,
  onOpenChange,
  title,
  opener,
  skipFocusRestore = false,
  children,
  footer,
}: AlertDialogProps) {
  useRestoreFocus(isOpen, {
    ...(opener !== undefined ? { opener } : {}),
    skipRestore: skipFocusRestore,
  });

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={false}
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
    >
      <Modal
        data-ui="dialog"
        className="w-full max-w-[440px] overflow-hidden rounded-[var(--radius-xl)] border border-line bg-surface-overlay shadow-[var(--shadow-lg)] outline-none"
      >
        <Dialog role="alertdialog" aria-modal="true" className="flex flex-col outline-none">
          <div className="border-b border-line-subtle px-5 py-4">
            <Heading
              slot="title"
              className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
            >
              {title}
            </Heading>
          </div>
          <div className="px-5 py-4 text-[length:var(--text-base)] text-fg-muted">{children}</div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle px-5 py-3">
            {footer}
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

export interface SheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly desktopMode?: 'modal' | 'drawer';
  readonly isDismissable?: boolean;
  readonly opener?: HTMLElement | null;
  readonly skipFocusRestore?: boolean;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Responsive Sheet (D1 `components.md` §3.3):
 * - Mobile (`< 768px`): bottom sheet with top handle and safe-area bottom padding.
 * - Desktop (`≥ 768px`): centered modal (`max-w-[520px]`) or right-hand drawer (`w-[440px]`).
 */
export function Sheet({
  isOpen,
  onOpenChange,
  title,
  description,
  desktopMode = 'modal',
  isDismissable = true,
  opener,
  skipFocusRestore = false,
  footer,
  children,
}: SheetProps) {
  useRestoreFocus(isOpen, {
    ...(opener !== undefined ? { opener } : {}),
    skipRestore: skipFocusRestore,
  });

  const overlayAlign =
    desktopMode === 'drawer'
      ? 'items-end md:items-stretch md:justify-end'
      : 'items-end md:items-center md:justify-center md:p-4';

  const modalLayout =
    desktopMode === 'drawer'
      ? 'max-h-[90dvh] w-full rounded-t-[var(--radius-xl)] md:max-h-dvh md:h-dvh md:w-[440px] md:rounded-none md:border-l'
      : 'max-h-[90dvh] w-full rounded-t-[var(--radius-xl)] md:max-w-[520px] md:rounded-[var(--radius-xl)]';

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={!isDismissable}
      className={`fixed inset-0 z-[var(--z-sheet)] flex bg-[var(--backdrop-scrim)] ${overlayAlign}`}
    >
      <Modal
        data-ui="sheet"
        className={`flex flex-col overflow-hidden border border-line bg-surface-overlay shadow-[var(--shadow-lg)] outline-none ${modalLayout}`}
      >
        <Dialog aria-modal="true" className="flex max-h-full flex-1 flex-col outline-none">
          {({ close }) => (
            <>
              <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
                <span className="h-1 w-10 rounded-[var(--radius-full)] bg-line-control" />
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-3.5">
                <div className="flex flex-col gap-0.5">
                  <Heading
                    slot="title"
                    className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                  >
                    {title}
                  </Heading>
                  {description ? (
                    <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{description}</p>
                  ) : null}
                </div>
                {isDismissable ? (
                  <IconButton aria-label={`Close ${title}`} onPress={close}>
                    <X className="h-5 w-5" aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
              {footer ? (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle px-5 py-3 pb-[max(0.75rem,var(--safe-bottom))]">
                  {footer}
                </div>
              ) : (
                <div className="h-[var(--safe-bottom)] shrink-0 md:hidden" aria-hidden="true" />
              )}
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
