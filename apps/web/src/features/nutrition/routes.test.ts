import { renderHook } from '@testing-library/react';
import { createRootRoute, type AnyRoute } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { todayDay } from '@/lib/dates';
import { dayFromPath, diaryPath, emitDiaryCommand, useDiaryCommand } from './commandChannel';
import { nutritionCommands } from './commands';
import { parseAddFoodSearch, parseDiarySearch, nutritionRoutes, SEARCH_PARAM_MAX } from './routes';

/** Runs one contributed command and waits for its lazily loaded body. */
async function runCommand(id: string, navigate: (to: string) => void): Promise<void> {
  const found = nutritionCommands.find((entry) => entry.id === id);
  if (!found) throw new Error(`no command ${id}`);
  await found.run({ navigate });
}

describe('nutrition/routes search params', () => {
  it('keeps only known diary modes', () => {
    expect(parseDiarySearch({ mode: 'timeline' })).toEqual({ mode: 'timeline' });
    expect(parseDiarySearch({ mode: 'grid' })).toEqual({});
  });

  it('drops unknown tabs, long text and unsafe return paths', () => {
    expect(
      parseAddFoodSearch({ section: 'abc', q: 'rice', tab: 'mine', returnTo: '/food/2026-12-05' }),
    ).toEqual({
      section: 'abc',
      q: 'rice',
      tab: 'mine',
      returnTo: '/food/2026-12-05',
    });
    expect(
      parseAddFoodSearch({
        q: 'x'.repeat(SEARCH_PARAM_MAX + 1),
        tab: 'scan',
        returnTo: 'https://evil.example',
        section: '',
      }),
    ).toEqual({});
    expect(parseAddFoodSearch({ q: 42 })).toEqual({ q: '42' });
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
