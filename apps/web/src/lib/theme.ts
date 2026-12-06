import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { readStorage, removeStorage, subscribeDeviceKey, writeStorage } from './storage';

/**
 * Device-local theme preference (`system | light | dark`, never synced; ARCH §3.5).
 * Mirrors `public/theme-init.js` by maintaining `document.documentElement.dataset.theme`.
 */

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = 'light' | 'dark';

function parseThemePreference(raw: string | null): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'system';
}

export function getThemePreference(): ThemePreference {
  return parseThemePreference(readStorage('castiron.theme'));
}

export function applyThemeToDocument(preference: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (preference === 'light' || preference === 'dark') {
    root.dataset.theme = preference;
  } else {
    delete root.dataset.theme;
  }
}

export function setThemePreference(preference: ThemePreference): void {
  if (preference === 'system') {
    removeStorage('castiron.theme');
  } else {
    writeStorage('castiron.theme', preference);
  }
  applyThemeToDocument(preference);
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function subscribeSystemTheme(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', listener);
  return () => {
    mql.removeEventListener('change', listener);
  };
}

function subscribeThemePreference(listener: () => void): () => void {
  return subscribeDeviceKey('castiron.theme', listener);
}

export interface UseThemeResult {
  readonly theme: ThemePreference;
  readonly resolvedTheme: ResolvedTheme;
  readonly setTheme: (next: ThemePreference) => void;
}

export function useTheme(): UseThemeResult {
  const theme = useSyncExternalStore(
    subscribeThemePreference,
    getThemePreference,
    (): ThemePreference => 'system',
  );
  const systemDark = useSyncExternalStore(subscribeSystemTheme, getSystemPrefersDark, () => false);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemePreference(next);
  }, []);

  const resolvedTheme: ResolvedTheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  return { theme, resolvedTheme, setTheme };
}
