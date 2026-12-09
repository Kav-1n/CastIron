/**
 * TR-15: Session comparison on the Finish Summary Sheet (`docs/task-specs/CH-1.md`).
 *
 * Renders up to 5 earlier sessions of the same routine next to `This session` for Volume
 * and Duration using the shared `MiniBarChart` primitive, with a calm factual summary and
 * a native data table. Hidden when there is no earlier matching session.
 */
import { useMemo } from 'react';
import type { MassUnit } from '@castiron/core/schema';
import { formatDuration, formatMass } from '@/lib/format';
import { MiniBarChart, type MiniBarBand, type MiniBarItem } from '@/ui/MiniBarChart';
import { SESSION_COMPARISON_COPY, type SessionComparisonModel } from './sessionComparisonModel';

export interface SessionComparisonProps {
  readonly model: SessionComparisonModel | null;
  readonly massUnit: MassUnit;
  readonly locale?: string;
}

export function SessionComparison({ model, massUnit, locale }: SessionComparisonProps) {
  const { items, bands } = useMemo(() => {
    if (!model) return { items: [] as MiniBarItem[], bands: [] as MiniBarBand[] };

    const nextItems: MiniBarItem[] = model.sessions.map((s) => ({
      id: s.workoutId,
      shortLabel: s.shortLabel,
      fullLabel: s.fullLabel,
      isCurrent: s.isCurrent,
      ...(s.isDeload ? { note: SESSION_COMPARISON_COPY.deloadMarker } : {}),
    }));

    const nextBands: MiniBarBand[] = [];
    if (model.hasVolume) {
      nextBands.push({
        id: 'volume',
        label: SESSION_COMPARISON_COPY.volumeLabel,
        kind: 'bar',
        tone: 'chart-2',
        plotHeight: 56,
        emphasizeCurrent: true,
        formatValue: (kg) =>
          formatMass(kg, massUnit, { precision: 'load', ...(locale ? { locale } : {}) }),
        values: model.sessions.map((s) => s.volumeKg),
      });
    }
    if (model.hasDuration) {
      nextBands.push({
        id: 'duration',
        label: SESSION_COMPARISON_COPY.durationLabel,
        kind: 'bar',
        tone: 'chart-1',
        plotHeight: 56,
        emphasizeCurrent: true,
        formatValue: (sec) => formatDuration(sec, 'summary'),
        values: model.sessions.map((s) => s.durationSec),
      });
    }

    return { items: nextItems, bands: nextBands };
  }, [locale, massUnit, model]);

  if (!model || bands.length === 0) return null;

  return (
    <section
      aria-label={SESSION_COMPARISON_COPY.heading}
      data-testid="session-comparison"
      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3"
    >
      <MiniBarChart
        title={SESSION_COMPARISON_COPY.heading}
        headingLevel={3}
        summary={model.summary}
        items={items}
        bands={bands}
        bandHeadings={{
          label: SESSION_COMPARISON_COPY.tableColumns.session,
          note: SESSION_COMPARISON_COPY.tableColumns.notes,
        }}
      />
    </section>
  );
}
