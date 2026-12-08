/**
 * PR-8: Readiness check-ins next to session volume on `/progress` (`docs/task-specs/CH-1.md`).
 *
 * Visibility:
 * - Shown while `settings.training.readinessPrompt` is on, or when any readiness check-in exists.
 * - Otherwise not rendered (`null`).
 * - With prompt on and no check-in yet, shows one calm empty-state line explaining what unlocks it.
 *
 * Display:
 * - Two aligned rows sharing the session columns (Readiness 1–5 above Volume bars) via `MiniBarChart`.
 * - Never a dual-axis line chart; factual summary with no causal claim; group comparison included
 *   only when both Good/Great (4–5) and other (1–3) groups have at least 2 sessions with volume.
 * - Table columns: Date, Workout, Readiness, Volume.
 */
import { useMemo } from 'react';
import type { MassUnit } from '@castiron/core/schema';
import { useSettings } from '@/db';
import {
  READINESS_LEVELS,
  useReadinessTrend,
  type ReadinessScore,
  type ReadinessTrendEntry,
} from '@/features/training';
import { dateFromDay } from '@/lib/dates';
import { formatMass, formatNumber } from '@/lib/format';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { MiniBarChart, type MiniBarBand, type MiniBarItem } from '@/ui/MiniBarChart';
import { CardError, MUTED_CLASS, useCardRetry, useLocale } from '../chrome';
import { COPY } from '../copy';

export const READINESS_GROUP_MIN_SESSIONS = 2;

const READINESS_LABEL_BY_SCORE: Readonly<Record<ReadinessScore, string>> = Object.fromEntries(
  READINESS_LEVELS.map((item) => [item.value, item.label]),
) as Readonly<Record<ReadinessScore, string>>;

/** Visibility rule (PR-8): shown while the readiness prompt is on or any check-in exists. */
export function shouldShowReadinessCard(readinessPrompt: boolean, entryCount: number): boolean {
  return readinessPrompt || entryCount > 0;
}

/**
 * Builds the factual, non-causal PR-8 summary sentence(s).
 * Includes the Good/Great vs other volume comparison only when each group has >= 2 sessions with volume.
 */
export function buildReadinessSummary(
  entries: readonly ReadinessTrendEntry[],
  massUnit: MassUnit,
  locale?: string,
): string {
  if (entries.length === 0) return COPY.overview.readinessEmpty;

  const dateFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  const first = entries[0];
  const last = entries[entries.length - 1];
  if (!first || !last) return COPY.overview.readinessEmpty;
  const firstDate = dateFmt.format(dateFromDay(first.day));
  const lastDate = dateFmt.format(dateFromDay(last.day));

  const avgReadiness = entries.reduce((sum, item) => sum + item.readiness, 0) / entries.length;
  const avgStr = formatNumber(avgReadiness, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    ...(locale ? { locale } : {}),
  });
  const latestLabel = READINESS_LABEL_BY_SCORE[last.readiness];

  const parts: string[] = [
    COPY.overview.readinessSummaryCount(entries.length, firstDate, lastDate),
    entries.length === 1
      ? COPY.overview.readinessSummarySingle(last.readiness, latestLabel)
      : COPY.overview.readinessSummaryAvg(avgStr, last.readiness, latestLabel),
  ];

  const highVols: number[] = [];
  const otherVols: number[] = [];
  for (const item of entries) {
    if (item.volumeKg === null) continue;
    if (item.readiness >= 4) highVols.push(item.volumeKg);
    else otherVols.push(item.volumeKg);
  }

  if (
    highVols.length >= READINESS_GROUP_MIN_SESSIONS &&
    otherVols.length >= READINESS_GROUP_MIN_SESSIONS
  ) {
    const highAvg = Math.round(highVols.reduce((s, v) => s + v, 0) / highVols.length);
    const otherAvg = Math.round(otherVols.reduce((s, v) => s + v, 0) / otherVols.length);
    const massOpts = { precision: 'load' as const, ...(locale ? { locale } : {}) };
    parts.push(
      COPY.overview.readinessSummaryGroups(
        formatMass(highAvg, massUnit, massOpts),
        formatMass(otherAvg, massUnit, massOpts),
      ),
    );
  }

  return parts.join(' ');
}

export function ReadinessCard() {
  const settings = useSettings();
  const readinessPrompt = settings.training.readinessPrompt;
  const massUnit = settings.units.mass;
  const locale = useLocale();
  const retry = useCardRetry();
  const state = useReadinessTrend();

  const entries = state.value;

  const chartModel = useMemo(() => {
    if (!entries || entries.length === 0) return null;
    const shortFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
    const fullFmt = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    const items: MiniBarItem[] = entries.map((entry) => ({
      id: entry.workoutId,
      shortLabel: shortFmt.format(dateFromDay(entry.day)),
      fullLabel: fullFmt.format(dateFromDay(entry.day)),
      secondaryLabel: entry.name.trim() || COPY.overview.readinessWorkoutFallback,
    }));

    const bands: MiniBarBand[] = [
      {
        id: 'readiness',
        label: COPY.overview.readinessTable.readiness,
        kind: 'rating',
        maxValue: 5,
        tone: 'chart-2',
        plotHeight: 48,
        formatValue: (v) =>
          COPY.overview.readinessValue(v, READINESS_LABEL_BY_SCORE[v as ReadinessScore]),
        values: entries.map((e) => e.readiness),
        displayValues: entries.map((e) =>
          COPY.overview.readinessValue(e.readiness, READINESS_LABEL_BY_SCORE[e.readiness]),
        ),
      },
      {
        id: 'volume',
        label: COPY.overview.readinessTable.volume,
        kind: 'bar',
        tone: 'chart-3',
        plotHeight: 64,
        formatValue: (kg) => formatMass(kg, massUnit, { precision: 'load', locale }),
        values: entries.map((e) => e.volumeKg),
      },
    ];

    return {
      items,
      bands,
      summary: buildReadinessSummary(entries, massUnit, locale),
    };
  }, [entries, locale, massUnit]);

  if (state.status === 'error' && entries === undefined) {
    return <CardError name={COPY.overview.readinessCard} onRetry={retry} />;
  }

  if (entries === undefined) {
    if (!readinessPrompt) return null;
    return (
      <Card title={COPY.overview.readinessCard}>
        <div data-testid="overview-readiness">
          <LoadingSkeleton
            className="h-[196px] w-full"
            label={`${COPY.loading}: ${COPY.overview.readinessCard}`}
          />
        </div>
      </Card>
    );
  }

  if (!shouldShowReadinessCard(readinessPrompt, entries.length)) {
    return null;
  }

  return (
    <Card title={COPY.overview.readinessCard}>
      <div data-testid="overview-readiness">
        {chartModel === null ? (
          <p className={MUTED_CLASS}>{COPY.overview.readinessEmpty}</p>
        ) : (
          <MiniBarChart
            title={COPY.overview.readinessCard}
            headingLevel="none"
            summary={chartModel.summary}
            items={chartModel.items}
            bands={chartModel.bands}
            bandHeadings={{
              label: COPY.overview.readinessTable.date,
              secondary: COPY.overview.readinessTable.workout,
            }}
            edgeLabelsOnly="auto"
          />
        )}
      </div>
    </Card>
  );
}
