/** Short date labels for Progress charts and tables (content.md §2). */
import { dateFromDay, type Day } from '@/lib/dates';

/**
 * "Dec 6" within the current year and "Dec 6, 2025" for a past (or future) year. Never a two-digit year: "Dec 6, 26"
 * reads as a day.
 */
export function shortDayLabel(day: Day, today: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  }).format(dateFromDay(day));
}
