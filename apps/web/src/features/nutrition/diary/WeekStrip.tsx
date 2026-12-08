/**
 * NU-9: Compact 7-day energy (or protein in numbers-light) strip for the Food Diary
 * (`docs/task-specs/CH-1.md`, PRD NU-9, WB-1, WB-2).
 *
 * Placed directly below `MacroSummary` in `DiaryPage`. Hidden when none of the 7 days has an entry.
 * Each column is a >= 44×44 px link to `/food/<day>` preserving `?mode=`.
 */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { EnergyUnit } from '@castiron/core/schema';
import { getTargetsRange, useNutritionDaily } from '@/db';
import { addDays, type Day } from '@/lib/dates';
import { formatEnergy, formatMacro } from '@/lib/format';
import { MiniBarChart, type MiniBarDatum } from '@/ui/MiniBarChart';
import type { DiaryMode } from '../routes';
import { WEEK_STRIP_COPY, WEEK_STRIP_DAYS, buildWeekStrip } from './weekStrip';

export interface WeekStripProps {
  readonly day: Day;
  readonly today: Day;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly modeOverride?: DiaryMode;
  readonly onNavigate: (href: string) => void;
}

export function WeekStrip({
  day,
  today,
  energyUnit,
  numbersLight,
  modeOverride,
  onNavigate,
}: WeekStripProps) {
  const from = addDays(day, -(WEEK_STRIP_DAYS - 1));
  const daily = useNutritionDaily(from, day);
  const targetRows = useLiveQuery(() => getTargetsRange(from, day), [from, day]);

  const model = useMemo(() => {
    if (daily.value === undefined) return null;
    return buildWeekStrip({
      day,
      today,
      dailyRows: daily.value,
      targetRows: targetRows ?? [],
      energyUnit,
      numbersLight,
      ...(modeOverride ? { modeOverride } : {}),
    });
  }, [daily.value, day, energyUnit, modeOverride, numbersLight, targetRows, today]);

  const bars = useMemo<readonly MiniBarDatum[]>(() => {
    if (!model) return [];
    return model.days.map((d) => ({
      id: d.day,
      shortLabel: d.shortLabel,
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

  if (!model) return null;

  return (
    <section
      aria-label={model.title}
      data-ui="card"
      data-testid="diary-week-strip"
      className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised px-2 py-1.5 shadow-[var(--shadow-sm)]"
    >
      <MiniBarChart
        title={model.title}
        headingLevel="none"
        summary={model.summary}
        bars={bars}
        tone={numbersLight ? 'protein' : 'energy'}
        plotHeight={34}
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
