import type { ReactNode } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import {
  restoreFocusAfterModalClose,
  useRestoreFocus,
  type CloseFocusMode,
  type UseRestoreFocusOptions,
} from './focusRestore';

export {
  restoreFocusAfterModalClose,
  useRestoreFocus,
  type CloseFocusMode,
  type UseRestoreFocusOptions,
};

export interface ModalDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly isDismissable?: boolean;
  readonly footer?: ReactNode;
  readonly className?: string;
  readonly opener?: HTMLElement | null;
  readonly closeFocusMode?: CloseFocusMode;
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
  closeFocusMode = 'opener',
  dialogDataAttr,
  children,
}: ModalDialogProps) {
  useRestoreFocus(isOpen, {
    ...(opener !== undefined ? { opener } : {}),
    closeFocusMode,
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
        className={`flex max-h-[90dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface-overlay shadow-[var(--shadow-lg)] outline-none ${className}`.trim()}
      >
        <Dialog
          aria-modal="true"
          {...dialogDataAttr}
          className="flex min-h-0 max-h-[90dvh] flex-1 flex-col outline-none"
        >
          {({ close }) => (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <Heading
                    slot="title"
                    className="m-0 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg [overflow-wrap:anywhere]"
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
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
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
  readonly closeFocusMode?: CloseFocusMode;
  readonly children: ReactNode;
  readonly footer: ReactNode;
}

/** Non-scrim-dismissable confirmation dialog (`role="alertdialog"`) for destructive actions. */
export function AlertDialog({
  isOpen,
  onOpenChange,
  title,
  opener,
  closeFocusMode = 'opener',
  children,
  footer,
}: AlertDialogProps) {
  useRestoreFocus(isOpen, {
    ...(opener !== undefined ? { opener } : {}),
    closeFocusMode,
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
        className="w-full max-w-[440px] overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface-overlay shadow-[var(--shadow-lg)] outline-none"
      >
        <Dialog role="alertdialog" aria-modal="true" className="flex flex-col outline-none">
          <div className="border-b border-line-subtle px-5 py-4">
            <Heading
              slot="title"
              className="m-0 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg [overflow-wrap:anywhere]"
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
  readonly closeFocusMode?: CloseFocusMode;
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
  closeFocusMode = 'opener',
  footer,
  children,
}: SheetProps) {
  useRestoreFocus(isOpen, {
    ...(opener !== undefined ? { opener } : {}),
    closeFocusMode,
  });

  const overlayAlign =
    desktopMode === 'drawer'
      ? 'items-end md:items-stretch md:justify-end'
      : 'items-end md:items-center md:justify-center md:p-4';

  const modalLayout =
    desktopMode === 'drawer'
      ? 'max-h-[90dvh] w-full rounded-t-[var(--radius-lg)] md:max-h-dvh md:h-dvh md:w-[440px] md:rounded-none md:border-l'
      : 'max-h-[90dvh] w-full rounded-t-[var(--radius-lg)] md:max-w-[520px] md:rounded-[var(--radius-lg)]';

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
        <Dialog aria-modal="true" className="flex min-h-0 max-h-full flex-1 flex-col outline-none">
          {({ close }) => (
            <>
              <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
                <span className="h-1 w-10 rounded-[var(--radius-full)] bg-line-control" />
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-3.5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Heading
                    slot="title"
                    className="m-0 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg [overflow-wrap:anywhere]"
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
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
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
