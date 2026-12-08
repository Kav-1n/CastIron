import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sun } from 'lucide-react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Sheet } from '@/ui/Dialog';
import { SetCompleteSwitch } from '@/ui/Switch';
import { ToastRegion, pushToast, resetToastsForTests } from '@/ui/Toast';
import {
  CommandProvider,
  formatShortcutParts,
  isInputLike,
  isTextEntryControl,
  setShortcutsEnabled,
} from './commands';
import { RegistryContext, buildRegistry } from './registry';

describe('app/commands (PL-7, WCAG 2.1.4)', () => {
  beforeAll(async () => {
    await Promise.all([import('./CommandOverlays'), import('@/ui/Dialog')]);
  }, 60_000);

  afterEach(() => {
    vi.useRealTimers();
    resetToastsForTests();
    window.localStorage.clear();
  });

  it('formats platform modifier keys accurately for macOS vs Windows', () => {
    expect(formatShortcutParts('Mod+K', true)).toEqual(['⌘', 'K']);
    expect(formatShortcutParts('Mod+K', false)).toEqual(['Ctrl', 'K']);
    expect(formatShortcutParts('g t', true)).toEqual(['G', 'T']);
    expect(formatShortcutParts('?', false)).toEqual(['?']);
  });

  it('distinguishes input-like controls from text-entry controls accurately', () => {
    const textInput = document.createElement('input');
    textInput.type = 'text';
    const decimalInput = document.createElement('input');
    decimalInput.setAttribute('inputmode', 'decimal');
    const checkboxInput = document.createElement('input');
    checkboxInput.type = 'checkbox';
    const rangeInput = document.createElement('input');
    rangeInput.type = 'range';
    const select = document.createElement('select');
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');

    for (const el of [
      textInput,
      decimalInput,
      checkboxInput,
      rangeInput,
      select,
      textarea,
      editable,
    ]) {
      expect(isInputLike(el)).toBe(true);
    }

    expect(isTextEntryControl(textInput)).toBe(true);
    expect(isTextEntryControl(decimalInput)).toBe(true);
    expect(isTextEntryControl(textarea)).toBe(true);
    expect(isTextEntryControl(editable)).toBe(true);
    expect(isTextEntryControl(checkboxInput)).toBe(false);
    expect(isTextEntryControl(rangeInput)).toBe(false);
    expect(isTextEntryControl(select)).toBe(false);
  });

  it('runs g-chords, scoped commands, and consumes invalid second keys without firing single-key shortcuts', () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    const quickAdd = vi.fn();
    const foodAdd = vi.fn();
    const registry = buildRegistry([
      {
        quickActions: [
          { id: 'quick', label: 'Quick add', icon: Sun, shortcut: 'q', run: quickAdd },
        ],
        commands: [{ id: 'food.new', keys: 'n', label: 'Add food', scope: '/food', run: foodAdd }],
      },
    ]);

    render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/food/2026-12-06" navigate={navigate}>
          <button type="button">Outside</button>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    // Valid g-chord (`g t` -> /today)
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 't' });
    expect(navigate).toHaveBeenCalledWith('/today');

    // Invalid second key (`g` then `q`) cancels the chord AND is consumed (does NOT trigger `q`!)
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 'q' });
    expect(quickAdd).not.toHaveBeenCalled();

    // Direct single-key works once chord is cleared (case-insensitive)
    fireEvent.keyDown(window, { key: 'Q' });
    expect(quickAdd).toHaveBeenCalledTimes(1);

    // Scoped `/food` command fires on `/food/2026-12-06`
    fireEvent.keyDown(window, { key: 'n' });
    expect(foodAdd).toHaveBeenCalledTimes(1);

    // Repeat and IME composition events are ignored
    fireEvent.keyDown(window, { key: 'q', repeat: true });
    fireEvent.keyDown(window, { key: 'q', isComposing: true });
    expect(quickAdd).toHaveBeenCalledTimes(1);

    // Pending g chord times out after 1,500 ms
    fireEvent.keyDown(window, { key: 'g' });
    act(() => {
      vi.advanceTimersByTime(1_600);
    });
    fireEvent.keyDown(window, { key: 'q' });
    expect(quickAdd).toHaveBeenCalledTimes(2);
  });

  it('ignores single keys and g chords in ALL inputs, and cancels pending chord on focus entering an input', () => {
    const navigate = vi.fn();
    const quickAdd = vi.fn();
    const modEnter = vi.fn();
    const registry = buildRegistry([
      {
        commands: [
          { id: 'global.q', keys: 'q', label: 'Quick add', scope: 'global', run: quickAdd },
          {
            id: 'train.complete',
            keys: 'Mod+Enter',
            label: 'Complete set',
            scope: '/train',
            run: modEnter,
          },
        ],
      },
    ]);

    render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/train/workout/1" navigate={navigate}>
          <input aria-label="Weight" type="text" />
          <input aria-label="Range" type="range" />
          <SetCompleteSwitch checked={false} onChange={() => {}} aria-label="Complete set 1" />
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    const weightInput = screen.getByLabelText('Weight');
    const rangeInput = screen.getByLabelText('Range');
    const setSwitch = screen.getByLabelText('Complete set 1');

    // Single keys ignored in text input, range input, and SetCompleteSwitch
    fireEvent.keyDown(weightInput, { key: 'q' });
    fireEvent.keyDown(rangeInput, { key: 'q' });
    fireEvent.keyDown(setSwitch, { key: 'q' });
    expect(quickAdd).not.toHaveBeenCalled();

    // Mod+Enter STILL works inside an input
    fireEvent.keyDown(weightInput, { key: 'Enter', ctrlKey: true });
    expect(modEnter).toHaveBeenCalledTimes(1);

    // Focus entering an input cancels a pending `g` chord
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.focusIn(weightInput);
    fireEvent.keyDown(window, { key: 't' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('defers Mod+Z inside text-entry controls, but triggers visible Undo on SetCompleteSwitch', () => {
    const undoSpy = vi.fn();
    render(
      <CommandProvider pathname="/train/workout/1" navigate={() => {}}>
        <ToastRegion />
        <textarea aria-label="Notes" />
        <SetCompleteSwitch checked={false} onChange={() => {}} aria-label="Complete set 1" />
      </CommandProvider>,
    );

    act(() => {
      pushToast({
        message: 'Set deleted',
        variant: 'undo',
        action: { label: 'Undo', onAction: undoSpy },
      });
    });

    // Inside textarea -> Mod+Z does NOT trigger toast undo
    const textarea = screen.getByLabelText('Notes');
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    expect(undoSpy).not.toHaveBeenCalled();

    // On SetCompleteSwitch (checkbox, not text-entry) -> Mod+Z DOES trigger visible Undo
    const setSwitch = screen.getByLabelText('Complete set 1');
    fireEvent.keyDown(setSwitch, { key: 'z', ctrlKey: true });
    expect(undoSpy).toHaveBeenCalledTimes(1);
  });

  it('runs Mod+K normally while a g chord is pending and cancels the chord (D1 review edge case)', async () => {
    const navigate = vi.fn();
    render(
      <CommandProvider pathname="/today" navigate={navigate}>
        <button type="button">Body</button>
      </CommandProvider>,
    );

    // Start `g` chord, then press Ctrl+K before second key
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    // Command palette opens normally
    expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();

    // Close palette and press `t` — chord was cancelled so it must not navigate to Today
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(window, { key: 't' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('never fires a single-key shortcut or chord on AltGr events (ctrlKey && altKey, D1 review edge case)', () => {
    const navigate = vi.fn();
    const quickAdd = vi.fn();
    const registry = buildRegistry([
      {
        commands: [
          { id: 'global.q', keys: 'q', label: 'Quick add', scope: 'global', run: quickAdd },
        ],
      },
    ]);

    render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/today" navigate={navigate}>
          <button type="button">Body</button>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    // AltGr on European keyboards sets both ctrlKey and altKey (e.g. AltGr+Q produces '@', or key 'q')
    fireEvent.keyDown(window, { key: 'q', ctrlKey: true, altKey: true });
    expect(quickAdd).not.toHaveBeenCalled();

    // AltGr + g must NOT start a chord
    fireEvent.keyDown(window, { key: 'g', ctrlKey: true, altKey: true });
    fireEvent.keyDown(window, { key: 't' });
    expect(navigate).not.toHaveBeenCalled();

    // AltGr + t during a pending chord must NOT complete the chord
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 't', ctrlKey: true, altKey: true });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('respects the WCAG 2.1.4 Keyboard shortcuts switch and supports searchable Command Palette + ? overlay', async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    const foodAction = vi.fn();
    const registry = buildRegistry([
      {
        quickActions: [
          { id: 'qa.water', label: 'Add water', icon: Sun, shortcut: 'w', run: foodAction },
        ],
        commands: [
          { id: 'food.copy', keys: 'c', label: 'Copy yesterday', scope: '/food', run: foodAction },
        ],
      },
    ]);

    render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/food/2026-12-06" navigate={navigate}>
          <button type="button">Page</button>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    // Open `?` shortcuts dialog
    fireEvent.keyDown(window, { key: '?' });
    expect(await screen.findByRole('heading', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('Current page')).toBeInTheDocument();
    expect(screen.getByText('Copy yesterday')).toBeInTheDocument();

    // Toggle WCAG 2.1.4 switch off
    const toggle = screen.getByRole('switch', { name: /Keyboard shortcuts/i });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(window.localStorage.getItem('castiron.shortcuts.enabled')).toBe('false');

    // Close dialog via Close button
    await user.click(screen.getByRole('button', { name: 'Close Keyboard shortcuts' }));

    // Single keys and g-chords are disabled now
    fireEvent.keyDown(window, { key: 'w' });
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 't' });
    expect(foodAction).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    // Mod+K STILL works when 2.1.4 switch is off
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const searchBox = await screen.findByLabelText('Search commands and actions');
    await user.type(searchBox, 'Add water');
    const option = await screen.findByRole('option', { name: /Add water/i });
    await user.click(option);
    expect(foodAction).toHaveBeenCalledTimes(1);

    setShortcutsEnabled(true);
  });

  it('honours event.defaultPrevented, ARIA widget roles, modal dialog guards, and Escape overlay guards', async () => {
    const navigate = vi.fn();
    const quickAdd = vi.fn();
    const undoSpy = vi.fn();
    const registry = buildRegistry([
      {
        commands: [
          { id: 'global.q', keys: 'q', label: 'Quick add', scope: 'global', run: quickAdd },
        ],
      },
    ]);

    const { rerender } = render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/today" navigate={navigate}>
          <ToastRegion />
          <div role="textbox" tabIndex={0} aria-label="Custom editor" />
          <div role="listbox" tabIndex={0} aria-label="Custom list" />
          <button
            type="button"
            onKeyDown={(e) => {
              e.preventDefault();
            }}
          >
            Consumes keydown
          </button>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    // 1. event.defaultPrevented prevents any global shortcut from firing
    const consumer = screen.getByRole('button', { name: 'Consumes keydown' });
    fireEvent.keyDown(consumer, { key: 'q' });
    fireEvent.keyDown(consumer, { key: 'k', ctrlKey: true });
    expect(quickAdd).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();

    // 2. ARIA widget roles (`textbox`, `listbox`, etc.) block single keys and g chords
    const customEditor = screen.getByRole('textbox', { name: 'Custom editor' });
    fireEvent.keyDown(customEditor, { key: 'q' });
    fireEvent.keyDown(customEditor, { key: 'g' });
    fireEvent.keyDown(customEditor, { key: 't' });
    expect(quickAdd).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    // 3. Escape does not dismiss a visible toast when an open popup/listbox is present
    act(() => {
      pushToast({
        message: 'Item removed',
        variant: 'undo',
        action: { label: 'Undo', onAction: undoSpy },
      });
    });
    expect(document.querySelector('[data-ui="toast"]')).toHaveTextContent('Item removed');

    fireEvent.keyDown(window, { key: 'Escape' });
    // Still visible because `role="listbox"` is mounted in the document
    expect(document.querySelector('[data-ui="toast"]')).toHaveTextContent('Item removed');

    // 4. With another modal dialog (e.g. Customize sheet) open, single keys, `g` chords, `?`, and `Mod+K`
    //    are suppressed, while `Mod+Z` still fires outside text-entry controls.
    rerender(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/today" navigate={navigate}>
          <ToastRegion />
          <Sheet isOpen onOpenChange={() => {}} title="Customize Today">
            <button type="button">Sheet action</button>
          </Sheet>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    const sheetButton = await screen.findByRole('button', { name: 'Sheet action' });
    fireEvent.keyDown(sheetButton, { key: 'g' });
    fireEvent.keyDown(sheetButton, { key: 't' });
    fireEvent.keyDown(sheetButton, { key: '?' });
    fireEvent.keyDown(sheetButton, { key: 'k', ctrlKey: true });
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();

    // Escape does not dismiss the toast while the sheet modal is open
    fireEvent.keyDown(sheetButton, { key: 'Escape' });
    expect(document.querySelector('[data-ui="toast"]')).toHaveTextContent('Item removed');

    // Mod+Z still triggers visible Undo from a non-text button inside the modal
    fireEvent.keyDown(sheetButton, { key: 'z', ctrlKey: true });
    expect(undoSpy).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending g chord without preventing Tab navigation', () => {
    const navigate = vi.fn();
    render(
      <CommandProvider pathname="/today" navigate={navigate}>
        <button type="button">First</button>
        <button type="button">Second</button>
      </CommandProvider>,
    );

    fireEvent.keyDown(window, { key: 'g' });
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true });
    window.dispatchEvent(tabEvent);

    // Tab must NOT have preventDefault called so native keyboard navigation moves focus normally
    expect(tabEvent.defaultPrevented).toBe(false);

    // Chord was cancelled, so pressing `t` does not navigate
    fireEvent.keyDown(window, { key: 't' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('closes the Command Palette on the first Escape even when query is non-empty and reopens empty', async () => {
    const user = userEvent.setup();
    render(
      <CommandProvider pathname="/today" navigate={() => {}}>
        <button type="button">Trigger</button>
      </CommandProvider>,
    );

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const searchBox = await screen.findByLabelText('Search commands and actions');
    await user.type(searchBox, 'Settings');
    expect(searchBox).toHaveValue('Settings');

    // First Escape immediately closes the palette (does not merely clear the SearchField)
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();
    });

    // Reopening starts with an empty query
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const reopenedSearch = await screen.findByLabelText('Search commands and actions');
    expect(reopenedSearch).toHaveValue('');
  });

  it('closes the Command Palette and the shortcuts dialog on Escape pressed on the page behind them (K24)', async () => {
    render(
      <CommandProvider pathname="/today" navigate={() => {}}>
        <button type="button">Trigger</button>
      </CommandProvider>,
    );
    // Hidden from assistive tech while a dialog is open, hence `hidden: true`.
    const trigger = screen.getByRole('button', { name: 'Trigger', hidden: true });

    // WebKit moves focus into the dialog a moment after it appears: Escape then lands on the page behind it.
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await screen.findByLabelText('Search commands and actions');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();
    });

    fireEvent.keyDown(trigger, { key: '?' });
    await screen.findByRole('heading', { name: 'Keyboard shortcuts' });
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument();
    });
  });

  it('returns focus to the opener after the palette closes, on <main> after a navigating action (K24)', async () => {
    const user = userEvent.setup();
    render(
      <CommandProvider pathname="/today" navigate={() => {}}>
        <button type="button">Trigger</button>
        <main tabIndex={-1}>Content</main>
      </CommandProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'Trigger' });
    trigger.focus();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await screen.findByLabelText('Search commands and actions');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('matches Mod+K and Mod+Z on non-Latin layouts via code without breaking Dvorak', async () => {
    const undoSpy = vi.fn();
    render(
      <CommandProvider pathname="/today" navigate={() => {}}>
        <ToastRegion />
        <button type="button">Page</button>
      </CommandProvider>,
    );

    // Dvorak: physical KeyK produces 'v' — must NOT open Command Palette
    fireEvent.keyDown(window, { key: 'v', code: 'KeyK', ctrlKey: true });
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();

    // Dvorak: physical KeyV produces 'k' — MUST open Command Palette
    fireEvent.keyDown(window, { key: 'k', code: 'KeyV', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();

    // Close palette via Cyrillic key 'л' on physical KeyK (non-Latin fallback uses event.code)
    fireEvent.keyDown(window, { key: 'л', code: 'KeyK', ctrlKey: true });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();
    });

    // Cyrillic 'л' on KeyK opens it again
    fireEvent.keyDown(window, { key: 'л', code: 'KeyK', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    // Non-Latin Mod+Z: Cyrillic 'я' on KeyZ triggers visible Undo, while Dvorak ';' on KeyZ does not
    act(() => {
      pushToast({
        message: 'Workout deleted',
        variant: 'undo',
        action: { label: 'Undo', onAction: undoSpy },
      });
    });

    fireEvent.keyDown(window, { key: ';', code: 'KeyZ', ctrlKey: true });
    expect(undoSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'я', code: 'KeyZ', ctrlKey: true });
    expect(undoSpy).toHaveBeenCalledTimes(1);
  });

  it('lists palette-only commands in Mod+K without <kbd>, ignores them on keydown without throwing, and omits them from ?', async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    const globalKeyless = vi.fn();
    const acceptCheckIn = vi.fn();
    const keepTargets = vi.fn();
    const registry = buildRegistry([
      {
        commands: [
          {
            id: 'targets.recalc',
            label: 'Recalculate targets',
            scope: 'global',
            run: globalKeyless,
          },
          {
            id: 'checkin.accept',
            label: 'Accept check-in',
            scope: '/check-in',
            run: acceptCheckIn,
          },
          {
            id: 'checkin.keep',
            label: 'Keep current targets',
            scope: '/check-in',
            run: keepTargets,
          },
        ],
      },
    ]);

    const windowErrors: ErrorEvent[] = [];
    const onWindowError = (event: ErrorEvent) => {
      windowErrors.push(event);
    };
    window.addEventListener('error', onWindowError);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { rerender } = render(
        <RegistryContext.Provider value={registry}>
          <CommandProvider pathname="/check-in" navigate={navigate}>
            <button type="button">Check-in body</button>
          </CommandProvider>
        </RegistryContext.Provider>,
      );

      // Keydowns across all four matchers (Mod+Enter, g-chord, single key, ?) never throw and never run keyless commands
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'x' });
      fireEvent.keyDown(window, { key: 'g' });
      fireEvent.keyDown(window, { key: 'x' });
      fireEvent.keyDown(window, { key: 'g' });
      fireEvent.keyDown(window, { key: 't' });
      expect(navigate).toHaveBeenCalledWith('/today');
      expect(globalKeyless).not.toHaveBeenCalled();
      expect(acceptCheckIn).not.toHaveBeenCalled();
      expect(keepTargets).not.toHaveBeenCalled();
      expect(windowErrors).toEqual([]);
      expect(consoleErrorSpy).not.toHaveBeenCalled();

      // Open `?` dialog: keyless global and scoped commands are omitted; "Current page" section disappears
      // because every scoped command on `/check-in` is keyless.
      fireEvent.keyDown(window, { key: '?' });
      expect(
        await screen.findByRole('heading', { name: 'Keyboard shortcuts' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Global')).toBeInTheDocument();
      expect(screen.queryByText('Current page')).not.toBeInTheDocument();
      expect(screen.queryByText('Recalculate targets')).not.toBeInTheDocument();
      expect(screen.queryByText('Accept check-in')).not.toBeInTheDocument();
      expect(screen.queryByText('Keep current targets')).not.toBeInTheDocument();
      // Keyed global shortcuts still appear in `?`
      expect(screen.getByText('Go to Today')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Keyboard shortcuts' }));

      // Open Command Palette on `/check-in`: global and scoped keyless commands appear with no <kbd>
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
      await screen.findByLabelText('Search commands and actions');

      const globalOption = await screen.findByRole('option', { name: 'Recalculate targets' });
      const acceptOption = screen.getByRole('option', { name: 'Accept check-in' });
      const keepOption = screen.getByRole('option', { name: 'Keep current targets' });
      expect(globalOption.querySelector('kbd')).toBeNull();
      expect(acceptOption.querySelector('kbd')).toBeNull();
      expect(keepOption.querySelector('kbd')).toBeNull();

      // Choosing a keyless command from the palette runs it exactly once
      await user.click(acceptOption);
      expect(acceptCheckIn).toHaveBeenCalledTimes(1);
      expect(keepTargets).not.toHaveBeenCalled();
      expect(globalKeyless).not.toHaveBeenCalled();

      // On another route (`/today`), global keyless stays in the palette while `/check-in` scoped ones do not
      rerender(
        <RegistryContext.Provider value={registry}>
          <CommandProvider pathname="/today" navigate={navigate}>
            <button type="button">Today body</button>
          </CommandProvider>
        </RegistryContext.Provider>,
      );

      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
      await screen.findByLabelText('Search commands and actions');
      const globalOnToday = await screen.findByRole('option', { name: 'Recalculate targets' });
      expect(globalOnToday.querySelector('kbd')).toBeNull();
      expect(screen.queryByRole('option', { name: 'Accept check-in' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('option', { name: 'Keep current targets' }),
      ).not.toBeInTheDocument();

      await user.click(globalOnToday);
      expect(globalKeyless).toHaveBeenCalledTimes(1);

      expect(windowErrors).toEqual([]);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('error', onWindowError);
      consoleErrorSpy.mockRestore();
    }
  });

  it('shows only keyed scoped commands under Current page in ? when keyed and keyless share a scope', async () => {
    const keyedRun = vi.fn();
    const keylessRun = vi.fn();
    const registry = buildRegistry([
      {
        commands: [
          { id: 'food.new', keys: 'n', label: 'Add food', scope: '/food', run: keyedRun },
          { id: 'food.palette', label: 'Food palette only', scope: '/food', run: keylessRun },
        ],
      },
    ]);

    render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/food/2026-12-06" navigate={() => {}}>
          <button type="button">Food</button>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    fireEvent.keyDown(window, { key: 'n' });
    expect(keyedRun).toHaveBeenCalledTimes(1);
    expect(keylessRun).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: '?' });
    expect(await screen.findByRole('heading', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(screen.getByText('Current page')).toBeInTheDocument();
    expect(screen.getByText('Add food')).toBeInTheDocument();
    expect(screen.queryByText('Food palette only')).not.toBeInTheDocument();
  });
});
