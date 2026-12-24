/**
 * The Today card `progress-summary`: the latest Strength Score, this week's hard-set volume, and
 * a 7-day working-set bar chart (TD-4 on CH-1's `MiniBarChart`), with a link to `/progress`.
 * Lazy chunk; `TodayCardEntry.tsx` is its eager wrapper so `MiniBarChart` stays out of the initial
 * route. Both figures and bars stay visible in Numbers-light (neither is energy or body weight).
 */
import { useMemo } from 'react';
import { startOfWeek } from '@/lib/dates';
import { useTodayCardReady } from '@/lib/quietLazy';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { MiniBarChart } from '@/ui/MiniBarChart';
import { useStrengthHistory, useWeeklyVolume } from './derived';
import {
  CardBoundary,
  CardError,
  LINK_BUTTON_CLASS,
  MUTED_CLASS,
  RouterLink,
  useCardRetry,
  useLocale,
  useToday,
} from './chrome';
import { COPY } from './copy';
import { scoreSummary } from './strength/strengthView';
import { buildWeekTrainingBars, WEEK_TRAINING_COPY } from './today/weekTrainingBars';
import { totalSets, volumeSummary, weekRows } from './volume/volumeView';

function TodayCardBody() {
  const strength = useStrengthHistory();
  const volume = useWeeklyVolume();
  const today = useToday();
  const locale = useLocale();
  const retry = useCardRetry();
  useTodayCardReady(
    [strength.status, volume.status].every((status) => status === 'fresh' || status === 'error'),
  );

  const weekModel = useMemo(
    () =>
      volume.value !== undefined
        ? buildWeekTrainingBars({
            volume: volume.value,
            today,
            ...(locale ? { locale } : {}),
          })
        : null,
    [volume.value, today, locale],
  );

  if (
    (strength.value === undefined && strength.status === 'error') ||
    (volume.value === undefined && volume.status === 'error')
  ) {
    return <CardError name={COPY.todayCardTitle} onRetry={retry} />;
  }

  const latest = strength.value?.latest ?? null;
  const strengthLine = latest && latest.overall !== null ? scoreSummary(latest) : null;
  let volumeLine: string | null = null;
  if (volume.value !== undefined) {
    const rows = weekRows(volume.value, startOfWeek(today, volume.value.weekStart));
    if (totalSets(rows) > 0) volumeLine = volumeSummary(rows, locale);
  }
  const loading = strength.value === undefined || volume.value === undefined;

  return (
    <Card title={COPY.todayCardTitle} headingLevel={2}>
      <div data-testid="today-progress" className="flex flex-col gap-3">
        {loading ? (
          <LoadingSkeleton className="h-[192px] w-full" label={COPY.loading} />
        ) : (
          <>
            {strengthLine !== null || volumeLine !== null ? (
              <div className="flex flex-col gap-1">
                {strengthLine !== null ? (
                  <p className="m-0 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] tabular-nums text-fg">
                    {COPY.today.strength(strengthLine)}
                  </p>
                ) : null}
                {volumeLine !== null ? (
                  <p className="m-0 text-[length:var(--text-sm)] tabular-nums text-fg-muted">
                    {COPY.today.volume(volumeLine)}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className={MUTED_CLASS}>{COPY.today.empty}</p>
            )}

            {weekModel !== null ? (
              <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
                <span className="mb-1 block text-[length:var(--text-2xs)] font-bold uppercase tracking-[var(--tracking-caps)] text-fg-tertiary">
                  {WEEK_TRAINING_COPY.sectionLabel}
                </span>
                <MiniBarChart
                  title={WEEK_TRAINING_COPY.chartTitle}
                  headingLevel="none"
                  summary={weekModel.summary}
                  bars={weekModel.bars}
                  formatValue={(v) => WEEK_TRAINING_COPY.formatSets(v, locale)}
                  columns={{
                    label: WEEK_TRAINING_COPY.dayColumn,
                    value: WEEK_TRAINING_COPY.setsColumn,
                  }}
                  tone="chart-1"
                  plotHeight={44}
                  compact
                  testId="today-week-training-bars"
                />
              </div>
            ) : null}
          </>
        )}
        <div>
          <RouterLink to="/progress" className={LINK_BUTTON_CLASS}>
            {COPY.today.open}
          </RouterLink>
        </div>
      </div>
    </Card>
  );
}

export default function TodayCard() {
  return (
    <CardBoundary name={COPY.todayCardTitle}>
      <TodayCardBody />
    </CardBoundary>
  );
}
