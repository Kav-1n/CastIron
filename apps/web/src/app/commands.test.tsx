import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sun } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
});
