/**
 * Pure local-time parsing, derivation and validation for editing workout times (`TR-13`,
 * `docs/task-specs/HV-1.md` deliverable 2).
 *
 * All epoch timestamps are built from local calendar parts (`new Date(y, m - 1, d, hh, mm)`),
 * never from UTC strings, with no external date library.
 */
import type { Day } from '@castiron/core/schema';
import { addDays, dayFromDate, isDay } from '@/lib/dates';
import { HISTORY_COPY } from './copy';

/** 1-minute clock-skew / rounding allowance against `now`. */
export const WORKOUT_TIME_FUTURE_ALLOWANCE_MS = 60_000;

/** Maximum allowed duration for a completed workout (24 hours). */
export const MAX_WORKOUT_DURATION_MS = 24 * 60 * 60 * 1_000;

export type WorkoutTimesErrorCode =
  'startInFuture' | 'endNotAfterStart' | 'endInFuture' | 'durationTooLong';

export type WorkoutTimesField = 'date' | 'startTime' | 'endTime';

export interface ValidateWorkoutTimesInput {
  readonly startedAt: number;
  readonly endedAt: number | null;
  readonly now: number;
}

export type ValidateWorkoutTimesResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: WorkoutTimesErrorCode;
      readonly field: 'startTime' | 'endTime';
      readonly message: string;
    };

/**
 * Validates `startedAt` and optional `endedAt` against `now`, returning the first problem or ok:
 * 1. `start <= now + 1 min` ("The start can't be in the future.")
 * 2. `end > start` ("The end must be after the start.")
 * 3. `end <= now + 1 min` ("The end can't be in the future.")
 * 4. `duration <= 24 h` ("A workout can't be longer than 24 hours.")
 */
export function validateWorkoutTimes({
  startedAt,
  endedAt,
  now,
}: ValidateWorkoutTimesInput): ValidateWorkoutTimesResult {
  const maxAllowedMs = now + WORKOUT_TIME_FUTURE_ALLOWANCE_MS;

  if (!Number.isFinite(startedAt) || startedAt > maxAllowedMs) {
    return {
      ok: false,
      code: 'startInFuture',
      field: 'startTime',
      message: HISTORY_COPY.startInFutureError,
    };
  }

  if (endedAt !== null) {
    if (!Number.isFinite(endedAt) || endedAt <= startedAt) {
      return {
        ok: false,
        code: 'endNotAfterStart',
        field: 'endTime',
        message: HISTORY_COPY.endNotAfterStartError,
      };
    }

    if (endedAt > maxAllowedMs) {
      return {
        ok: false,
        code: 'endInFuture',
        field: 'endTime',
        message: HISTORY_COPY.endInFutureError,
      };
    }

    if (endedAt - startedAt > MAX_WORKOUT_DURATION_MS) {
      return {
        ok: false,
        code: 'durationTooLong',
        field: 'endTime',
        message: HISTORY_COPY.durationTooLongError,
      };
    }
  }

  return { ok: true };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Formats an epoch timestamp into a local `YYYY-MM-DD` date input value. */
export function formatLocalDateInput(epochMs: number): Day {
  return dayFromDate(new Date(epochMs));
}

/** Formats an epoch timestamp into a local `HH:MM` 24-hour time input value. */
export function formatLocalTimeInput(epochMs: number): string {
  const d = new Date(epochMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export interface ParsedClockTime {
  readonly hh: number;
  readonly mm: number;
  readonly normalized: string;
}

/**
 * Parses a clock field (`HH:MM`, `H:MM`, `HH.MM`, `H.MM`, or 3–4 bare digits like `730` -> `07:30`).
 */
export function parseClockTime(raw: string): ParsedClockTime | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const sepMatch = /^(\d{1,2})[:.](\d{2})$/.exec(trimmed);
  if (sepMatch) {
    const hh = Number(sepMatch[1]);
    const mm = Number(sepMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return { hh, mm, normalized: `${pad2(hh)}:${pad2(mm)}` };
    }
    return null;
  }

  const bareMatch = /^(\d{3,4})$/.exec(trimmed);
  if (bareMatch) {
    const digits = bareMatch[1] ?? '';
    const hh = Number(digits.slice(0, digits.length - 2));
    const mm = Number(digits.slice(-2));
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return { hh, mm, normalized: `${pad2(hh)}:${pad2(mm)}` };
    }
  }

  return null;
}

function parseDayParts(day: string): [number, number, number] | null {
  if (!isDay(day)) return null;
  const parts = day.split('-').map(Number);
  const [y, m, d] = parts;
  if (y === undefined || m === undefined || d === undefined) return null;
  return [y, m, d];
}

/**
 * Builds an epoch-ms timestamp from a local calendar `day` (`YYYY-MM-DD`) and local clock time.
 * Never parses UTC ISO strings.
 */
export function localDateTimeToEpochMs(day: string, time: string): number | null {
  const dateParts = parseDayParts(day);
  const parsedTime = parseClockTime(time);
  if (!dateParts || !parsedTime) return null;

  const [y, m, d] = dateParts;
  const dt = new Date(y, m - 1, d, parsedTime.hh, parsedTime.mm, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export interface ResolveCompletedWorkoutTimesInput {
  readonly date: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly now: number;
}

export type CompletedWorkoutTimesResolution =
  | {
      readonly ok: true;
      readonly day: Day;
      readonly startedAt: number;
      readonly endedAt: number;
      readonly endsNextDay: boolean;
      readonly durationSec: number;
    }
  | {
      readonly ok: false;
      readonly field: WorkoutTimesField;
      readonly message: string;
      readonly endsNextDay: boolean;
      readonly durationSec: number | null;
    };

/**
 * Resolves `date`, `startTime` and `endTime` inputs for a completed workout:
 * - When `endTime` is strictly earlier on the clock than `startTime`, the end falls on `addDays(date, 1)`
 *   and `endsNextDay` is `true`.
 * - When `endTime` equals `startTime`, `endedAt === startedAt` (`endsNextDay: false`), which fails
 *   `validateWorkoutTimes` (`end > start`).
 * - `day` is always the local calendar date of `startedAt`.
 */
export function resolveCompletedWorkoutTimes({
  date,
  startTime,
  endTime,
  now,
}: ResolveCompletedWorkoutTimesInput): CompletedWorkoutTimesResolution {
  const dateParts = parseDayParts(date);
  if (!dateParts) {
    return {
      ok: false,
      field: 'date',
      message: HISTORY_COPY.invalidDateError,
      endsNextDay: false,
      durationSec: null,
    };
  }

  const parsedStart = parseClockTime(startTime);
  if (!parsedStart) {
    return {
      ok: false,
      field: 'startTime',
      message: HISTORY_COPY.invalidStartTimeError,
      endsNextDay: false,
      durationSec: null,
    };
  }

  const parsedEnd = parseClockTime(endTime);
  if (!parsedEnd) {
    return {
      ok: false,
      field: 'endTime',
      message: HISTORY_COPY.invalidEndTimeError,
      endsNextDay: false,
      durationSec: null,
    };
  }

  const [y, m, d] = dateParts;
  const startDate = new Date(y, m - 1, d, parsedStart.hh, parsedStart.mm, 0, 0);
  const startedAt = startDate.getTime();
  if (!Number.isFinite(startedAt) || startedAt < 0) {
    return {
      ok: false,
      field: 'date',
      message: HISTORY_COPY.invalidDateError,
      endsNextDay: false,
      durationSec: null,
    };
  }

  const startDay = dayFromDate(startDate);
  const startMinutes = parsedStart.hh * 60 + parsedStart.mm;
  const endMinutes = parsedEnd.hh * 60 + parsedEnd.mm;
  const endsNextDay = endMinutes < startMinutes;

  const endDay = endsNextDay ? addDays(startDay, 1) : startDay;
  const endDateParts = parseDayParts(endDay);
  if (!endDateParts) {
    return {
      ok: false,
      field: 'endTime',
      message: HISTORY_COPY.invalidEndTimeError,
      endsNextDay,
      durationSec: null,
    };
  }

  const [ey, em, ed] = endDateParts;
  const endedAt = new Date(ey, em - 1, ed, parsedEnd.hh, parsedEnd.mm, 0, 0).getTime();
  if (!Number.isFinite(endedAt) || endedAt < 0) {
    return {
      ok: false,
      field: 'endTime',
      message: HISTORY_COPY.invalidEndTimeError,
      endsNextDay,
      durationSec: null,
    };
  }

  const durationSec = endedAt > startedAt ? Math.round((endedAt - startedAt) / 1000) : null;
  const validation = validateWorkoutTimes({ startedAt, endedAt, now });

  if (!validation.ok) {
    return {
      ok: false,
      field: validation.field,
      message: validation.message,
      endsNextDay,
      durationSec,
    };
  }

  return {
    ok: true,
    day: startDay,
    startedAt,
    endedAt,
    endsNextDay,
    durationSec: Math.round((endedAt - startedAt) / 1000),
  };
}

export interface ResolveActiveWorkoutTimesInput {
  readonly workoutDay: Day;
  readonly startTime: string;
  readonly now: number;
}

export type ActiveWorkoutTimesResolution =
  | {
      readonly ok: true;
      readonly startedAt: number;
    }
  | {
      readonly ok: false;
      readonly field: 'startTime';
      readonly message: string;
    };

/**
 * Resolves `startTime` on an active workout's `day` (`endedAt` remains `null`).
 */
export function resolveActiveWorkoutTimes({
  workoutDay,
  startTime,
  now,
}: ResolveActiveWorkoutTimesInput): ActiveWorkoutTimesResolution {
  const startedAt = localDateTimeToEpochMs(workoutDay, startTime);
  if (startedAt === null) {
    return {
      ok: false,
      field: 'startTime',
      message: HISTORY_COPY.invalidStartTimeError,
    };
  }

  const validation = validateWorkoutTimes({ startedAt, endedAt: null, now });
  if (!validation.ok) {
    return {
      ok: false,
      field: 'startTime',
      message: validation.message,
    };
  }

  return { ok: true, startedAt };
}
