import {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Key } from 'react-aria-components';
import { readBooleanStorage, subscribeDeviceKey, writeBooleanStorage } from '@/lib/storage';
import { dismissLatestToast, triggerActiveUndo } from '@/ui/Toast';
import type { PaletteEntry } from './CommandOverlays';
import type { ActionContext, CommandContribution, CommandScope } from './contributions';
import { normalizeKeyCombo, useAppRegistry } from './registry';

const LazyCommandOverlays = lazy(() =>
  import('./CommandOverlays').then((mod) => ({ default: mod.CommandOverlays })),
);

const CHORD_TIMEOUT_MS = 1_500;

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
  'image',
  'hidden',
]);

// --- Device-local WCAG 2.1.4 Keyboard shortcuts switch ---

function getShortcutsEnabledSnapshot(): boolean {
  return readBooleanStorage('castiron.shortcuts.enabled', true);
}

function subscribeShortcutsEnabled(listener: () => void): () => void {
  return subscribeDeviceKey('castiron.shortcuts.enabled', listener);
}

export function setShortcutsEnabled(enabled: boolean): void {
  writeBooleanStorage('castiron.shortcuts.enabled', enabled);
}

/**
 * Device-local WCAG 2.1.4 switch (`localStorage['castiron.shortcuts.enabled']`, default `true`).
 * Disables single-character shortcuts and `g`-chords while keeping modifier shortcuts and Escape active.
 * Shared with B8's Settings → General.
 */
export function useShortcutsEnabled(): readonly [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(
    subscribeShortcutsEnabled,
    getShortcutsEnabledSnapshot,
    () => true,
  );
  const update = useCallback((next: boolean) => {
    setShortcutsEnabled(next);
  }, []);
  return [enabled, update] as const;
}

// --- Platform & target helpers ---

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform = navigator.platform || navigator.userAgent || '';
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

/** Formats a shortcut string into display badges (`⌘` on Apple platforms, `Ctrl` on Windows/Linux). */
export function formatShortcutParts(keys: string, isMac: boolean = isMacPlatform()): string[] {
  const trimmed = keys.trim();
  if (trimmed.includes(' ')) {
    return trimmed.split(/\s+/).map((part) => part.toUpperCase());
  }
  if (trimmed.includes('+') && trimmed.length > 1) {
    return trimmed.split('+').map((part) => {
      const lower = part.trim().toLowerCase();
      if (lower === 'mod') return isMac ? '⌘' : 'Ctrl';
      if (lower === 'alt') return isMac ? '⌥' : 'Alt';
      if (lower === 'shift') return isMac ? '⇧' : 'Shift';
      if (lower === 'enter') return 'Enter';
      return part.trim().toUpperCase();
    });
  }
  if (/^[a-z]$/i.test(trimmed)) return [trimmed.toUpperCase()];
  return [trimmed];
}

function asElement(target: EventTarget | null): HTMLElement | null {
  if (!target || typeof target !== 'object') return null;
  if ('tagName' in target) return target as HTMLElement;
  return null;
}

function isEditableElement(el: HTMLElement): boolean {
  if (el.isContentEditable) return true;
  const attr = el.getAttribute('contenteditable');
  if (attr === '' || attr === 'true' || attr === 'plaintext-only') return true;
  return (
    el.closest(
      '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
    ) !== null
  );
}

/**
 * True for ANY form input (every input type including checkbox, radio, range, date, set-complete switch),
 * `<textarea>`, `<select>`, or `[contenteditable]`. Single keys and `g` chords never fire here.
 */
export function isInputLike(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return isEditableElement(el);
}

/**
 * True for a text-entry control (`<textarea>`, `[contenteditable]`, or an `<input>` taking typed text
 * or `inputMode="decimal"|"numeric"`). `Mod+Z` is never intercepted inside a text-entry control so
 * native text undo runs; anywhere else (including checkboxes/switches) `Mod+Z` triggers visible Undo.
 */
export function isTextEntryControl(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (isEditableElement(el)) return true;
  if (tag === 'INPUT') {
    const input = el as HTMLInputElement;
    const inputMode = (input.getAttribute('inputmode') ?? input.inputMode).toLowerCase();
    if (inputMode === 'decimal' || inputMode === 'numeric') return true;
    const type = (input.getAttribute('type') ?? 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

export function scopeMatchesPath(scope: CommandScope, pathname: string): boolean {
  if (scope === 'global') return true;
  const normalizedScope = scope.length > 1 && scope.endsWith('/') ? scope.slice(0, -1) : scope;
  const normalizedPath =
    pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return normalizedPath === normalizedScope || normalizedPath.startsWith(`${normalizedScope}/`);
}

function normalizeEventSingleKey(key: string): string {
  if (/^[a-zA-Z]$/.test(key)) return key.toLowerCase();
  if (/^(enter|escape|tab|space|backspace|delete)$/i.test(key)) return key.toLowerCase();
  return key;
}

// --- Command Overlay Context ---

export interface CommandsContextValue {
  readonly isPaletteOpen: boolean;
  readonly openPalette: () => void;
  readonly closePalette: () => void;
  readonly isShortcutsOpen: boolean;
  readonly openShortcuts: () => void;
  readonly closeShortcuts: () => void;
}

const CommandsContext = createContext<CommandsContextValue>({
  isPaletteOpen: false,
  openPalette: () => {},
  closePalette: () => {},
  isShortcutsOpen: false,
  openShortcuts: () => {},
  closeShortcuts: () => {},
});

export function useCommandsOverlay(): CommandsContextValue {
  return useContext(CommandsContext);
}

// --- Provider & Keyboard Listener ---

export interface CommandProviderProps {
  readonly pathname: string;
  readonly navigate: (to: string) => void | Promise<void>;
  readonly children: ReactNode;
}

export function CommandProvider({ pathname, navigate, children }: CommandProviderProps) {
  const registry = useAppRegistry();
  const [shortcutsEnabled, setShortcutsEnabledState] = useShortcutsEnabled();
  const [isPaletteOpen, setPaletteOpen] = useState(false);
  const [isShortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');

  const chordTimerRef = useRef<number | null>(null);
  const chordPrefixRef = useRef<string | null>(null);

  const clearPendingChord = useCallback(() => {
    if (chordTimerRef.current !== null) {
      window.clearTimeout(chordTimerRef.current);
      chordTimerRef.current = null;
    }
    chordPrefixRef.current = null;
  }, []);

  const openPalette = useCallback(() => {
    setShortcutsOpen(false);
    setPaletteQuery('');
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback(() => {
    setPaletteOpen(false);
  }, []);

  const openShortcuts = useCallback(() => {
    setPaletteOpen(false);
    setShortcutsOpen(true);
  }, []);

  const closeShortcuts = useCallback(() => {
    setShortcutsOpen(false);
  }, []);

  useEffect(() => {
    if (isPaletteOpen || isShortcutsOpen) {
      clearPendingChord();
    }
  }, [clearPendingChord, isPaletteOpen, isShortcutsOpen]);

  const actionContext = useMemo<ActionContext>(() => ({ navigate }), [navigate]);

  const builtInCommands = useMemo<readonly CommandContribution[]>(
    () => [
      {
        id: 'shell.palette',
        keys: 'Mod+K',
        label: 'Open command palette',
        scope: 'global',
        run: () => {
          openPalette();
        },
      },
      {
        id: 'shell.shortcuts',
        keys: '?',
        label: 'Keyboard shortcuts',
        scope: 'global',
        run: () => {
          setShortcutsOpen((prev) => !prev);
        },
      },
      {
        id: 'shell.goToday',
        keys: 'g t',
        label: 'Go to Today',
        scope: 'global',
        run: (ctx) => ctx.navigate('/today'),
      },
      {
        id: 'shell.goFood',
        keys: 'g f',
        label: 'Go to Food',
        scope: 'global',
        run: (ctx) => ctx.navigate('/food'),
      },
      {
        id: 'shell.goTrain',
        keys: 'g w',
        label: 'Go to Train',
        scope: 'global',
        run: (ctx) => ctx.navigate('/train'),
      },
      {
        id: 'shell.goProgress',
        keys: 'g p',
        label: 'Go to Progress',
        scope: 'global',
        run: (ctx) => ctx.navigate('/progress'),
      },
      {
        id: 'shell.goBody',
        keys: 'g b',
        label: 'Go to Body',
        scope: 'global',
        run: (ctx) => ctx.navigate('/body'),
      },
      {
        id: 'shell.goSettings',
        keys: 'g s',
        label: 'Go to Settings',
        scope: 'global',
        run: (ctx) => ctx.navigate('/settings'),
      },
    ],
    [openPalette],
  );

  const allCommands = useMemo(
    () => [...builtInCommands, ...registry.commands],
    [builtInCommands, registry.commands],
  );

  const activeCommands = useMemo(
    () => allCommands.filter((cmd) => scopeMatchesPath(cmd.scope, pathname)),
    [allCommands, pathname],
  );

  // Cancel any pending chord whenever focus enters an input-like element.
  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      if (isInputLike(event.target)) {
        clearPendingChord();
      }
    };
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [clearPendingChord]);

  useEffect(() => clearPendingChord, [clearPendingChord]);

  // Global keyboard handler implementing D1 `ia.md` §5 and U1 deliverable #7.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing) return;

      const hasMod = (event.metaKey || event.ctrlKey) && !event.altKey;
      const lowerKey = event.key.toLowerCase();

      // 1. Mod+K opens the Command Palette everywhere (runs normally & cancels any pending g chord).
      if (hasMod && !event.shiftKey && lowerKey === 'k') {
        event.preventDefault();
        clearPendingChord();
        setShortcutsOpen(false);
        setPaletteOpen((prev) => {
          if (!prev) setPaletteQuery('');
          return !prev;
        });
        return;
      }

      // 2. Mod+Z runs visible Undo everywhere except inside text-entry controls (and cancels pending chord).
      if (hasMod && !event.shiftKey && lowerKey === 'z') {
        clearPendingChord();
        if (!isTextEntryControl(event.target) && triggerActiveUndo()) {
          event.preventDefault();
        }
        return;
      }

      // 3. Mod+Enter runs any scoped Mod+Enter command (works inside inputs and when 2.1.4 switch is off).
      if (hasMod && !event.shiftKey && event.key === 'Enter') {
        clearPendingChord();
        const match = activeCommands.find((cmd) => normalizeKeyCombo(cmd.keys) === 'mod+enter');
        if (match) {
          event.preventDefault();
          void match.run(actionContext);
        }
        return;
      }

      // 4. Escape cancels a pending chord, or dismisses an open toast when no modal is open.
      if (event.key === 'Escape') {
        if (chordPrefixRef.current !== null) {
          event.preventDefault();
          clearPendingChord();
          return;
        }
        if (!isPaletteOpen && !isShortcutsOpen) {
          dismissLatestToast();
        }
        return;
      }

      // 5. Any other Ctrl, Meta, or Alt combo (including AltGr where ctrlKey && altKey are both set):
      // never triggers single-key shortcuts or chords, and cancels a pending chord on non-modifier keys.
      if (event.ctrlKey || event.metaKey || event.altKey) {
        if (
          event.key !== 'Shift' &&
          event.key !== 'Control' &&
          event.key !== 'Meta' &&
          event.key !== 'Alt' &&
          event.key !== 'AltGraph'
        ) {
          clearPendingChord();
        }
        return;
      }

      // 6. Single-key shortcuts and g-chords respect WCAG 2.1.4 switch and input focus.
      if (!shortcutsEnabled) return;
      if (isInputLike(event.target)) return;

      // Ignore bare modifier key presses so Shift+? works naturally.
      if (
        event.key === 'Shift' ||
        event.key === 'Control' ||
        event.key === 'Meta' ||
        event.key === 'Alt' ||
        event.key === 'AltGraph'
      ) {
        return;
      }

      const normalized = normalizeEventSingleKey(event.key);

      // 6a. Pending chord window (`g` + second key): always consume the key.
      if (chordPrefixRef.current !== null) {
        const chordCombo = `${chordPrefixRef.current} ${normalized}`;
        clearPendingChord();
        event.preventDefault();
        const match = activeCommands.find((cmd) => normalizeKeyCombo(cmd.keys) === chordCombo);
        if (match) {
          void match.run(actionContext);
        }
        return;
      }

      // 6b. While shortcuts dialog is open, `?` closes it; block other single-key shortcuts.
      if (isShortcutsOpen) {
        if (event.key === '?') {
          event.preventDefault();
          setShortcutsOpen(false);
        }
        return;
      }

      if (isPaletteOpen) return;

      // 6c. Start a `g` chord if any active command uses `g <key>`.
      const hasChord = activeCommands.some((cmd) =>
        normalizeKeyCombo(cmd.keys).startsWith(`${normalized} `),
      );
      if (hasChord) {
        event.preventDefault();
        chordPrefixRef.current = normalized;
        chordTimerRef.current = window.setTimeout(() => {
          chordPrefixRef.current = null;
          chordTimerRef.current = null;
        }, CHORD_TIMEOUT_MS);
        return;
      }

      // 6d. Direct single-key match.
      const match = activeCommands.find((cmd) => normalizeKeyCombo(cmd.keys) === normalized);
      if (match) {
        event.preventDefault();
        void match.run(actionContext);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    actionContext,
    activeCommands,
    clearPendingChord,
    isPaletteOpen,
    isShortcutsOpen,
    shortcutsEnabled,
  ]);

  const paletteEntries = useMemo<readonly PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [];
    const seenIds = new Set<string>();

    for (const action of registry.quickActions) {
      const id = `quickAction.${action.id}`;
      seenIds.add(id);
      entries.push({
        id,
        label: action.label,
        ...(action.shortcut ? { keys: action.shortcut } : {}),
        group: 'Actions',
        run: async () => {
          if (action.run) {
            await action.run(actionContext);
          } else if (action.to) {
            await actionContext.navigate(action.to);
          }
        },
      });
    }

    for (const cmd of activeCommands) {
      if (cmd.id === 'shell.palette' || seenIds.has(cmd.id)) continue;
      seenIds.add(cmd.id);
      entries.push({
        id: cmd.id,
        label: cmd.label,
        keys: cmd.keys,
        group: cmd.scope === 'global' ? 'Navigation' : 'This page',
        run: () => cmd.run(actionContext),
      });
    }

    return entries;
  }, [actionContext, activeCommands, registry.quickActions]);

  const isMac = isMacPlatform();

  const globalCommands = useMemo(
    () => activeCommands.filter((cmd) => cmd.scope === 'global'),
    [activeCommands],
  );
  const scopedCommands = useMemo(
    () => activeCommands.filter((cmd) => cmd.scope !== 'global'),
    [activeCommands],
  );

  const handlePaletteAction = useCallback(
    (key: Key) => {
      const entry = paletteEntries.find((e) => e.id === String(key));
      setPaletteOpen(false);
      if (entry) {
        void entry.run();
      }
    },
    [paletteEntries],
  );

  const contextValue = useMemo<CommandsContextValue>(
    () => ({
      isPaletteOpen,
      openPalette,
      closePalette,
      isShortcutsOpen,
      openShortcuts,
      closeShortcuts,
    }),
    [closePalette, closeShortcuts, isPaletteOpen, isShortcutsOpen, openPalette, openShortcuts],
  );

  return (
    <CommandsContext.Provider value={contextValue}>
      {children}
      {isPaletteOpen || isShortcutsOpen ? (
        <Suspense fallback={null}>
          <LazyCommandOverlays
            isPaletteOpen={isPaletteOpen}
            onPaletteOpenChange={setPaletteOpen}
            paletteQuery={paletteQuery}
            onPaletteQueryChange={setPaletteQuery}
            paletteEntries={paletteEntries}
            onPaletteAction={handlePaletteAction}
            isShortcutsOpen={isShortcutsOpen}
            onShortcutsOpenChange={setShortcutsOpen}
            shortcutsEnabled={shortcutsEnabled}
            onShortcutsEnabledChange={setShortcutsEnabledState}
            globalCommands={globalCommands}
            scopedCommands={scopedCommands}
            isMac={isMac}
          />
        </Suspense>
      ) : null}
    </CommandsContext.Provider>
  );
}
