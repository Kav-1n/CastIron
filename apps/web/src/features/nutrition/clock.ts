/**
 * Clock-text helpers for the entry "Time" field and the section "Starts at" field. Both fields use
 * the standard keyboard (iPhone's numeric pad has no ":" or "."), so `parseClock` accepts 24-hour
 * separated times ("8:05", "19.30"), 3–4 bare digits ("730", "1330"), and 12-hour AM/PM forms
 * ("7pm", "7 pm", "1:30 p.m.", "730pm", "1130 am"). Valid entries normalize to 24-hour HH:MM when
 * the field loses focus.
 */
import { formatClock, parseClock as parseSharedClock, type Clock } from '@/lib/clock';

export { formatClock, type Clock };

/**
 * Hours and minutes from 24-hour ("8:05", "08:05", "8.05", "730", "1330") or 12-hour AM/PM
 * ("7pm", "7 pm", "1:30 PM", "1:30 p.m.", "730pm", "1130 am") text; null for anything else.
 */
export function parseClock(text: string): Clock | null {
  return parseSharedClock(text);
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
