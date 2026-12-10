/**
 * Shared local clock-time parser and 24-hour HH:MM formatter used by nutrition diary/section clock
 * inputs and training workout time inputs (ADR-0002 `src/lib/` shared helpers).
 *
 * Accepts:
 * - 24-hour separated: "8:05", "08:05", "8.05", "19.30"
 * - 24-hour 3–4 bare digits: "730", "0730", "1330", "000", "2359"
 * - 12-hour with AM/PM suffix (case-insensitive, optional whitespace including U+202F, optional
 *   dots after each letter such as "am", "PM", "a.m.", "P.M."): hour-only ("7pm", "12 p.m."),
 *   separated ("1:30 PM", "1.30 a.m."), or 3–4 bare digits ("730pm", "1130 am"), with hour 1–12.
 */

export interface Clock {
  readonly hours: number;
  readonly minutes: number;
}

const SUFFIX = /^(.*?)\s*([ap])\.?m\.?$/i;
const SEPARATED = /^(\d{1,2})[:.](\d{2})$/;
const BARE_3_OR_4 = /^(\d{1,2})(\d{2})$/;
const HOUR_ONLY = /^(\d{1,2})$/;

/** Parses 24-hour or 12-hour AM/PM clock text into `{ hours, minutes }`, or `null` when invalid. */
export function parseClock(text: string): Clock | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;

  const withSuffix = SUFFIX.exec(trimmed);
  if (withSuffix) {
    const body = withSuffix[1] ?? '';
    const meridiem = (withSuffix[2] ?? '').toLowerCase();
    const sep = SEPARATED.exec(body);
    const bare = sep === null && body.length >= 3 ? BARE_3_OR_4.exec(body) : null;
    const hourOnly = sep === null && bare === null ? HOUR_ONLY.exec(body) : null;

    let rawHours: number;
    let minutes: number;
    if (sep) {
      rawHours = Number(sep[1]);
      minutes = Number(sep[2]);
    } else if (bare) {
      rawHours = Number(bare[1]);
      minutes = Number(bare[2]);
    } else if (hourOnly) {
      rawHours = Number(hourOnly[1]);
      minutes = 0;
    } else {
      return null;
    }

    if (rawHours < 1 || rawHours > 12 || minutes > 59) return null;
    const hours =
      meridiem === 'a' ? (rawHours === 12 ? 0 : rawHours) : rawHours === 12 ? 12 : rawHours + 12;
    return { hours, minutes };
  }

  const match = SEPARATED.exec(trimmed) ?? (trimmed.length >= 3 ? BARE_3_OR_4.exec(trimmed) : null);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

/** Formats `{ hours, minutes }` as 24-hour `"HH:MM"`, e.g. `"08:05"`. */
export function formatClock(clock: Clock): string {
  return `${String(clock.hours).padStart(2, '0')}:${String(clock.minutes).padStart(2, '0')}`;
}
