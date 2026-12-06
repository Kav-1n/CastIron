import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { readBooleanStorage, subscribeDeviceKey, writeBooleanStorage } from '@/lib/storage';
import { Button, IconButton } from './Button';

export type ToastVariant = 'neutral' | 'success' | 'undo' | 'error' | 'update';

export const DEFAULT_UNDO_DURATION_MS = 8_000;
export const MIN_UNDO_DURATION_MS = 5_000;
export const DEFAULT_TOAST_DURATION_MS = 4_000;

const DESKTOP_TOAST_QUERY = '(min-width: 1024px)';

export interface ToastAction {
  readonly label: string;
  readonly onAction: () => void | Promise<void>;
}

export interface ToastInput {
  readonly id?: string;
  readonly message: string;
  readonly variant?: ToastVariant;
  readonly action?: ToastAction;
  /** Duration in ms; `null` keeps the toast until dismissed. Undo toasts enforce a 5 s floor. */
  readonly durationMs?: number | null;
  /** True for errors requiring assertive announcement. Defaults to true when `variant === 'error'`. */
  readonly assertive?: boolean;
}

export interface ToastItem {
  readonly id: string;
  readonly revision: number;
  readonly message: string;
  readonly variant: ToastVariant;
  readonly action?: ToastAction;
  readonly durationMs: number | null;
  readonly assertive: boolean;
}

function getIsDesktopToastViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(DESKTOP_TOAST_QUERY).matches;
}

function subscribeDesktopToastViewport(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_TOAST_QUERY);
  mql.addEventListener('change', listener);
  return () => {
    mql.removeEventListener('change', listener);
  };
}

function getMaxVisibleToasts(): number {
  return getIsDesktopToastViewport() ? 3 : 1;
}

// --- Device-local Undo toast persistence preference (WCAG 2.2.1) ---

function getToastPersistSnapshot(): boolean {
  return readBooleanStorage('castiron.toast.persist', false);
}

function subscribeToastPersist(listener: () => void): () => void {
  return subscribeDeviceKey('castiron.toast.persist', listener);
}

export function setToastPersistence(persist: boolean): void {
  writeBooleanStorage('castiron.toast.persist', persist);
}

/**
 * Device-local setting (`localStorage['castiron.toast.persist']`) that keeps Undo toasts
 * on screen until explicitly dismissed (WCAG 2.2.1). Shared with B8's Settings → General.
 */
export function useToastPersistence(): readonly [boolean, (persist: boolean) => void] {
  const persist = useSyncExternalStore(subscribeToastPersist, getToastPersistSnapshot, () => false);
  const update = useCallback((next: boolean) => {
    setToastPersistence(next);
  }, []);
  return [persist, update] as const;
}

// --- Shared Toast Queue & Live Announcements Store ---

interface LiveAnnouncements {
  readonly polite: string;
  readonly assertive: string;
  readonly seq: number;
}

let toastCounter = 0;
let toastRevision = 0;
let toasts: ToastItem[] = [];
let announcements: LiveAnnouncements = { polite: '', assertive: '', seq: 0 };
const toastListeners = new Set<() => void>();
const announcementListeners = new Set<() => void>();

function emitToasts(): void {
  for (const listener of toastListeners) listener();
}

function emitAnnouncements(): void {
  for (const listener of announcementListeners) listener();
}

function subscribeToasts(listener: () => void): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

function getToastsSnapshot(): readonly ToastItem[] {
  return toasts;
}

function subscribeAnnouncements(listener: () => void): () => void {
  announcementListeners.add(listener);
  return () => {
    announcementListeners.delete(listener);
  };
}

function getAnnouncementsSnapshot(): LiveAnnouncements {
  return announcements;
}

/** Announces a message in the shared polite live region (`aria-live="polite"`). */
export function announcePolite(message: string): void {
  announcements = { ...announcements, polite: message, seq: announcements.seq + 1 };
  emitAnnouncements();
}

/** Announces an urgent error in the shared assertive live region (`aria-live="assertive"`). */
export function announceAssertive(message: string): void {
  announcements = { ...announcements, assertive: message, seq: announcements.seq + 1 };
  emitAnnouncements();
}

/** Enqueues a toast and announces it to screen readers. Re-pushing the same `id` restarts its timer. */
export function pushToast(input: ToastInput): string {
  const variant: ToastVariant = input.variant ?? (input.action ? 'undo' : 'neutral');
  const id = input.id ?? `toast-${String(++toastCounter)}`;
  const revision = ++toastRevision;
  const assertive = input.assertive ?? variant === 'error';

  let durationMs: number | null;
  if (variant === 'update') {
    durationMs = null;
  } else if (variant === 'undo') {
    if (input.durationMs === null) {
      durationMs = null;
    } else {
      const requested = input.durationMs ?? DEFAULT_UNDO_DURATION_MS;
      durationMs = Math.max(MIN_UNDO_DURATION_MS, requested);
    }
  } else {
    durationMs = input.durationMs === undefined ? DEFAULT_TOAST_DURATION_MS : input.durationMs;
  }

  const item: ToastItem = {
    id,
    revision,
    message: input.message,
    variant,
    durationMs,
    assertive,
    ...(input.action ? { action: input.action } : {}),
  };

  // Replace existing toast with the same id if present; newest goes to the end.
  toasts = [...toasts.filter((existing) => existing.id !== id), item];
  emitToasts();

  if (assertive) {
    announceAssertive(item.message);
  } else {
    announcePolite(item.message);
  }

  return id;
}

export function dismissToast(id: string): void {
  const next = toasts.filter((item) => item.id !== id);
  if (next.length === toasts.length) return;
  toasts = next;
  emitToasts();
}

export function dismissLatestToast(): boolean {
  const latest = toasts[toasts.length - 1];
  if (!latest) return false;
  dismissToast(latest.id);
  return true;
}

/**
 * Triggers the most recent **currently visible** Undo toast action (used by `Mod+Z` outside
 * text-entry controls). Never triggers a queued/hidden Undo toast (WCAG 2.2.1).
 */
export function triggerActiveUndo(): boolean {
  const visibleSlice = toasts.slice(-getMaxVisibleToasts());
  for (let i = visibleSlice.length - 1; i >= 0; i -= 1) {
    const item = visibleSlice[i];
    if (item && item.variant === 'undo' && item.action) {
      const run = item.action.onAction;
      dismissToast(item.id);
      void run();
      return true;
    }
  }
  return false;
}

export function resetToastsForTests(): void {
  toasts = [];
  announcements = { polite: '', assertive: '', seq: 0 };
  emitToasts();
  emitAnnouncements();
}

export function useToast() {
  return {
    push: pushToast,
    dismiss: dismissToast,
    announcePolite,
    announceAssertive,
  };
}

// --- Toast Rendering Component ---

interface ToastCardProps {
  readonly item: ToastItem;
  readonly persistUndo: boolean;
}

function ToastIcon({ variant }: { readonly variant: ToastVariant }) {
  switch (variant) {
    case 'success':
      return <CheckCircle2 className="h-5 w-5 shrink-0 text-success-text" aria-hidden="true" />;
    case 'error':
      return <AlertTriangle className="h-5 w-5 shrink-0 text-danger-text" aria-hidden="true" />;
    case 'neutral':
    case 'undo':
    case 'update':
      return <Info className="h-5 w-5 shrink-0 text-info-text" aria-hidden="true" />;
  }
}

function ToastCard({ item, persistUndo }: ToastCardProps) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef<number | null>(item.durationMs);
  const startedAtRef = useRef<number | null>(null);
  const lastRevisionRef = useRef<number>(item.revision);

  const shouldPersist = item.durationMs === null || (item.variant === 'undo' && persistUndo);

  useEffect(() => {
    if (lastRevisionRef.current !== item.revision) {
      lastRevisionRef.current = item.revision;
      remainingRef.current = item.durationMs;
      startedAtRef.current = null;
    }

    if (shouldPersist || paused) {
      if (startedAtRef.current !== null && remainingRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        startedAtRef.current = null;
      }
      return;
    }

    const remaining = remainingRef.current;
    if (remaining === null) return;
    if (remaining <= 0) {
      dismissToast(item.id);
      return;
    }

    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      dismissToast(item.id);
    }, remaining);

    return () => {
      window.clearTimeout(timer);
    };
  }, [item.id, item.revision, item.durationMs, paused, shouldPersist]);

  return (
    <div
      data-ui="toast"
      data-toast-variant={item.variant}
      onMouseEnter={() => {
        setPaused(true);
      }}
      onMouseLeave={() => {
        setPaused(false);
      }}
      onFocus={() => {
        setPaused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setPaused(false);
        }
      }}
      className="pointer-events-auto flex w-full max-w-[420px] items-center gap-3 rounded-[var(--radius-lg)] border border-line-strong bg-surface-overlay py-2 pr-2 pl-4 text-fg shadow-[var(--shadow-md)]"
    >
      <ToastIcon variant={item.variant} />
      <p className="m-0 min-w-0 flex-1 text-[length:var(--text-sm)] font-medium leading-snug text-fg">
        {item.message}
      </p>
      {item.action ? (
        <Button
          variant="soft"
          size="sm"
          onPress={() => {
            const run = item.action?.onAction;
            dismissToast(item.id);
            if (run) void run();
          }}
        >
          {item.action.label}
        </Button>
      ) : null}
      <IconButton
        aria-label="Dismiss notification"
        onPress={() => {
          dismissToast(item.id);
        }}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/**
 * Global toast region + polite/assertive live regions.
 * Positioned in fixed overlay (`--z-toast`) above the mobile tab bar so it never shifts page layout.
 * Mounts only the currently visible slice (max 1 on `< 1024px`, max 3 on `>= 1024px`) so queued/hidden
 * toasts do not run their timers until shown (WCAG 2.2.1).
 */
export function ToastRegion() {
  const items = useSyncExternalStore(subscribeToasts, getToastsSnapshot, () => []);
  const live = useSyncExternalStore(
    subscribeAnnouncements,
    getAnnouncementsSnapshot,
    () => announcements,
  );
  const isDesktop = useSyncExternalStore(
    subscribeDesktopToastViewport,
    getIsDesktopToastViewport,
    () => false,
  );
  const [persistUndo] = useToastPersistence();

  const maxVisible = isDesktop ? 3 : 1;
  const visible = items.slice(-maxVisible);

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {live.polite}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {live.assertive}
      </div>
      {visible.length > 0 ? (
        <div
          role="region"
          aria-label="Notifications"
          className="pointer-events-none fixed right-4 bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+16px)] left-4 z-[var(--z-toast)] flex flex-col items-center gap-2 lg:right-6 lg:bottom-6 lg:left-auto lg:items-end"
        >
          {visible.map((item) => (
            <div key={item.id} className="flex w-full justify-center lg:justify-end">
              <ToastCard item={item} persistUndo={persistUndo} />
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
