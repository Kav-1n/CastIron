/**
 * Program schedule resolution, Up next, `Skip day`, `rotationCursor`, and `hiddenGymNotices`
 * (PRD PG-3, TD-1, TD-2, PG-8, WB-1; B6b-1 deliverables 4 & 6).
 *
 * Pure calendar math over local `Day` (`YYYY-MM-DD`) via `@/lib/dates` (no UTC shifts, DST-safe).
 * Persists `skippedDays` (pruned to 90 days), `rotationCursor` (0..100,000), and `hiddenGymNotices`
 * inside `program.schemeState` — zero new `localStorage` keys.
 */
import {
  GYMS_MAX,
  PROGRAM_DAY_INDEX_MAX,
  type Day,
  type GymSettings,
  type TableRecord,
} from '@castiron/core/schema';
import { addDays, dateFromDay, diffDays, isDay, weekdayOf } from '@/lib/dates';

export const SKIPPED_DAYS_RETENTION = 90;

// ----------------------------------------------------------------------------------------------------------
// SchemeState schedule metadata readers & updaters
// ----------------------------------------------------------------------------------------------------------

export function readSkippedDays(
  schemeState: Readonly<Record<string, unknown>> | null | undefined,
): Day[] {
  if (!schemeState) return [];
  const raw = schemeState['skippedDays'];
  if (!Array.isArray(raw)) return [];
  const unique = new Set<Day>();
  for (const item of raw) {
    if (typeof item === 'string' && isDay(item)) {
      unique.add(item);
    }
  }
  return [...unique].sort();
}

/** Keeps only valid days within the last `SKIPPED_DAYS_RETENTION` (90) days relative to `today`. */
export function pruneSkippedDays(days: readonly Day[], today: Day): Day[] {
  const cutoff = addDays(today, -SKIPPED_DAYS_RETENTION);
  const unique = new Set<Day>();
  for (const d of days) {
    if (isDay(d) && d >= cutoff) {
      unique.add(d);
    }
  }
  return [...unique].sort();
}

export function readRotationCursor(
  schemeState: Readonly<Record<string, unknown>> | null | undefined,
): number {
  if (!schemeState) return 0;
  const raw = schemeState['rotationCursor'];
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) return 0;
  return Math.min(PROGRAM_DAY_INDEX_MAX, raw);
}

export function readHiddenGymNotices(
  schemeState: Readonly<Record<string, unknown>> | null | undefined,
): string[] {
  if (!schemeState) return [];
  const raw = schemeState['hiddenGymNotices'];
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

/**
 * Adds `gymId` to `hiddenGymNotices` (unique, pruned to ids still present in `gyms.list`,
 * capped at `GYMS_MAX`), preserving all other keys in `schemeState`.
 */
export function withHiddenGymNotice(
  schemeState: Readonly<Record<string, unknown>>,
  gymId: string,
  gyms: Pick<GymSettings, 'list'>,
): Record<string, unknown> {
  const validIds = new Set(gyms.list.map((g) => g.id));
  const current = readHiddenGymNotices(schemeState).filter((id) => validIds.has(id));
  if (validIds.has(gymId) && !current.includes(gymId)) {
    current.push(gymId);
  }
  return {
    ...schemeState,
    hiddenGymNotices: current.slice(-GYMS_MAX),
  };
}

// ----------------------------------------------------------------------------------------------------------
// Weekday schedule index math (B6b-1 deliverable 4)
// ----------------------------------------------------------------------------------------------------------

/**
 * Counts how many scheduled weekdays occur strictly in `[startDay, targetDay)` (`startDay <= d < targetDay`),
 * clamped to `[0, PROGRAM_DAY_INDEX_MAX]`.
 *
 * Uses O(1) full-week arithmetic plus at most 6 remainder days — safe and instant even for dates decades apart,
 * and completely immune to DST because it uses pure calendar `diffDays` / `weekdayOf`.
 */
export function weekdayProgramDayIndex(
  startDay: Day,
  scheduledWeekdays: readonly number[],
  targetDay: Day,
): number {
  const uniqueDays = [
    ...new Set(scheduledWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  ];
  if (uniqueDays.length === 0) return 0;
  const totalSpan = diffDays(startDay, targetDay);
  if (totalSpan <= 0) return 0;

  const fullWeeks = Math.floor(totalSpan / 7);
  const remDays = totalSpan % 7;
  const scheduledSet = new Set(uniqueDays);
  const startWd = weekdayOf(startDay);

  let count = fullWeeks * uniqueDays.length;
  for (let i = 0; i < remDays; i += 1) {
    const wd = (startWd + i) % 7;
    if (scheduledSet.has(wd)) count += 1;
  }

  return Math.min(PROGRAM_DAY_INDEX_MAX, Math.max(0, count));
}

/** Finds the first day `>= fromDay` whose weekday is in `scheduledWeekdays` and not in `excludedDays`. */
export function findNextScheduledWeekday(
  fromDay: Day,
  scheduledWeekdays: readonly number[],
  excludedDays: ReadonlySet<Day> = new Set(),
): Day | null {
  const scheduledSet = new Set(
    scheduledWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
  );
  if (scheduledSet.size === 0) return null;

  // Walk forward up to 365 days (at most 7 days unless consecutive days are skipped).
  for (let offset = 0; offset < 365; offset += 1) {
    const candidate = addDays(fromDay, offset);
    if (scheduledSet.has(weekdayOf(candidate)) && !excludedDays.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function formatShortWeekday(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(dateFromDay(day));
}

export function formatShortDate(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
  }).format(dateFromDay(day));
}

// ----------------------------------------------------------------------------------------------------------
// Up next resolver
// ----------------------------------------------------------------------------------------------------------

export interface UpNextResolution {
  readonly program: TableRecord<'programs'>;
  readonly routineId: string;
  readonly programDayIndex: number;
  /** The scheduled calendar day this Up next workout represents (equals `today` for rotation or today's weekday). */
  readonly scheduledDay: Day;
  /** True when today is a scheduled day (not skipped, not future startDay, not rest day). */
  readonly isScheduledToday: boolean;
  /** True when `program.startDay > today`. */
  readonly isFutureStart: boolean;
  /** True when today was skipped on a weekday program (showing the next scheduled day). */
  readonly skippedToday: boolean;
  /** True when today's scheduled weekday already has a completed workout for this program. */
  readonly completedToday: boolean;
  /** Week number (1-based) derived from `programDayIndex` and `routineIds.length`. */
  readonly weekNumber: number;
  /** Calm subtitle tag, e.g. `"Up next"`, `"Up next · Thu"`, or `"Starts Dec 10"`. */
  readonly badgeLabel: string;
}

export type CompletedProgramWorkoutSummary = Pick<
  TableRecord<'workouts'>,
  'programId' | 'day' | 'status' | 'deleted'
>;

/**
 * Resolves the next scheduled workout for an active program on `today` (B6b-1 deliverable 4):
 * - `weekdays`:
 *   - If `startDay > today`: shows `"Starts <date>"` with index `0` on the first scheduled day `>= startDay`.
 *   - If today is a scheduled weekday, not in `skippedDays`, and has no completed workout for this program today:
 *     Up next is today's routine with `programDayIndex = weekdayProgramDayIndex(startDay, days, today)`.
 *   - Otherwise (rest day, today skipped, OR today's program workout already completed): Up next moves to the next
 *     scheduled day `D > today` not in `skippedDays`, showing `"Up next · <Weekday>"` and stamping `D`'s index if started early.
 * - `rotation`:
 *   - If `startDay > today`: shows `"Starts <date>"` with `rotationCursor`.
 *   - Otherwise: reads `rotationCursor` (`0..100,000`), routine is `routineIds[cursor % routineIds.length]`
 *     (rotation programs keep cursor behaviour even when a workout was completed today).
 */
export function resolveUpNext(
  program: TableRecord<'programs'> | null | undefined,
  today: Day,
  locale?: string,
  completedWorkouts?: readonly CompletedProgramWorkoutSummary[],
): UpNextResolution | null {
  if (!program || program.deleted || !program.active || program.routineIds.length === 0) {
    return null;
  }

  const count = program.routineIds.length;
  const isFutureStart = program.startDay > today;
  const completedToday = (completedWorkouts ?? []).some(
    (w) => !w.deleted && w.status === 'completed' && w.programId === program.id && w.day === today,
  );

  if (program.schedule.type === 'rotation') {
    const cursor = readRotationCursor(program.schemeState);
    const routineId = program.routineIds[cursor % count];
    if (!routineId) return null;
    const weekNumber = Math.floor(cursor / count) + 1;
    return {
      program,
      routineId,
      programDayIndex: cursor,
      scheduledDay: isFutureStart ? program.startDay : today,
      isScheduledToday: !isFutureStart,
      isFutureStart,
      skippedToday: false,
      completedToday,
      weekNumber,
      badgeLabel: isFutureStart ? `Starts ${formatShortDate(program.startDay, locale)}` : 'Up next',
    };
  }

  // Weekdays schedule
  const days = program.schedule.days;
  const skipped = new Set<Day>(readSkippedDays(program.schemeState));
  const skippedToday = skipped.has(today);

  if (isFutureStart) {
    const firstDay = findNextScheduledWeekday(program.startDay, days, skipped) ?? program.startDay;
    const dayIndex = weekdayProgramDayIndex(program.startDay, days, firstDay);
    const routineId = program.routineIds[dayIndex % count];
    if (!routineId) return null;
    return {
      program,
      routineId,
      programDayIndex: dayIndex,
      scheduledDay: firstDay,
      isScheduledToday: false,
      isFutureStart: true,
      skippedToday: false,
      completedToday: false,
      weekNumber: Math.floor(dayIndex / count) + 1,
      badgeLabel: `Starts ${formatShortDate(program.startDay, locale)}`,
    };
  }

  const todayIsScheduled = days.includes(weekdayOf(today));
  if (todayIsScheduled && !skippedToday && !completedToday) {
    const dayIndex = weekdayProgramDayIndex(program.startDay, days, today);
    const routineId = program.routineIds[dayIndex % count];
    if (!routineId) return null;
    return {
      program,
      routineId,
      programDayIndex: dayIndex,
      scheduledDay: today,
      isScheduledToday: true,
      isFutureStart: false,
      skippedToday: false,
      completedToday: false,
      weekNumber: Math.floor(dayIndex / count) + 1,
      badgeLabel: 'Up next',
    };
  }

  // Rest day, today skipped, or today already completed → advance to the next unskipped scheduled weekday after today.
  const nextDay = findNextScheduledWeekday(addDays(today, 1), days, skipped);
  if (!nextDay) return null;
  const dayIndex = weekdayProgramDayIndex(program.startDay, days, nextDay);
  const routineId = program.routineIds[dayIndex % count];
  if (!routineId) return null;

  return {
    program,
    routineId,
    programDayIndex: dayIndex,
    scheduledDay: nextDay,
    isScheduledToday: false,
    isFutureStart: false,
    skippedToday,
    completedToday,
    weekNumber: Math.floor(dayIndex / count) + 1,
    badgeLabel: `Up next · ${formatShortWeekday(nextDay, locale)}`,
  };
}

// ----------------------------------------------------------------------------------------------------------
// Skip day & rotation cursor transitions (pure)
// ----------------------------------------------------------------------------------------------------------

/**
 * Computes the next `program.schemeState` when the user taps `Skip day`:
 * - `rotation`: increments `rotationCursor` (clamped at `PROGRAM_DAY_INDEX_MAX`), prunes `skippedDays`.
 * - `weekdays`: adds `targetDay` (today if scheduled, else the upcoming scheduled day) to `skippedDays`,
 *   pruning entries older than 90 days.
 */
export function buildSkippedSchemeState(
  program: Pick<TableRecord<'programs'>, 'schedule' | 'schemeState'>,
  targetDay: Day,
  today: Day,
): Record<string, unknown> {
  const existingSkipped = pruneSkippedDays(readSkippedDays(program.schemeState), today);

  if (program.schedule.type === 'rotation') {
    const cursor = readRotationCursor(program.schemeState);
    const nextCursor = Math.min(PROGRAM_DAY_INDEX_MAX, cursor + 1);
    return {
      ...program.schemeState,
      rotationCursor: nextCursor,
      skippedDays: existingSkipped,
    };
  }

  const nextSkipped = pruneSkippedDays([...existingSkipped, targetDay], today);
  return {
    ...program.schemeState,
    skippedDays: nextSkipped,
  };
}

/**
 * Sets `rotationCursor` to `completedDayIndex + 1` (falling back to `cursor + 1` when absent)
 * when a workout belonging to a `rotation` program is completed.
 * Returns `null` when no change is needed (e.g., weekday program).
 */
export function buildRotationAdvanceSchemeState(
  program: Pick<TableRecord<'programs'>, 'schedule' | 'schemeState'>,
  today: Day,
  completedDayIndex?: number | null,
): Record<string, unknown> | null {
  if (program.schedule.type !== 'rotation') return null;
  const baseIndex =
    typeof completedDayIndex === 'number' &&
    Number.isInteger(completedDayIndex) &&
    completedDayIndex >= 0
      ? completedDayIndex
      : readRotationCursor(program.schemeState);
  const nextCursor = Math.min(PROGRAM_DAY_INDEX_MAX, baseIndex + 1);
  return {
    ...program.schemeState,
    rotationCursor: nextCursor,
    skippedDays: pruneSkippedDays(readSkippedDays(program.schemeState), today),
  };
}
