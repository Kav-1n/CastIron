import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  Autocomplete,
  Dialog,
  Heading,
  ListBox,
  ListBoxItem,
  Modal,
  ModalOverlay,
  useFilter,
  type Key,
} from 'react-aria-components';
import { X } from 'lucide-react';
import { IconButton } from '@/ui/Button';
import { ModalDialog, useRestoreFocus } from '@/ui/Dialog';
import { Switch } from '@/ui/Switch';
import { SearchInput } from '@/ui/TextField';
import type { CommandContribution } from './contributions';
import { formatShortcutParts } from './commands';

export interface PaletteEntry {
  readonly id: string;
  readonly label: string;
  readonly keys?: string;
  readonly group: 'Actions' | 'This page' | 'Navigation';
  readonly run: () => void | Promise<void>;
}

function KbdCombo({ keys, isMac }: { readonly keys: string; readonly isMac: boolean }) {
  const parts = formatShortcutParts(keys, isMac);
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {parts.map((part, idx) => (
        <kbd
          key={`${part}-${idx}`}
          className="inline-flex min-w-[24px] items-center justify-center rounded-[var(--radius-xs)] border border-line-control bg-surface-sunken px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] font-medium text-fg"
        >
          {part}
        </kbd>
      ))}
    </span>
  );
}

export interface CommandOverlaysProps {
  readonly isPaletteOpen: boolean;
  readonly onPaletteOpenChange: (open: boolean) => void;
  readonly paletteOpener: HTMLElement | null;
  readonly paletteSkipFocusRestore: boolean;
  readonly paletteQuery: string;
  readonly onPaletteQueryChange: (query: string) => void;
  readonly paletteEntries: readonly PaletteEntry[];
  readonly onPaletteAction: (key: Key) => void;
  readonly isShortcutsOpen: boolean;
  readonly onShortcutsOpenChange: (open: boolean) => void;
  readonly shortcutsOpener: HTMLElement | null;
  readonly shortcutsEnabled: boolean;
  readonly onShortcutsEnabledChange: (enabled: boolean) => void;
  readonly globalCommands: readonly CommandContribution[];
  readonly scopedCommands: readonly CommandContribution[];
  readonly isMac: boolean;
}

/**
 * Lazily loaded overlay dialogs (`CommandPalette` and `KeyboardShortcutsDialog`).
 * Keeps React Aria `Autocomplete`, `ListBox`, `ModalOverlay`, and `Switch` out of the initial route bundle.
 */
export function CommandOverlays({
  isPaletteOpen,
  onPaletteOpenChange,
  paletteOpener,
  paletteSkipFocusRestore,
  paletteQuery,
  onPaletteQueryChange,
  paletteEntries,
  onPaletteAction,
  isShortcutsOpen,
  onShortcutsOpenChange,
  shortcutsOpener,
  shortcutsEnabled,
  onShortcutsEnabledChange,
  globalCommands,
  scopedCommands,
  isMac,
}: CommandOverlaysProps) {
  const { contains } = useFilter({ sensitivity: 'base' });

  useRestoreFocus(isPaletteOpen, {
    opener: paletteOpener,
    skipRestore: paletteSkipFocusRestore,
  });

  // First Escape closes the palette immediately even when the search query is non-empty (ia.md §5).
  const handlePaletteKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onPaletteOpenChange(false);
    }
  };

  return (
    <>
      <ModalOverlay
        isOpen={isPaletteOpen}
        onOpenChange={onPaletteOpenChange}
        isDismissable
        className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center bg-[var(--backdrop-scrim)] px-4 pt-[12vh]"
      >
        <Modal
          data-ui="dialog"
          className="flex max-h-[70dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-[var(--radius-xl)] border border-line bg-surface-overlay shadow-[var(--shadow-lg)] outline-none"
        >
          <div
            onKeyDownCapture={handlePaletteKeyDownCapture}
            className="flex max-h-[70dvh] flex-col"
          >
            <Dialog
              aria-modal="true"
              data-command-palette="true"
              aria-label="Command palette"
              className="flex max-h-[70dvh] flex-col outline-none"
            >
              {({ close }) => (
                <Autocomplete
                  inputValue={paletteQuery}
                  onInputChange={onPaletteQueryChange}
                  filter={contains}
                >
                  <div className="flex items-center gap-2 border-b border-line-subtle px-4 py-3">
                    <Heading slot="title" className="sr-only">
                      Command palette
                    </Heading>
                    <SearchInput
                      aria-label="Search commands and actions"
                      placeholder="Type a command or action…"
                      autoFocus
                      className="flex-1"
                    />
                    <IconButton aria-label="Close command palette" onPress={close}>
                      <X className="h-5 w-5" aria-hidden="true" />
                    </IconButton>
                  </div>
                  <ListBox
                    aria-label="Available commands"
                    items={paletteEntries}
                    onAction={onPaletteAction}
                    renderEmptyState={() => (
                      <p className="m-0 px-4 py-6 text-center text-[length:var(--text-sm)] text-fg-muted">
                        No matching commands.
                      </p>
                    )}
                    className="max-h-[50dvh] overflow-y-auto p-2 outline-none"
                  >
                    {(entry) => (
                      <ListBoxItem
                        id={entry.id}
                        textValue={entry.label}
                        className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-md)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive data-[hovered]:bg-surface-interactive"
                      >
                        <span className="truncate">{entry.label}</span>
                        {entry.keys ? <KbdCombo keys={entry.keys} isMac={isMac} /> : null}
                      </ListBoxItem>
                    )}
                  </ListBox>
                </Autocomplete>
              )}
            </Dialog>
          </div>
        </Modal>
      </ModalOverlay>

      <ModalDialog
        isOpen={isShortcutsOpen}
        onOpenChange={onShortcutsOpenChange}
        title="Keyboard shortcuts"
        opener={shortcutsOpener}
        dialogDataAttr={{ 'data-shortcuts-dialog': 'true' }}
      >
        <div className="flex flex-col gap-5">
          <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-canvas p-3">
            <Switch
              isSelected={shortcutsEnabled}
              onChange={onShortcutsEnabledChange}
              description={`Turn off single-key and g-chord shortcuts. Modifier shortcuts (${isMac ? '⌘' : 'Ctrl'}+K, ${isMac ? '⌘' : 'Ctrl'}+Enter, ${isMac ? '⌘' : 'Ctrl'}+Z) and Escape stay active.`}
            >
              Keyboard shortcuts
            </Switch>
          </div>

          <section aria-labelledby="shortcuts-global-heading" className="flex flex-col gap-2">
            <h3
              id="shortcuts-global-heading"
              className="m-0 text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase"
            >
              Global
            </h3>
            <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-0">
              {globalCommands.map((cmd) => (
                <li
                  key={cmd.id}
                  className="flex min-h-[44px] items-center justify-between gap-3 px-3 py-2 text-[length:var(--text-sm)]"
                >
                  <span className="text-fg">{cmd.label}</span>
                  <KbdCombo keys={cmd.keys} isMac={isMac} />
                </li>
              ))}
              <li className="flex min-h-[44px] items-center justify-between gap-3 px-3 py-2 text-[length:var(--text-sm)]">
                <span className="text-fg">Undo last action</span>
                <KbdCombo keys="Mod+Z" isMac={isMac} />
              </li>
              <li className="flex min-h-[44px] items-center justify-between gap-3 px-3 py-2 text-[length:var(--text-sm)]">
                <span className="text-fg">Close dialog or dismiss toast</span>
                <KbdCombo keys="Escape" isMac={isMac} />
              </li>
            </ul>
          </section>

          {scopedCommands.length > 0 ? (
            <section aria-labelledby="shortcuts-scope-heading" className="flex flex-col gap-2">
              <h3
                id="shortcuts-scope-heading"
                className="m-0 text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase"
              >
                Current page
              </h3>
              <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-0">
                {scopedCommands.map((cmd) => (
                  <li
                    key={cmd.id}
                    className="flex min-h-[44px] items-center justify-between gap-3 px-3 py-2 text-[length:var(--text-sm)]"
                  >
                    <span className="text-fg">{cmd.label}</span>
                    <KbdCombo keys={cmd.keys} isMac={isMac} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </ModalDialog>
    </>
  );
}
