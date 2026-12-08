/**
 * Pure 7-day diary strip logic for NU-9 (`apps/web/src/features/nutrition/diary/WeekStrip.tsx`,
 * `docs/task-specs/CH-1.md`, PRD NU-9, WB-1, WB-2).
 *
 * Shows the 7 calendar days ending at `day`:
 * - Standard mode: energy (`kcal` or `kJ`) against per-day energy target.
 * - Numbers-light mode (WB-2): protein (`g`) against per-day protein target; zero energy words,
 *   units or figures appear anywhere.
 * - Days after `today` show no bar (`Upcoming`); days with no entries show no bar (`Not logged`).
 * - Days with partial data plot the known sum with an incomplete marker and `"Data incomplete for N items"`.
 * - Above-target days use neutral styling and `"N kcal above target"` / `"N kJ above target"` / `"N g above target"`.
 */
import type { EnergyUnit } from '@castiron/core/schema';
import type { DayTargets, NutritionDay } from '@/db';
import { addDays, dateFromDay, type Day } from '@/lib/dates';
import { formatEnergy, formatMacro, formatNumber } from '@/lib/format';
import type { DiaryMode } from '../routes';

export const WEEK_STRIP_DAYS = 7;

export const WEEK_STRIP_COPY = {
  titleEnergy: 'Last 7 days, energy',
  titleProtein: 'Last 7 days, protein',
  colDay: 'Day',
  colEnergy: 'Energy',
  colProtein: 'Protein',
  colTarget: 'Target',
  colNotes: 'Notes',
  notLogged: 'Not logged',
  upcoming: 'Upcoming',
  aboveTarget: (diffFormatted: string): string => `${diffFormatted} above target`,
  incomplete: (unknownCount: number, locale?: string): string =>
    unknownCount === 1
      ? 'Data incomplete for 1 item'
      : `Data incomplete for ${formatNumber(unknownCount, {
          maximumFractionDigits: 0,
          ...(locale ? { locale } : {}),
        })} items`,
} as const;

export type WeekStripDayKind = 'upcoming' | 'unlogged' | 'logged';

export interface WeekStripDay {
  readonly day: Day;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly href: string;
  readonly isCurrent: boolean;
  readonly kind: WeekStripDayKind;
  readonly value: number | null;
  readonly target: number | null;
  readonly isAboveTarget: boolean;
  readonly aboveDiff: number | null;
  readonly isIncomplete: boolean;
  readonly unknownCount: number;
  readonly emptyLabel?: string;
  readonly note?: string;
  readonly ariaLabel: string;
}

export interface WeekStripModel {
  readonly title: string;
  readonly valueColumnHeading: string;
  readonly metric: 'energy' | 'protein';
  readonly days: readonly WeekStripDay[];
  readonly loggedCount: number;
  readonly aboveTargetCount: number;
  readonly summary: string;
}

export interface TargetRangeEntry {
  readonly day: string;
  readonly value: DayTargets | null;
}

export interface BuildWeekStripInput {
  readonly day: Day;
  readonly today: Day;
  readonly dailyRows: readonly NutritionDay[];
  readonly targetRows: readonly TargetRangeEntry[];
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly modeOverride?: DiaryMode;
  readonly locale?: string;
}

function formatShortWeekday(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(dateFromDay(day));
}

function formatFullDay(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dateFromDay(day));
}

function formatMetricValue(
  value: number,
  metric: 'energy' | 'protein',
  energyUnit: EnergyUnit,
  locale?: string,
): string {
  return metric === 'protein'
    ? formatMacro(value, locale ? { locale } : {})
    : formatEnergy(value, energyUnit, locale);
}

/**
 * Builds the 7-day diary strip model ending at `day`, or returns `null` when none of the
 * 7 non-upcoming days has any logged diary entry.
 */
export function buildWeekStrip(input: BuildWeekStripInput): WeekStripModel | null {
  const { day, today, dailyRows, targetRows, energyUnit, numbersLight, modeOverride, locale } =
    input;

  const metric: 'energy' | 'protein' = numbersLight ? 'protein' : 'energy';
  const nutrientKey = numbersLight ? 'proteinG' : 'energyKcal';
  const from = addDays(day, -(WEEK_STRIP_DAYS - 1));

  const dailyByDay = new Map<string, NutritionDay>();
  for (const row of dailyRows) {
    dailyByDay.set(row.day, row);
  }
  const targetByDay = new Map<string, DayTargets | null>();
  for (const row of targetRows) {
    targetByDay.set(row.day, row.value);
  }

  const fmtVal = (v: number) => formatMetricValue(v, metric, energyUnit, locale);
  const days: WeekStripDay[] = [];
  let loggedCount = 0;
  let aboveTargetCount = 0;
  let sumLoggedValue = 0;
  let countWithValue = 0;
  let sumTargets = 0;
  let countWithTarget = 0;

  for (let i = 0; i < WEEK_STRIP_DAYS; i += 1) {
    const d = addDays(from, i);
    const shortLabel = formatShortWeekday(d, locale);
    const fullLabel = formatFullDay(d, locale);
    const href = modeOverride ? `/food/${d}?mode=${modeOverride}` : `/food/${d}`;
    const isCurrent = d === day;
    const rawTarget = targetByDay.get(d)?.targets;
    const targetVal =
      rawTarget !== undefined ? (numbersLight ? rawTarget.proteinG : rawTarget.energyKcal) : null;
    const target =
      targetVal !== null && Number.isFinite(targetVal) && targetVal > 0 ? targetVal : null;

    if (d > today) {
      days.push({
        day: d,
        shortLabel,
        fullLabel,
        href,
        isCurrent,
        kind: 'upcoming',
        value: null,
        target,
        isAboveTarget: false,
        aboveDiff: null,
        isIncomplete: false,
        unknownCount: 0,
        emptyLabel: WEEK_STRIP_COPY.upcoming,
        ariaLabel: `${fullLabel}: ${WEEK_STRIP_COPY.upcoming}`,
      });
      continue;
    }

    const row = dailyByDay.get(d);
    const entryCount = row?.entryCount ?? 0;

    if (entryCount === 0) {
      days.push({
        day: d,
        shortLabel,
        fullLabel,
        href,
        isCurrent,
        kind: 'unlogged',
        value: null,
        target,
        isAboveTarget: false,
        aboveDiff: null,
        isIncomplete: false,
        unknownCount: 0,
        emptyLabel: WEEK_STRIP_COPY.notLogged,
        ariaLabel: `${fullLabel}: ${WEEK_STRIP_COPY.notLogged}`,
      });
      continue;
    }

    loggedCount += 1;
    const nSum = row?.nutrients[nutrientKey];
    const unknownCount = nSum?.unknown ?? 0;
    const knownCount = nSum?.known ?? 0;
    const hasValue = knownCount > 0;
    const value = hasValue ? (nSum?.sum ?? 0) : null;
    const isIncomplete = unknownCount > 0;

    if (value !== null) {
      sumLoggedValue += value;
      countWithValue += 1;
      if (target !== null) {
        sumTargets += target;
        countWithTarget += 1;
      }
    }

    const aboveDiff = value !== null && target !== null && value > target ? value - target : null;
    const isAboveTarget = aboveDiff !== null;
    if (isAboveTarget) aboveTargetCount += 1;

    const noteParts: string[] = [];
    if (aboveDiff !== null) {
      noteParts.push(WEEK_STRIP_COPY.aboveTarget(fmtVal(aboveDiff)));
    }
    if (isIncomplete) {
      noteParts.push(WEEK_STRIP_COPY.incomplete(unknownCount, locale));
    }
    const note = noteParts.length > 0 ? noteParts.join(' · ') : undefined;

    let ariaLabel: string;
    if (value === null) {
      ariaLabel = `${fullLabel}: ${note ?? WEEK_STRIP_COPY.notLogged}`;
    } else {
      const valuePhrase =
        metric === 'protein'
          ? target !== null
            ? `${fmtVal(value)} of ${fmtVal(target)} protein`
            : `${fmtVal(value)} protein`
          : target !== null
            ? `${fmtVal(value)} of ${fmtVal(target)}`
            : fmtVal(value);
      ariaLabel = note ? `${fullLabel}: ${valuePhrase}, ${note}` : `${fullLabel}: ${valuePhrase}`;
    }

    days.push({
      day: d,
      shortLabel,
      fullLabel,
      href,
      isCurrent,
      kind: 'logged',
      value,
      target,
      isAboveTarget,
      aboveDiff,
      isIncomplete,
      unknownCount,
      ...(value === null ? { emptyLabel: note ?? WEEK_STRIP_COPY.notLogged } : {}),
      ...(note ? { note } : {}),
      ariaLabel,
    });
  }

  if (loggedCount === 0) return null;

  const avgText = countWithValue > 0 ? fmtVal(sumLoggedValue / countWithValue) : null;
  const avgTargetText = countWithTarget > 0 ? fmtVal(sumTargets / countWithTarget) : null;

  const loggedStr = formatNumber(loggedCount, {
    maximumFractionDigits: 0,
    ...(locale ? { locale } : {}),
  });

  const metricAvgLabel =
    avgText === null ? null : metric === 'protein' ? `${avgText} protein` : avgText;

  let firstSentence: string;
  if (metricAvgLabel !== null && avgTargetText !== null) {
    firstSentence = `Last 7 days: ${loggedStr} logged, average ${metricAvgLabel} against an average target of ${avgTargetText}.`;
  } else if (metricAvgLabel !== null) {
    firstSentence = `Last 7 days: ${loggedStr} logged, average ${metricAvgLabel}.`;
  } else {
    firstSentence = `Last 7 days: ${loggedStr} logged.`;
  }

  const secondSentence =
    aboveTargetCount === 1
      ? '1 day above target.'
      : aboveTargetCount > 1
        ? `${formatNumber(aboveTargetCount, {
            maximumFractionDigits: 0,
            ...(locale ? { locale } : {}),
          })} days above target.`
        : '';

  const summary = secondSentence ? `${firstSentence} ${secondSentence}` : firstSentence;

  return {
    title: numbersLight ? WEEK_STRIP_COPY.titleProtein : WEEK_STRIP_COPY.titleEnergy,
    valueColumnHeading: numbersLight ? WEEK_STRIP_COPY.colProtein : WEEK_STRIP_COPY.colEnergy,
    metric,
    days,
    loggedCount,
    aboveTargetCount,
    summary,
  };
}
