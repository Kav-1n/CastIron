import { createElement } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type uPlot from 'uplot';
import { DEVICE_KEYS, removeStorage, writeStorage } from '@/lib/storage';
import { ChartContainer } from '@/ui/ChartContainer';
import {
  THEME_COLORS,
  THEME_STORAGE_KEY,
  applyTheme,
  getSystemTheme,
  getThemePreference,
  initTheme,
  parseThemePreference,
  resolveTheme,
  setThemePreference,
  subscribeTheme,
} from './theme';

const recordedChartGridColors: string[] = [];

vi.mock('uplot', () => {
  class MockUPlot {
    readonly destroy = vi.fn();
    readonly setSize = vi.fn();
    constructor(opts: uPlot.Options) {
      const gridStroke = opts.axes?.[0]?.grid?.stroke;
      recordedChartGridColors.push(typeof gridStroke === 'string' ? gridStroke : '');
    }
  }
  return { default: MockUPlot };
});

vi.mock('uplot/dist/uPlot.min.css', () => ({}));

interface NodeFs {
  readonly existsSync: (path: string) => boolean;
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

interface NodeVm {
  readonly runInThisContext: (code: string, options?: { filename?: string }) => unknown;
}

const { existsSync, readFileSync } = (await import('node:' + 'fs')) as unknown as NodeFs;
const { runInThisContext } = (await import('node:' + 'vm')) as unknown as NodeVm;

const THEME_INIT_PATH = existsSync('apps/web/public/theme-init.js')
  ? 'apps/web/public/theme-init.js'
  : 'public/theme-init.js';
const THEME_INIT_SOURCE = readFileSync(THEME_INIT_PATH, 'utf8');

interface MockMediaQuery {
  matches: boolean;
  readonly media: string;
  readonly listeners: Set<(event: MediaQueryListEvent) => void>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  dispatch: (nextMatches: boolean) => void;
}

function createMockMatchMedia(initialDark: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql: MockMediaQuery = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    listeners,
    addEventListener: vi.fn((_event: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_event: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    }),
    dispatch(nextMatches: boolean) {
      mql.matches = nextMatches;
      const evt = { matches: nextMatches, media: mql.media } as MediaQueryListEvent;
      for (const cb of [...listeners]) cb(evt);
    },
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => {
      if (query === '(prefers-color-scheme: dark)') return mql as unknown as MediaQueryList;
      return {
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      } as unknown as MediaQueryList;
    }),
  });
  return mql;
}

function setupThemeHead(): {
  colorScheme: HTMLMetaElement;
  lightMeta: HTMLMetaElement;
  darkMeta: HTMLMetaElement;
} {
  document.head.innerHTML = '';
  const colorScheme = document.createElement('meta');
  colorScheme.name = 'color-scheme';
  colorScheme.content = 'light dark';

  const lightMeta = document.createElement('meta');
  lightMeta.name = 'theme-color';
  lightMeta.content = THEME_COLORS.light;
  lightMeta.setAttribute('media', '(prefers-color-scheme: light)');

  const darkMeta = document.createElement('meta');
  darkMeta.name = 'theme-color';
  darkMeta.content = THEME_COLORS.dark;
  darkMeta.setAttribute('media', '(prefers-color-scheme: dark)');

  document.head.append(colorScheme, lightMeta, darkMeta);
  return { colorScheme, lightMeta, darkMeta };
}

describe('app/theme', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    setupThemeHead();
  });

  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.head.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('registers castiron.theme in DEVICE_KEYS so Sign out and remove data clears it', () => {
    expect(DEVICE_KEYS).toContain(THEME_STORAGE_KEY);
  });

  it('parses valid values and defaults absent or invalid values to system', () => {
    expect(parseThemePreference(null)).toBe('system');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('sepia')).toBe('system');
    expect(parseThemePreference('')).toBe('system');

    expect(getThemePreference()).toBe('system');
    window.localStorage.setItem(THEME_STORAGE_KEY, 'not-a-theme');
    expect(getThemePreference()).toBe('system');
  });

  it('writes preference, updates html[data-theme], color-scheme, and both theme-color metas', () => {
    createMockMatchMedia(false);
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();

    expect(setThemePreference('dark')).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(colorScheme.content).toBe('dark');
    expect(lightMeta.content).toBe(THEME_COLORS.dark);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);

    expect(setThemePreference('light')).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(colorScheme.content).toBe('light');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.light);

    expect(setThemePreference('system')).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(colorScheme.content).toBe('light dark');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);
  });

  it('follows prefers-color-scheme changes while on system and ignores them when overridden', () => {
    const mql = createMockMatchMedia(false);
    const received: { preference: string; resolved: string }[] = [];
    const unsub = subscribeTheme((state) => received.push(state));
    const dispose = initTheme();

    try {
      expect(getSystemTheme()).toBe('light');
      expect(resolveTheme('system')).toBe('light');

      mql.dispatch(true);
      expect(getSystemTheme()).toBe('dark');
      expect(resolveTheme('system')).toBe('dark');
      expect(document.documentElement.dataset.theme).toBeUndefined();
      expect(received).toEqual([{ preference: 'system', resolved: 'dark' }]);

      setThemePreference('light');
      expect(received).toEqual([
        { preference: 'system', resolved: 'dark' },
        { preference: 'light', resolved: 'light' },
      ]);

      // OS switches back to light, then dark: explicit Light stays locked and does not emit media changes.
      mql.dispatch(false);
      mql.dispatch(true);
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(received).toHaveLength(2);
    } finally {
      dispose();
      unsub();
    }

    expect(mql.removeEventListener).toHaveBeenCalledTimes(1);
    expect(mql.listeners.size).toBe(0);
  });

  it('reacts synchronously to direct storage writes, removals, and cross-tab storage events', () => {
    createMockMatchMedia(false);
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();
    const listener = vi.fn();
    const unsub = subscribeTheme(listener);
    const dispose = initTheme();

    try {
      writeStorage(THEME_STORAGE_KEY, 'dark');
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(colorScheme.content).toBe('dark');
      expect(lightMeta.content).toBe(THEME_COLORS.dark);
      expect(darkMeta.content).toBe(THEME_COLORS.dark);
      expect(listener).toHaveBeenLastCalledWith({ preference: 'dark', resolved: 'dark' });

      // Simulate "Sign out and remove data" clearing DEVICE_KEYS.
      removeStorage(THEME_STORAGE_KEY);
      expect(document.documentElement.dataset.theme).toBeUndefined();
      expect(colorScheme.content).toBe('light dark');
      expect(lightMeta.content).toBe(THEME_COLORS.light);
      expect(darkMeta.content).toBe(THEME_COLORS.dark);

      // Simulate another tab writing 'light'.
      window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(darkMeta.content).toBe(THEME_COLORS.light);
    } finally {
      dispose();
      unsub();
    }
  });

  it('applies explicit selection gracefully even when localStorage throws', () => {
    createMockMatchMedia(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    const listener = vi.fn();
    const unsub = subscribeTheme(listener);
    try {
      expect(getThemePreference()).toBe('system');
      expect(setThemePreference('dark')).toBe('dark');
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(listener).toHaveBeenCalledWith({ preference: 'dark', resolved: 'dark' });
      expect(applyTheme('system')).toBe('light');
      expect(document.documentElement.dataset.theme).toBeUndefined();
    } finally {
      unsub();
    }
  });
  it('redraws ChartContainer with updated --chart-grid via setThemePreference and writeStorage in the same tab', async () => {
    createMockMatchMedia(false);
    recordedChartGridColors.length = 0;
    document.documentElement.style.setProperty('--chart-grid', '#dde2e9');

    const dispose = initTheme();
    const { unmount } = render(
      createElement(ChartContainer, {
        title: 'Weight trend',
        summary: 'Steady at 83 kg.',
        labels: ['Mon', 'Tue', 'Wed'],
        series: [{ id: 'w', label: 'Weight', unit: 'kg', values: [83.2, 83.1, 83.0] }],
      }),
    );

    try {
      await waitFor(() => {
        expect(recordedChartGridColors).toEqual(['#dde2e9']);
      });

      // Same-tab switch via setThemePreference('dark') (theme module write path).
      act(() => {
        document.documentElement.style.setProperty('--chart-grid', '#262e3a');
        setThemePreference('dark');
      });
      await waitFor(() => {
        expect(recordedChartGridColors).toEqual(['#dde2e9', '#262e3a']);
      });

      // Same-tab switch via writeStorage('castiron.theme', 'light') (the path Settings uses).
      act(() => {
        document.documentElement.style.setProperty('--chart-grid', '#dde2e9');
        writeStorage(THEME_STORAGE_KEY, 'light');
      });
      await waitFor(() => {
        expect(recordedChartGridColors).toEqual(['#dde2e9', '#262e3a', '#dde2e9']);
      });
    } finally {
      unmount();
      dispose();
      document.documentElement.style.removeProperty('--chart-grid');
    }
  });
});

describe('public/theme-init.js boot script', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    setupThemeHead();
  });

  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.head.innerHTML = '';
    vi.restoreAllMocks();
  });

  function runBootScript(): void {
    runInThisContext(THEME_INIT_SOURCE, { filename: 'public/theme-init.js' });
  }

  it('applies stored light before first paint', () => {
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');

    runBootScript();

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(colorScheme.content).toBe('light');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.light);
  });

  it('applies stored dark before first paint', () => {
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    runBootScript();

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(colorScheme.content).toBe('dark');
    expect(lightMeta.content).toBe(THEME_COLORS.dark);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);
  });

  it('keeps system mode when unset or stored as system', () => {
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();

    runBootScript();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(colorScheme.content).toBe('light dark');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);

    // Even if a stale data-theme was present, stored 'system' clears it and restores both metas.
    document.documentElement.dataset.theme = 'dark';
    lightMeta.content = THEME_COLORS.dark;
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');

    runBootScript();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(colorScheme.content).toBe('light dark');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);
  });

  it('ignores invalid stored values and falls back to system', () => {
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();
    window.localStorage.setItem(THEME_STORAGE_KEY, 'high-contrast-neon');

    runBootScript();

    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(colorScheme.content).toBe('light dark');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);
  });

  it('does not throw when localStorage throws and falls back to system', () => {
    const { colorScheme, lightMeta, darkMeta } = setupThemeHead();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError: storage blocked');
    });

    expect(() => {
      runBootScript();
    }).not.toThrow();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(colorScheme.content).toBe('light dark');
    expect(lightMeta.content).toBe(THEME_COLORS.light);
    expect(darkMeta.content).toBe(THEME_COLORS.dark);
  });
});
