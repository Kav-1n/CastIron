import type { Day } from '@castiron/core/schema';

export type { Day };

export type WeekStart = 0 | 1;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1900;
const MAX_YEAR = 2999;
const MS_PER_DAY = 86_400_000;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dayParts(value: string): [number, number, number] | null {
  const match = DAY_RE.exec(value);
  if (match === null) return null;
  const [, y = '', m = '', d = ''] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return null;
  if (day > daysInMonth(year, month)) return null;
  return [year, month, day];
}

/** True for a real calendar date `YYYY-MM-DD` in the years 1900–2999. */
export function isDay(value: string): boolean {
  return dayParts(value) !== null;
}

function dayNumber(day: Day): number {
  const parts = dayParts(day);
  if (parts === null) throw new RangeError(`Not a valid day: ${day}`);
  const [year, month, date] = parts;
  return Date.UTC(year, month - 1, date) / MS_PER_DAY;
}

function fromDayNumber(n: number): Day {
  const date = new Date(n * MS_PER_DAY);
  const year = date.getUTCFullYear();
  if (!(year >= MIN_YEAR && year <= MAX_YEAR)) {
    throw new RangeError(`Day out of range (years ${MIN_YEAR}–${MAX_YEAR})`);
  }
  return date.toISOString().slice(0, 10);
}

/** `day` moved by `n` calendar days (`n` may be negative). Pure calendar math: no time zones involved. */
export function addDays(day: Day, n: number): Day {
  if (!Number.isSafeInteger(n)) throw new RangeError(`n must be a safe integer, got ${n}`);
  return fromDayNumber(dayNumber(day) + n);
}

/** Calendar days from `from` to `to`: positive when `to` is later. */
export function diffDays(from: Day, to: Day): number {
  return dayNumber(to) - dayNumber(from);
}

/** Day of the week, 0 = Sunday … 6 = Saturday (`settings.training.weekStart` convention). */
export function weekdayOf(day: Day): number {
  return new Date(dayNumber(day) * MS_PER_DAY).getUTCDay();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Formats a local `Date` into a local calendar `Day` (`YYYY-MM-DD`). Never uses UTC. */
export function dayFromDate(date: Date): Day {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/** Today's local calendar `Day` (`YYYY-MM-DD`). */
export function todayDay(now: Date = new Date()): Day {
  return dayFromDate(now);
}

/**
 * Converts a `Day` (`YYYY-MM-DD`) to a local `Date` at 12:00:00 noon.
 * Using local noon prevents DST spring-forward/fall-back midnight edge cases from shifting the date.
 */
export function dateFromDay(day: Day): Date {
  const parts = dayParts(day);
  if (parts === null) {
    throw new RangeError(`Invalid calendar day: ${day}`);
  }
  const [year, month, date] = parts;
  return new Date(year, month - 1, date, 12, 0, 0, 0);
}

/** Returns the first calendar `Day` of the week containing `day` for `weekStart` (0 = Sun, 1 = Mon). */
export function startOfWeek(day: Day, weekStart: WeekStart = 1): Day {
  const wd = weekdayOf(day);
  const delta = (wd - weekStart + 7) % 7;
  return addDays(day, -delta);
}

/** Returns the last calendar `Day` of the week containing `day`. */
export function endOfWeek(day: Day, weekStart: WeekStart = 1): Day {
  return addDays(startOfWeek(day, weekStart), 6);
}

/** Returns all 7 `Day`s of the week containing `day`, starting on `weekStart`. */
export function weekDays(day: Day, weekStart: WeekStart = 1): Day[] {
  const start = startOfWeek(day, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Returns `'Today'`, `'Yesterday'`, `'Tomorrow'`, or `null` relative to `today`. */
export function formatRelativeDay(day: Day, today: Day = todayDay()): string | null {
  const delta = diffDays(today, day);
  if (delta === 0) return 'Today';
  if (delta === -1) return 'Yesterday';
  if (delta === 1) return 'Tomorrow';
  return null;
}

export interface FormatDayOptions {
  readonly today?: Day;
  readonly locale?: string;
  readonly style?: 'short' | 'long';
}

/**
 * Formats a `Day` for headings and date strips (D1 `content.md` §2.2), e.g.:
 * - `"Today · Sun, Dec 6"` (short)
 * - `"Today · Sunday, December 6"` (long)
 * - `"Fri, Dec 4"` (non-adjacent days)
 */
export function formatDayHeading(day: Day, options: FormatDayOptions = {}): string {
  const { today = todayDay(), locale, style = 'short' } = options;
  const date = dateFromDay(day);
  const datePart = new Intl.DateTimeFormat(locale, {
    weekday: style === 'long' ? 'long' : 'short',
    month: style === 'long' ? 'long' : 'short',
    day: 'numeric',
  }).format(date);
  const relative = formatRelativeDay(day, today);
  return relative ? `${relative} · ${datePart}` : datePart;
}

/** Formats an epoch-ms timestamp as a locale-aware time of day (12h or 24h per device locale). */
export function formatTimeOfDay(epochMs: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(epochMs));
}

/**
 * Formats the last-synced timestamp per D1 `content.md` §2.2:
 * `"Synced just now"` (< 1 min), `"Synced 4m ago"` (< 60 min),
 * `"Synced at 14:20"` (same day), `"Synced Dec 5"` (older).
 */
export function formatLastSynced(
  epochMs: number | null,
  nowMs: number = Date.now(),
  locale?: string,
): string {
  if (epochMs === null) return 'Synced';
  const diffMs = Math.max(0, nowMs - epochMs);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Synced just now';
  if (diffMin < 60) return `Synced ${diffMin}m ago`;

  const syncDate = new Date(epochMs);
  const nowDate = new Date(nowMs);
  if (dayFromDate(syncDate) === dayFromDate(nowDate)) {
    return `Synced at ${formatTimeOfDay(epochMs, locale)}`;
  }

  const shortDate = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
  }).format(syncDate);
  return `Synced ${shortDate}`;
}
