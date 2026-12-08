import { readStorage, subscribeDeviceKey, writeStorage } from './storage';

export const THEME_STORAGE_KEY = 'castiron.theme' as const;

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = 'light' | 'dark';

/** Canvas background colours synced to `<meta name="theme-color">` and `/theme-init.js`. */
export const THEME_COLORS: Readonly<Record<ResolvedTheme, string>> = {
  light: '#f3f5f8',
  dark: '#0e1116',
};

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

type ThemeListener = (state: { preference: ThemePreference; resolved: ResolvedTheme }) => void;

const listeners = new Set<ThemeListener>();
let activeInitCount = 0;
let storageUnsub: (() => void) | null = null;

/** Normalises raw storage text into a valid `ThemePreference`, defaulting to `'system'`. */
export function parseThemePreference(raw: string | null): ThemePreference {
  if (raw === 'light' || raw === 'dark') return raw;
  return 'system';
}

/** Reads the stored theme preference (`'system'` when absent, invalid, or storage is blocked). */
export function getThemePreference(): ThemePreference {
  return parseThemePreference(readStorage(THEME_STORAGE_KEY));
}

/** Reads the current OS colour scheme via `matchMedia`. Defaults to `'light'` outside browsers. */
export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? 'dark' : 'light';
}

/** Resolves a preference (`'system' | 'light' | 'dark'`) to the active `'light' | 'dark'` theme. */
export function resolveTheme(preference: ThemePreference = getThemePreference()): ResolvedTheme {
  return preference === 'system' ? getSystemTheme() : preference;
}

/**
 * Applies `preference` to `<html>` (`data-theme`), `<meta name="color-scheme">`, and
 * `<meta name="theme-color">` tags. Matches `/theme-init.js` verbatim so boot and runtime agree.
 */
export function applyTheme(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference);
  if (typeof document === 'undefined') return resolved;

  const root = document.documentElement;
  if (preference === 'light' || preference === 'dark') {
    root.dataset.theme = preference;
  } else {
    delete root.dataset.theme;
  }

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', preference === 'system' ? 'light dark' : preference);
  }

  const themeMetas = document.querySelectorAll('meta[name="theme-color"]');
  for (const meta of themeMetas) {
    if (preference === 'light' || preference === 'dark') {
      meta.setAttribute('content', THEME_COLORS[preference]);
    } else {
      const media = meta.getAttribute('media') ?? '';
      if (media.includes('dark')) {
        meta.setAttribute('content', THEME_COLORS.dark);
      } else if (media.includes('light')) {
        meta.setAttribute('content', THEME_COLORS.light);
      } else {
        meta.setAttribute('content', THEME_COLORS[resolved]);
      }
    }
  }

  return resolved;
}

function notifyListeners(preference: ThemePreference, resolved: ResolvedTheme): void {
  for (const listener of listeners) {
    listener({ preference, resolved });
  }
}

function ensureStorageSubscription(): void {
  if (storageUnsub !== null) return;
  storageUnsub = subscribeDeviceKey(THEME_STORAGE_KEY, () => {
    const preference = getThemePreference();
    const resolved = applyTheme(preference);
    notifyListeners(preference, resolved);
  });
}

function releaseStorageSubscriptionIfIdle(): void {
  if (activeInitCount === 0 && listeners.size === 0 && storageUnsub !== null) {
    storageUnsub();
    storageUnsub = null;
  }
}

/** Persists a theme preference to `castiron.theme` and applies it immediately. */
export function setThemePreference(preference: ThemePreference): ResolvedTheme {
  const resolved = applyTheme(preference);
  const wrote = writeStorage(THEME_STORAGE_KEY, preference);
  // If `writeStorage` succeeded while a storage subscription is active, its synchronous
  // `notifyKey` callback already ran `notifyListeners` once; only notify directly otherwise.
  if (!wrote || storageUnsub === null) {
    notifyListeners(preference, resolved);
  }
  return resolved;
}

/**
 * Subscribes to theme preference changes (same-tab writes, cross-tab `storage` events,
 * and OS `prefers-color-scheme` changes while `initTheme` is active). Returns an unsubscribe function.
 */
export function subscribeTheme(listener: ThemeListener): () => void {
  ensureStorageSubscription();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    releaseStorageSubscriptionIfIdle();
  };
}

/**
 * Syncs the DOM with `castiron.theme` and listens for storage writes (same-tab or cross-tab)
 * and `prefers-color-scheme` changes while on `'system'`. Returns a cleanup function.
 */
export function initTheme(): () => void {
  activeInitCount += 1;
  applyTheme(getThemePreference());
  ensureStorageSubscription();

  let mediaQuery: MediaQueryList | null = null;
  const onMediaChange = (): void => {
    const preference = getThemePreference();
    if (preference !== 'system') return;
    const resolved = applyTheme('system');
    notifyListeners('system', resolved);
  };

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mediaQuery = window.matchMedia(DARK_MEDIA_QUERY);
    mediaQuery.addEventListener('change', onMediaChange);
  }

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    activeInitCount = Math.max(0, activeInitCount - 1);
    mediaQuery?.removeEventListener('change', onMediaChange);
    releaseStorageSubscriptionIfIdle();
  };
}
