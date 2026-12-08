import { useSyncExternalStore } from 'react';

export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function getIsDesktopSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function subscribeIsDesktop(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mql.addEventListener('change', listener);
  return () => {
    mql.removeEventListener('change', listener);
  };
}

/**
 * Reactive `(min-width: 1024px)` media-query hook matching Tailwind's `lg:` breakpoint.
 * Lives in `lib/` so both `app/` (`Shell`, `SettingsHost`) and `features/` (`TodayPage`) can share it
 * without violating feature-to-app layer boundaries (ADR-0002).
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeIsDesktop, getIsDesktopSnapshot, () => false);
}
