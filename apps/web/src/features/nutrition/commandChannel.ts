/**
 * What the `/food` keyboard commands do (B5a spec §13, U1 command scopes). `commands.ts` lists them for the shell
 * and loads this module when one runs, so the initial bundle carries only their names and keys.
 *
 * `[`, `]` and `t` navigate (previous day, next day, today) by reading the viewed day from the URL, so they work on
 * the diary and on Add Food alike. `m`, `c`, `u` and `n` act on the screen that is open, so they go through a small
 * in-memory channel the diary and Add Food subscribe to. `n` falls back to opening Add Food when no screen claims it.
 */
import { useEffect, useRef } from 'react';
import type { ActionContext } from '@/app/contributions';
import { addDays, isDay, todayDay, type Day } from '@/lib/dates';
import type { NutritionCommandId } from './commands';

export type DiaryCommand = 'toggleMode' | 'copyYesterday' | 'openMicros' | 'focusSearch';

type Handler = (command: DiaryCommand) => boolean;

const handlers = new Set<Handler>();

/** Sends a command to the open screen. True when a screen handled it. */
export function emitDiaryCommand(command: DiaryCommand): boolean {
  // The most recently mounted handler (the innermost screen) goes first.
  for (const handler of [...handlers].reverse()) {
    if (handler(command)) return true;
  }
  return false;
}

/** Subscribes the calling screen to diary commands while mounted. Return true from `handler` to claim one. */
export function useDiaryCommand(handler: Handler): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const listener: Handler = (command) => ref.current(command);
    handlers.add(listener);
    return () => {
      handlers.delete(listener);
    };
  }, []);
}

const DAY_IN_PATH = /^\/food\/(\d{4}-\d{2}-\d{2})(?:\/|$)/;

/** The diary day in a `/food/<day>…` path, or null. */
export function dayFromPath(pathname: string): Day | null {
  const match = DAY_IN_PATH.exec(pathname);
  const day = match?.[1];
  return day !== undefined && isDay(day) ? day : null;
}

function currentDay(): Day {
  return dayFromPath(window.location.pathname) ?? todayDay();
}

/** The diary path for `day`, keeping the `mode` override so `[`/`]` don't reset the view. */
export function diaryPath(day: Day, search = ''): string {
  const mode = new URLSearchParams(search).get('mode');
  return mode === 'sections' || mode === 'timeline' ? `/food/${day}?mode=${mode}` : `/food/${day}`;
}

/** Runs one `/food` command. */
export async function runNutritionCommand(
  id: NutritionCommandId,
  { navigate }: ActionContext,
): Promise<void> {
  const search = window.location.search;
  switch (id) {
    case 'nutrition.previousDay':
      return navigate(diaryPath(addDays(currentDay(), -1), search));
    case 'nutrition.nextDay':
      return navigate(diaryPath(addDays(currentDay(), 1), search));
    case 'nutrition.today':
      return navigate(diaryPath(todayDay(), search));
    case 'nutrition.toggleMode':
      emitDiaryCommand('toggleMode');
      return;
    case 'nutrition.copyYesterday':
      emitDiaryCommand('copyYesterday');
      return;
    case 'nutrition.micros':
      emitDiaryCommand('openMicros');
      return;
    case 'nutrition.focusSearch':
      if (emitDiaryCommand('focusSearch')) return;
      return navigate(`/food/${currentDay()}/add?tab=search`);
  }
}
