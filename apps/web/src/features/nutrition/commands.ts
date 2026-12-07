/**
 * `/food` keyboard commands (B5a spec §13, U1 command scopes).
 *
 * `[`, `]` and `t` navigate (previous day, next day, today) by reading the viewed day from the URL, so they work on
 * the diary and on Add Food alike. `m`, `c`, `u` and `n` act on the screen that is open, so they go through a small
 * in-memory channel the diary and Add Food subscribe to. `n` falls back to opening Add Food when no screen claims it.
 */
import { useEffect, useRef } from 'react';
import type { CommandContribution } from '@/app/contributions';
import { addDays, isDay, todayDay, type Day } from '@/lib/dates';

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

export const nutritionCommands: readonly CommandContribution[] = [
  {
    id: 'nutrition.previousDay',
    keys: '[',
    label: 'Previous day',
    scope: '/food',
    run: ({ navigate }) => navigate(diaryPath(addDays(currentDay(), -1), window.location.search)),
  },
  {
    id: 'nutrition.nextDay',
    keys: ']',
    label: 'Next day',
    scope: '/food',
    run: ({ navigate }) => navigate(diaryPath(addDays(currentDay(), 1), window.location.search)),
  },
  {
    id: 'nutrition.today',
    keys: 't',
    label: 'Go to today',
    scope: '/food',
    run: ({ navigate }) => navigate(diaryPath(todayDay(), window.location.search)),
  },
  {
    id: 'nutrition.toggleMode',
    keys: 'm',
    label: 'Switch between sections and timeline',
    scope: '/food',
    run: () => {
      emitDiaryCommand('toggleMode');
    },
  },
  {
    id: 'nutrition.copyYesterday',
    keys: 'c',
    label: 'Copy the previous day into this day',
    scope: '/food',
    run: () => {
      emitDiaryCommand('copyYesterday');
    },
  },
  {
    id: 'nutrition.micros',
    keys: 'u',
    label: 'Show micronutrients',
    scope: '/food',
    run: () => {
      emitDiaryCommand('openMicros');
    },
  },
  {
    id: 'nutrition.focusSearch',
    keys: 'n',
    label: 'Search foods to add',
    scope: '/food',
    run: ({ navigate }) => {
      if (emitDiaryCommand('focusSearch')) return;
      return navigate(`/food/${currentDay()}/add?tab=search`);
    },
  },
];
