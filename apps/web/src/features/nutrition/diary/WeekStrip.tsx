/**
 * NU-9: Compact 7-day energy (or protein in numbers-light) strip for the Food Diary
 * (`docs/task-specs/CH-1.md`, PRD NU-9, WB-1, WB-2).
 *
 * Placed directly below `MacroSummary` in `DiaryPage`. Hidden when none of the 7 days has an entry.
 * Each column is a link to `/food/<day>` preserving `?mode=`, filling its `minmax(0, 1fr)` column
 * (44×44 px at 390×844; >= 24×44 px at 320 px and 200% text with zero horizontal scrolling).
 *
 * CLS contract: when `dailyRows` and `targetRows` are supplied by `DiaryPage`, the strip commits
 * in the same render as the food list. If entries exist while targets are still resolving, a
 * fixed-height skeleton reserves the closed height so targets never cause a second layout shift.
 */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { EnergyUnit } from '@castiron/core/schema';
import { getTargetsRange, useNutritionDaily, type NutritionDay } from '@/db';
import { addDays, type Day } from '@/lib/dates';
import { formatEnergy, formatMacro } from '@/lib/format';
import { LoadingSkeleton } from '@/ui/Feedback';
import { MiniBarChart, type MiniBarDatum } from '@/ui/MiniBarChart';
import { NoBreakUnits } from '../components/NoBreakUnits';
import type { DiaryMode } from '../routes';
import {
  WEEK_STRIP_COPY,
  WEEK_STRIP_DAYS,
  buildWeekStrip,
  type TargetRangeEntry,
} from './weekStripModel';

export interface WeekStripProps {
  readonly day: Day;
  readonly today: Day;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly modeOverride?: DiaryMode;
  readonly onNavigate: (href: string) => void;
  /** Optional pre-fetched 7-day nutrition rows from `DiaryPage` so strip and food list commit together. */
  readonly dailyRows?: readonly NutritionDay[] | undefined;
  /** Optional pre-fetched 7-day target rows from `DiaryPage` (`undefined` while loading). */
  readonly targetRows?: readonly TargetRangeEntry[] | undefined;
  /** True when the parent owns the queries and passes `dailyRows` / `targetRows` directly. */
  readonly managed?: boolean;
}

function WeekStripInner({
  day,
  today,
  energyUnit,
  numbersLight,
  modeOverride,
  onNavigate,
  dailyRows,
  targetRows,
}: Omit<WeekStripProps, 'managed'>) {
  const hasLoggedEntry = useMemo(() => {
    if (!dailyRows) return false;
    return dailyRows.some((row) => row.day <= today && row.entryCount > 0);
  }, [dailyRows, today]);

  const model = useMemo(() => {
    if (!dailyRows || targetRows === undefined) return null;
    return buildWeekStrip({
      day,
      today,
      dailyRows,
      targetRows,
      energyUnit,
      numbersLight,
      ...(modeOverride ? { modeOverride } : {}),
    });
  }, [dailyRows, day, energyUnit, modeOverride, numbersLight, targetRows, today]);

  const bars = useMemo<readonly MiniBarDatum[]>(() => {
    if (!model) return [];
    return model.days.map((d) => ({
      id: d.day,
      shortLabel: d.shortLabel,
      narrowLabel: d.narrowLabel,
      fullLabel: d.fullLabel,
      value: d.value,
      target: d.target,
      isCurrent: d.isCurrent,
      isAboveTarget: d.isAboveTarget,
      isIncomplete: d.isIncomplete,
      href: d.href,
      ariaLabel: d.ariaLabel,
      ...(d.isCurrent ? { ariaCurrent: 'date' as const } : {}),
      ...(d.emptyLabel ? { emptyLabel: d.emptyLabel } : {}),
      ...(d.note ? { note: d.note } : {}),
    }));
  }, [model]);

  if (!dailyRows || !hasLoggedEntry) return null;

  // Entries exist in the 7-day window, and targets are still resolving: hold exact closed height so
  // arriving targets never shift the food list (Minor 5).
  if (targetRows === undefined) {
    return (
      <LoadingSkeleton
        radius="lg"
        className="h-[138px] w-full"
        label={numbersLight ? WEEK_STRIP_COPY.titleProtein : WEEK_STRIP_COPY.titleEnergy}
      />
    );
  }

  if (!model) return null;

  return (
    <section
      aria-label={model.title}
      data-ui="card"
      data-testid="diary-week-strip"
      className={[
        'flex min-h-[138px] flex-col justify-center rounded-[var(--radius-lg)]',
        'border border-line-subtle bg-surface-raised px-2 py-1',
        'shadow-[var(--shadow-sm)] [&_td.tabular-nums]:whitespace-nowrap',
      ].join(' ')}
    >
      <MiniBarChart
        title={model.title}
        headingLevel="none"
        summary={model.summary}
        summaryContent={<NoBreakUnits text={model.summary} />}
        bars={bars}
        tone={numbersLight ? 'protein' : 'energy'}
        plotHeight={30}
        compact
        formatValue={(v) => (numbersLight ? formatMacro(v) : formatEnergy(v, energyUnit))}
        columns={{
          label: WEEK_STRIP_COPY.colDay,
          value: model.valueColumnHeading,
          target: WEEK_STRIP_COPY.colTarget,
          note: WEEK_STRIP_COPY.colNotes,
        }}
        onNavigate={onNavigate}
      />
    </section>
  );
}

function SelfManagedWeekStrip(props: Omit<WeekStripProps, 'dailyRows' | 'targetRows' | 'managed'>) {
  const from = addDays(props.day, -(WEEK_STRIP_DAYS - 1));
  const daily = useNutritionDaily(from, props.day);
  const targetRows = useLiveQuery(() => getTargetsRange(from, props.day), [from, props.day]);
  return <WeekStripInner {...props} dailyRows={daily.value} targetRows={targetRows} />;
}

export function WeekStrip(props: WeekStripProps) {
  if (props.managed) {
    return <WeekStripInner {...props} />;
  }
  return <SelfManagedWeekStrip {...props} />;
}
