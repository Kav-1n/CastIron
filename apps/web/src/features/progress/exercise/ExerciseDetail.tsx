/** `/progress/exercise/$id` content: personal records, a metric-over-time chart and the exercise's sessions. */
import { useMemo } from 'react';
import { kgToLb, roundKg, roundLb } from '@castiron/core/units';
import { useSettings } from '@/db';
import { useExercise, useExerciseStats, type ExerciseRecord } from '@/features/training';
import { formatDistance, formatDuration, formatMass, formatNumber } from '@/lib/format';
import { Card } from '@/ui/Card';
import { ChartContainer } from '@/ui/ChartContainer';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { SegmentedControl, SegmentedControlRow } from '@/ui/RadioGroup';
import { DataTable } from '../DataTable';
import {
  DerivedGate,
  LINK_BUTTON_CLASS,
  MUTED_CLASS,
  RouterLink,
  STANDALONE_LINK_CLASS,
  TEXT_LINK_CLASS,
  useLocale,
  useToday,
} from '../chrome';
import { COPY } from '../copy';
import { shortDayLabel } from '../dates';
import {
  DEFAULT_EXERCISE_METRIC,
  DEFAULT_STRENGTH_RANGE,
  EXERCISE_METRICS,
  type ExerciseMetric,
  type StrengthRange,
} from '../search';
import { rangeStart } from '../strength/strengthView';
import type { ExerciseSession } from './sessions';
import { useExerciseSessions } from './useExerciseSessions';

const RANGE_OPTIONS = [
  { value: '3m', label: COPY.range.threeMonths },
  { value: '6m', label: COPY.range.sixMonths },
  { value: '1y', label: COPY.range.oneYear },
  { value: 'all', label: COPY.range.all },
] as const satisfies readonly { readonly value: StrengthRange; readonly label: string }[];

const METRIC_OPTIONS = EXERCISE_METRICS.map((value) => ({
  value,
  label: COPY.exercise.metrics[value],
}));

export interface ExerciseDetailProps {
  readonly id: string;
  readonly metric: ExerciseMetric | undefined;
  readonly range: StrengthRange | undefined;
  readonly onMetricChange: (metric: ExerciseMetric) => void;
  readonly onRangeChange: (range: StrengthRange) => void;
  /** Called with the exercise's name once known, so the page can title itself. */
}

export function ExerciseNotFound() {
  return (
    <EmptyState
      title={COPY.exercise.notFoundTitle}
      description={COPY.exercise.notFound}
      action={
        <RouterLink to="/progress" className={LINK_BUTTON_CLASS}>
          {COPY.exercise.back}
        </RouterLink>
      }
    />
  );
}

export function ExerciseDetail(props: ExerciseDetailProps) {
  const { exercise, loading, notFound } = useExercise(props.id);
  if (loading) return <LoadingSkeleton lines={4} label={COPY.loading} />;
  if (notFound || exercise === null) return <ExerciseNotFound />;
  return <ExerciseBody exercise={exercise} {...props} />;
}

function infoOf(exercise: ExerciseRecord) {
  return {
    equipment: exercise.equipment,
    loadType: exercise.loadType,
    bodyweightFraction: exercise.bodyweightFraction,
    unilateral: exercise.unilateral,
  };
}

const TIME_MODES = new Set(['time', 'distanceTime']);

function ExerciseBody({
  exercise,
  id,
  metric = DEFAULT_EXERCISE_METRIC,
  range = DEFAULT_STRENGTH_RANGE,
  onMetricChange,
  onRangeChange,
}: ExerciseDetailProps & { readonly exercise: ExerciseRecord }) {
  const info = useMemo(() => infoOf(exercise), [exercise]);
  const sessions = useExerciseSessions(id, info);
  const timed = TIME_MODES.has(exercise.trackingMode);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <RouterLink
          to={`/train/exercises/${encodeURIComponent(id)}`}
          className={STANDALONE_LINK_CLASS}
        >
          {COPY.exercise.info}
        </RouterLink>
      </div>
      <Records id={id} sessions={sessions ?? []} timed={timed} />
      {sessions === undefined ? (
        <LoadingSkeleton lines={4} label={COPY.loading} />
      ) : (
        // From lg up the chart takes the left column and the session table a 420px right column (Route 3).
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start">
          <MetricChart
            sessions={sessions}
            metric={metric}
            range={range}
            timed={timed}
            onMetricChange={onMetricChange}
            onRangeChange={onRangeChange}
          />
          <SessionsTable sessions={sessions} metric={metric} timed={timed} />
        </div>
      )}
      {!timed && sessions?.some((s) => s.bestE1rmKg !== null) ? (
        <p className={`${MUTED_CLASS} max-w-[var(--measure-prose)]`}>{COPY.exercise.footnote}</p>
      ) : null}
    </div>
  );
}

function Record({
  label,
  value,
  note,
}: {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
      <dt className="text-[length:var(--text-xs)] text-fg-muted">{label}</dt>
      <dd className="m-0 mt-0.5 text-[length:var(--text-lg)] font-semibold text-fg">
        {value}
        {note ? (
          <span className="ml-1 text-[length:var(--text-xs)] font-normal text-fg-muted">
            {note}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

function Records({
  id,
  sessions,
  timed,
}: {
  readonly id: string;
  readonly sessions: readonly ExerciseSession[];
  readonly timed: boolean;
}) {
  const settings = useSettings();
  const unit = settings.units.mass;
  const locale = useLocale();
  const statsState = useExerciseStats(id);
  const longestDuration = Math.max(0, ...sessions.map((s) => s.bestDurationSec ?? 0));
  const longestDistance = Math.max(0, ...sessions.map((s) => s.bestDistanceM ?? 0));
  // The unit the latest session was logged in (sessions are newest first), as the training history shows it.
  const distanceUnit = sessions.find((s) => s.distanceUnit !== null)?.distanceUnit ?? 'km';
  const timedEmpty = timed && longestDuration === 0 && longestDistance === 0;
  return (
    <Card title={COPY.exercise.prTitle} headingLevel={2}>
      <DerivedGate state={statsState} name={COPY.exercise.prTitle}>
        {(stats) => {
          const reps = (stats?.loadAtReps ?? [])
            .filter((entry) => entry.reps >= 1 && entry.reps <= 12)
            .sort((a, b) => a.reps - b.reps);
          return (
            <div className="flex flex-col gap-3">
              {timedEmpty ? (
                <p className={MUTED_CLASS} data-testid="exercise-records">
                  {COPY.exercise.sessionsEmpty}
                </p>
              ) : (
                <dl
                  className="m-0 grid grid-cols-1 gap-2 sm:grid-cols-3"
                  data-testid="exercise-records"
                >
                  {timed ? (
                    <>
                      {longestDuration > 0 ? (
                        <Record
                          label={COPY.exercise.bestDuration}
                          value={formatDuration(longestDuration, 'countdown')}
                        />
                      ) : null}
                      {longestDistance > 0 ? (
                        <Record
                          label={COPY.exercise.bestDistance}
                          value={formatDistance(longestDistance, distanceUnit, locale)}
                        />
                      ) : null}
                    </>
                  ) : (
                    <>
                      <Record
                        label={COPY.exercise.bestE1rm}
                        note={COPY.exercise.est}
                        value={
                          stats?.maxE1rmKg != null
                            ? formatMass(stats.maxE1rmKg, unit, { precision: 'e1rm', locale })
                            : '—'
                        }
                      />
                      <Record
                        label={COPY.exercise.heaviest}
                        value={
                          stats?.maxLoadKg != null
                            ? formatMass(stats.maxLoadKg, unit, { precision: 'load', locale })
                            : '—'
                        }
                      />
                      <Record
                        label={COPY.exercise.bestVolume}
                        value={
                          stats?.maxSetVolumeKg != null
                            ? formatMass(stats.maxSetVolumeKg, unit, { precision: 'load', locale })
                            : '—'
                        }
                      />
                    </>
                  )}
                </dl>
              )}
              {!timed ? (
                <details
                  className="rounded-[var(--radius-md)] border border-line-subtle"
                  data-testid="rep-maxes"
                >
                  <summary
                    className={`flex min-h-[44px] cursor-pointer items-center px-3 ${TEXT_LINK_CLASS} no-underline`}
                  >
                    {COPY.exercise.repMaxesToggle}
                  </summary>
                  <div className="px-3 pb-3">
                    {reps.length === 0 ? (
                      <p className={MUTED_CLASS}>{COPY.exercise.repMaxesEmpty}</p>
                    ) : (
                      <DataTable
                        label={COPY.exercise.repMaxes}
                        rows={reps}
                        rowKey={(row) => String(row.reps)}
                        columns={[
                          {
                            id: 'reps',
                            header: COPY.exercise.colReps,
                            cell: (row) => COPY.exercise.repLabel(row.reps),
                          },
                          {
                            id: 'load',
                            header: COPY.exercise.colLoad,
                            numeric: true,
                            cell: (row) =>
                              formatMass(row.loadKg, unit, { precision: 'load', locale }),
                          },
                        ]}
                      />
                    )}
                  </div>
                </details>
              ) : null}
            </div>
          );
        }}
      </DerivedGate>
    </Card>
  );
}

/** A mass as the table shows it: core's display rounding (0.5 kg or 1 lb), whole units for volume. */
function displayMass(kg: number, unit: 'kg' | 'lb', metric: ExerciseMetric): number {
  const value = unit === 'lb' ? kgToLb(kg) : kg;
  if (metric === 'volume') return Math.round(value);
  return unit === 'lb' ? roundLb(value) : roundKg(value);
}

function metricValue(session: ExerciseSession, metric: ExerciseMetric): number | null {
  switch (metric) {
    case 'e1rm':
      return session.bestE1rmKg;
    case 'topSet':
      return session.topSetKg;
    case 'volume':
      return session.volumeKg;
  }
}

function MetricChart({
  sessions,
  metric,
  range,
  timed,
  onMetricChange,
  onRangeChange,
}: {
  readonly sessions: readonly ExerciseSession[];
  readonly metric: ExerciseMetric;
  readonly range: StrengthRange;
  readonly timed: boolean;
  readonly onMetricChange: (metric: ExerciseMetric) => void;
  readonly onRangeChange: (range: StrengthRange) => void;
}) {
  const settings = useSettings();
  const unit = settings.units.mass;
  const locale = useLocale();
  const today = useToday();
  const metricName = timed ? COPY.exercise.bestDuration : COPY.exercise.metrics[metric];
  const chart = useMemo(() => {
    const from = rangeStart(range, today);
    const shown = sessions.filter((s) => from === null || s.day >= from).reverse();
    // Short ticks ("Sep 14"; the year only for a past year) so the axis labels never run together (Q3-3-12).
    const labels = shown.map((s) => shortDayLabel(s.day, today, locale));
    const values = shown.map((s) => {
      if (timed)
        return s.bestDurationSec === null ? null : Math.round((s.bestDurationSec / 60) * 10) / 10;
      const raw = metricValue(s, metric);
      return raw === null ? null : displayMass(raw, unit, metric);
    });
    const known = values.filter((v): v is number => v !== null);
    const format = (v: number): string =>
      `${formatNumber(v, { maximumFractionDigits: 1, locale })} ${timed ? COPY.exercise.durationUnit : unit}`;
    const summary =
      known.length === 0
        ? COPY.exercise.metricUnavailable
        : known.length === 1
          ? COPY.exercise.chartSummaryOne(metricName, format(known[0] ?? 0))
          : COPY.exercise.chartSummary(
              metricName,
              format(known[0] ?? 0),
              format(known[known.length - 1] ?? 0),
              known.length,
            );
    return { labels, values, summary, count: known.length };
  }, [sessions, range, today, locale, timed, metric, unit, metricName]);
  return (
    <div className="flex flex-col gap-3">
      {timed ? null : (
        <SegmentedControlRow>
          <SegmentedControl<ExerciseMetric>
            aria-label={COPY.exercise.metricLabel}
            options={METRIC_OPTIONS}
            value={metric}
            onChange={onMetricChange}
          />
        </SegmentedControlRow>
      )}
      <ChartContainer<StrengthRange>
        title={COPY.exercise.chartTitle(metricName)}
        summary={chart.summary}
        labels={chart.labels}
        series={[
          {
            id: metric,
            label: metricName,
            unit: timed ? COPY.exercise.durationUnit : unit,
            values: chart.values,
            pointsOnly: chart.count < 2,
          },
        ]}
        isEstimate={metric === 'e1rm' && !timed}
        rangeOptions={RANGE_OPTIONS}
        range={range}
        onRangeChange={onRangeChange}
        emptyMessage={
          sessions.length === 0 ? COPY.exercise.chartEmpty : COPY.exercise.metricUnavailable
        }
      />
      {chart.count === 1 ? <p className={MUTED_CLASS}>{COPY.exercise.oneSession}</p> : null}
    </div>
  );
}

function SessionsTable({
  sessions,
  metric,
  timed,
}: {
  readonly sessions: readonly ExerciseSession[];
  readonly metric: ExerciseMetric;
  readonly timed: boolean;
}) {
  const settings = useSettings();
  const unit = settings.units.mass;
  const locale = useLocale();
  const today = useToday();
  if (sessions.length === 0) {
    return (
      <Card title={COPY.exercise.sessionsTitle} headingLevel={2}>
        <p className={MUTED_CLASS}>{COPY.exercise.sessionsEmpty}</p>
      </Card>
    );
  }
  const best = (s: ExerciseSession): string => {
    if (timed)
      return s.bestDurationSec === null ? '—' : formatDuration(s.bestDurationSec, 'countdown');
    const kg = metric === 'topSet' ? s.topSetKg : s.bestE1rmKg;
    return kg === null
      ? '—'
      : formatMass(kg, unit, { precision: metric === 'topSet' ? 'load' : 'e1rm', locale });
  };
  return (
    <Card title={COPY.exercise.sessionsTitle} headingLevel={2}>
      <DataTable
        label={COPY.exercise.sessionsTitle}
        maxHeight="24rem"
        rows={sessions}
        rowKey={(row) => row.workoutId}
        columns={[
          {
            id: 'date',
            header: COPY.exercise.colDate,
            // content.md §2: "Nov 30" within this year, "Nov 30, 2025" otherwise (as on the chart above).
            cell: (row) => shortDayLabel(row.day, today, locale),
          },
          {
            id: 'workout',
            header: COPY.exercise.colWorkout,
            cell: (row) => (
              <RouterLink
                to={`/train/workout/${encodeURIComponent(row.workoutId)}`}
                aria-label={COPY.exercise.openWorkout(row.workoutName)}
                className={TEXT_LINK_CLASS}
              >
                {row.workoutName}
              </RouterLink>
            ),
          },
          {
            id: 'sets',
            header: COPY.exercise.colSets,
            numeric: true,
            cell: (row) => String(row.sets),
          },
          {
            id: 'best',
            header: timed
              ? COPY.exercise.colBestTime
              : metric === 'topSet'
                ? COPY.exercise.colTopSet
                : COPY.exercise.colBest,
            numeric: true,
            cell: best,
          },
          {
            id: 'volume',
            header: COPY.exercise.colVolume,
            numeric: true,
            className: 'hidden sm:table-cell',
            cell: (row) =>
              row.volumeKg === null
                ? '—'
                : formatMass(row.volumeKg, unit, { precision: 'load', locale }),
          },
        ]}
      />
    </Card>
  );
}
