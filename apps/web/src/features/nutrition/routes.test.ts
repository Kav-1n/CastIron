import { renderHook } from '@testing-library/react';
import { createRootRoute, type AnyRoute } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { todayDay } from '@/lib/dates';
import { dayFromPath, diaryPath, emitDiaryCommand, useDiaryCommand } from './commandChannel';
import { nutritionCommands } from './commands';
import {
  parseAddFoodSearch,
  parseDiarySearch,
  parseScanFoodSearch,
  nutritionRoutes,
  SEARCH_PARAM_MAX,
} from './routes';

/** Runs one contributed command and waits for its lazily loaded body. */
async function runCommand(id: string, navigate: (to: string) => void): Promise<void> {
  const found = nutritionCommands.find((entry) => entry.id === id);
  if (!found) throw new Error(`no command ${id}`);
  await found.run({ navigate });
}

describe('nutrition/routes search params', () => {
  // Every owned key is present (undefined when invalid), so it overrides the raw URL value TanStack merges in.
  it('returns the mode key, undefined for anything but a known mode', () => {
    expect(parseDiarySearch({ mode: 'timeline' })).toStrictEqual({ mode: 'timeline' });
    for (const mode of ['grid', undefined, true, 3, ['timeline']]) {
      const parsed = parseDiarySearch({ mode });
      expect(Object.keys(parsed)).toEqual(['mode']);
      expect(parsed.mode).toBeUndefined();
    }
  });

  it('keeps valid Add Food params', () => {
    expect(
      parseAddFoodSearch({ section: 'abc', q: 'rice', tab: 'mine', returnTo: '/food/2026-12-05' }),
    ).toStrictEqual({
      section: 'abc',
      q: 'rice',
      tab: 'mine',
      returnTo: '/food/2026-12-05',
    });
  });

  it('returns every Add Food key, undefined for unknown tabs, unsafe return paths and bad text', () => {
    const empty = { section: undefined, q: undefined, tab: undefined, returnTo: undefined };
    expect(parseAddFoodSearch({})).toStrictEqual(empty);
    expect(
      parseAddFoodSearch({
        section: 'x'.repeat(SEARCH_PARAM_MAX + 1),
        q: '',
        tab: 'scan',
        returnTo: 'https://evil.example',
      }),
    ).toStrictEqual(empty);
    expect(parseAddFoodSearch({ returnTo: '//evil.example', tab: 'x' })).toStrictEqual(empty);
    expect(parseAddFoodSearch({ q: { a: 1 }, section: ['a', 'b'], tab: ['quick'] })).toStrictEqual(
      empty,
    );
    expect(parseAddFoodSearch({ q: Number.NaN, section: Infinity })).toStrictEqual(empty);
  });

  it('keeps a valid scanner section and returnTo (512 characters is the limit)', () => {
    const longest = `/food/${'a'.repeat(506)}`;
    expect(longest).toHaveLength(512);
    expect(
      parseScanFoodSearch({ section: 'abc', returnTo: '/food/2026-12-05/add?q=oats' }),
    ).toStrictEqual({
      section: 'abc',
      returnTo: '/food/2026-12-05/add?q=oats',
    });
    expect(parseScanFoodSearch({ returnTo: longest }).returnTo).toBe(longest);
  });

  it('drops an unsafe scanner returnTo and bad section text', () => {
    const bad = [
      '//evil.example',
      'https://evil.example',
      '/food/\\evil',
      '/food/a b',
      '/food/a\nb',
      `/food/${'a'.repeat(507)}`,
      '/settings',
      '',
    ];
    for (const returnTo of bad) {
      expect(parseScanFoodSearch({ returnTo }).returnTo).toBeUndefined();
    }
    expect(
      parseScanFoodSearch({ section: 'x'.repeat(SEARCH_PARAM_MAX + 1) }).section,
    ).toBeUndefined();
    // Only the scanner's two keys come back.
    expect(Object.keys(parseScanFoodSearch({ tab: 'quick', q: 'a' })).sort()).toEqual([
      'returnTo',
      'section',
    ]);
  });

  it('caps a long query and reads the typed values the URL parser produces', () => {
    expect(parseAddFoodSearch({ q: 'x'.repeat(300) }).q).toBe('x'.repeat(SEARCH_PARAM_MAX));
    expect(parseAddFoodSearch({ q: 42, section: true })).toMatchObject({
      q: '42',
      section: 'true',
    });
    expect(parseAddFoodSearch({ q: false }).q).toBe('false');
  });
});

describe('nutrition/routes layout seam', () => {
  it('declares Add Food as a pane beside the diary', () => {
    const pathOf = (route: AnyRoute): string | undefined =>
      (route.options as { path?: string }).path;
    const routes = nutritionRoutes(createRootRoute());
    const day = routes.find((route) => pathOf(route) === '/food/$day');
    const children = (day?.children ?? []) as readonly AnyRoute[];
    const add = children.find((route) => pathOf(route) === 'add');
    expect(add?.options.staticData).toEqual({ foodLayout: 'pane' });
  });
});

describe('nutrition/commands', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('reads the day from the path and keeps the mode override', () => {
    expect(dayFromPath('/food/2026-12-06/add')).toBe('2026-12-06');
    expect(dayFromPath('/food/2026-13-40')).toBeNull();
    expect(dayFromPath('/today')).toBeNull();
    expect(diaryPath('2026-12-06', '?mode=timeline')).toBe('/food/2026-12-06?mode=timeline');
    expect(diaryPath('2026-12-06', '?mode=bogus')).toBe('/food/2026-12-06');
  });

  it('navigates between days from the URL', async () => {
    window.history.replaceState(null, '', '/food/2026-12-06?mode=sections');
    const navigate = vi.fn();
    await runCommand('nutrition.previousDay', navigate);
    await runCommand('nutrition.nextDay', navigate);
    await runCommand('nutrition.today', navigate);
    expect(navigate.mock.calls).toEqual([
      ['/food/2026-12-05?mode=sections'],
      ['/food/2026-12-07?mode=sections'],
      [`/food/${todayDay()}?mode=sections`],
    ]);
  });

  it('sends screen commands to the innermost subscriber and falls back for search', async () => {
    const navigate = vi.fn();
    window.history.replaceState(null, '', '/food/2026-12-06');
    expect(emitDiaryCommand('toggleMode')).toBe(false);
    await runCommand('nutrition.focusSearch', navigate);
    expect(navigate).toHaveBeenCalledWith('/food/2026-12-06/add?tab=search');

    const outer = vi.fn((cmd: string) => cmd.length > 0);
    const inner = vi.fn((cmd: string) => cmd === 'focusSearch');
    const a = renderHook(() => {
      useDiaryCommand(outer);
    });
    const b = renderHook(() => {
      useDiaryCommand(inner);
    });
    navigate.mockClear();
    await runCommand('nutrition.focusSearch', navigate);
    expect(inner).toHaveBeenCalledWith('focusSearch');
    expect(outer).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    await runCommand('nutrition.toggleMode', navigate);
    await runCommand('nutrition.copyYesterday', navigate);
    await runCommand('nutrition.micros', navigate);
    expect(outer.mock.calls.map(([cmd]) => cmd)).toEqual([
      'toggleMode',
      'copyYesterday',
      'openMicros',
    ]);
    b.unmount();
    a.unmount();
    expect(emitDiaryCommand('toggleMode')).toBe(false);
  });
});
