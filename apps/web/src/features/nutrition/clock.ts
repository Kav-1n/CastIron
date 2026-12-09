/**
 * The 24-hour clock text the entry "Time" field and the section "Starts at" field edit. Both fields use the standard
 * keyboard (iPhone's numeric pad has no ":" or "."), so the parser also takes bare digits: "730" is 07:30 and "1330"
 * is 13:30. A valid entry is shown as HH:MM when the field loses focus.
 */

export interface Clock {
  readonly hours: number;
  readonly minutes: number;
}

const SEPARATED = /^(\d{1,2})[:.](\d{2})$/;
const MERIDIEM = /^(\d{1,2})[:.](\d{2})\s*([ap]m)$/i;
const BARE = /^(\d{1,2})(\d{2})$/;

/** Hours and minutes from "8:05", "08:05", "8.05", "805", "1330", or 12-hour "1:30 PM"; null for anything else. */
export function parseClock(text: string): Clock | null {
  const trimmed = text.trim();
  const twelve = MERIDIEM.exec(trimmed);
  if (twelve) {
    const rawHours = Number(twelve[1]);
    const minutes = Number(twelve[2]);
    const suffix = (twelve[3] ?? '').toLowerCase();
    if (rawHours < 1 || rawHours > 12 || minutes > 59) return null;
    const hours =
      suffix === 'am' ? (rawHours === 12 ? 0 : rawHours) : rawHours === 12 ? 12 : rawHours + 12;
    return { hours, minutes };
  }
  const match = SEPARATED.exec(trimmed) ?? (trimmed.length >= 3 ? BARE.exec(trimmed) : null);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

/** "08:05". */
export function formatClock(clock: Clock): string {
  return `${String(clock.hours).padStart(2, '0')}:${String(clock.minutes).padStart(2, '0')}`;
}

/** The HH:MM form of a valid clock text, or the text unchanged when it is not valid (the field keeps showing it). */
export function normalizeClockText(text: string): string {
  const clock = parseClock(text);
  return clock ? formatClock(clock) : text;
}

/** "08:05": the clock text of an epoch ms, local time. */
export function clockText(epochMs: number): string {
  const date = new Date(epochMs);
  return formatClock({ hours: date.getHours(), minutes: date.getMinutes() });
}
