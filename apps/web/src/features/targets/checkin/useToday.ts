/**
 * The local calendar day for the check-in, refreshed at local midnight (DST-safe: the next midnight is computed with
 * the `Date` constructor, plus 50 ms) and whenever the tab becomes visible or regains focus, so a page left open
 * overnight proposes, stamps and shows the due card for the new day.
 *
 * Same behaviour as `features/nutrition/useCurrentDay.ts` and the Today screen's copy; neither is public, so this is a
 * local copy until one shared hook lives in `lib/` (see the B7c note's follow-ups).
 */
import { useEffect, useState } from 'react';
import { todayDay, type Day } from '@/lib/dates';

export function useToday(): Day {
  const [today, setToday] = useState<Day>(() => todayDay());

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const syncDay = () => {
      const next = todayDay();
      setToday((previous) => (previous === next ? previous : next));
    };

    const scheduleNextMidnight = () => {
      if (timerId !== undefined) clearTimeout(timerId);
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        50,
      );
      const delayMs = Math.max(50, nextMidnight.getTime() - now.getTime());
      timerId = setTimeout(() => {
        syncDay();
        scheduleNextMidnight();
      }, delayMs);
    };

    const handleWake = () => {
      if (document.visibilityState === 'hidden') return;
      syncDay();
      scheduleNextMidnight();
    };

    scheduleNextMidnight();
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('focus', handleWake);
    return () => {
      if (timerId !== undefined) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('focus', handleWake);
    };
  }, []);

  return today;
}
