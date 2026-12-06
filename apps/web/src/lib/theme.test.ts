import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getThemePreference, setThemePreference, useTheme } from './theme';

function mockMatchMedia(matchesDark: boolean) {
  const listeners = new Set<() => void>();
  let current = matchesDark;
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({
      get matches() {
        return current;
      },
      addEventListener: (_event: string, fn: () => void) => {
        listeners.add(fn);
      },
      removeEventListener: (_event: string, fn: () => void) => {
        listeners.delete(fn);
      },
    })),
  );
  return {
    setDark(next: boolean) {
      current = next;
      for (const fn of listeners) fn();
    },
  };
}

describe('lib/theme', () => {
  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.unstubAllGlobals();
  });

  it('defaults to system and updates data-theme on html', () => {
    const mm = mockMatchMedia(false);
    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('system');
    expect(result.current.resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBeUndefined();

    act(() => {
      result.current.setTheme('dark');
    });
    expect(result.current.theme).toBe('dark');
    expect(result.current.resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('castiron.theme')).toBe('dark');

    act(() => {
      result.current.setTheme('system');
    });
    expect(result.current.theme).toBe('system');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem('castiron.theme')).toBeNull();

    act(() => {
      mm.setDark(true);
    });
    expect(result.current.resolvedTheme).toBe('dark');
  });

  it('ignores invalid stored theme values', () => {
    window.localStorage.setItem('castiron.theme', 'sepia');
    expect(getThemePreference()).toBe('system');
    setThemePreference('light');
    expect(getThemePreference()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
