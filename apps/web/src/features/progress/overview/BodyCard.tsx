/**
 * The body-trends card on `/progress` (PR-5): the smoothed weight trend with the raw weigh-ins as points, the signed
 * weekly rate, and the latest non-weight measurement. It draws no projection (WB-1) and is not rendered at all in
 * Numbers-light (it is all body weight). The chart's own data-table toggle gives the numbers as a table.
 */
import { useMemo } from 'react';
import { kgToLb } from '@castiron/core/units';
import { useByDayRange, useSettings } from '@/db';
import { useWeightTrend } from '@/features/body';
import { useNumbersLight } from '@/features/targets';
import { addDays, dateFromDay } from '@/lib/dates';
import { MINUS_SIGN, formatNumber } from '@/lib/format';
import { Card } from '@/ui/Card';
import { ChartContainer, type ChartSeries } from '@/ui/ChartContainer';
import { LoadingSkeleton } from '@/ui/Feedback';
import { MUTED_CLASS, RouterLink, STANDALONE_LINK_CLASS, useLocale, useToday } from '../chrome';
import { COPY } from '../copy';

const WINDOW_DAYS = 90;
const MEASURE_WINDOW_DAYS = 365;

/** The Overview shows the body card only when Numbers-light is off. */
export function BodyCard() {
  const numbersLight = useNumbersLight();
  if (numbersLight) return null;
  return <BodyCardContent />;
}

function BodyCardContent() {
  const today = useToday();
  const locale = useLocale();
  const unit = useSettings().units.mass;
  const trend = useWeightTrend();
  const from = addDays(today, -WINDOW_DAYS);
  const rows = useByDayRange('bodyMetrics', addDays(today, -MEASURE_WINDOW_DAYS), today);

  const chart = useMemo(() => {
    if (trend === undefined) return null;
    const convert = (kg: number) => Math.round((unit === 'lb' ? kgToLb(kg) : kg) * 10) / 10;
    const points = trend.points.filter((p) => p.day >= from);
    const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
    const series: ChartSeries[] = [
      {
        id: 'trend',
        label: COPY.overview.bodyTrend,
        unit,
        values: points.map((p) => convert(p.trendKg)),
      },
      {
        id: 'weight',
        label: COPY.overview.bodyWeight,
        unit,
        values: points.map((p) => convert(p.weightKg)),
        pointsOnly: true,
      },
    ];
    // The newest trend value, even when the last weigh-in is older than the chart window.
    const latest = trend.points.at(-1);
    const rate = trend.weeklyRateKg;
    let rateText: string | null = null;
    if (rate !== null) {
      const amount = Math.round(Math.abs(unit === 'lb' ? kgToLb(rate) : rate) * 100) / 100;
      const sign = amount === 0 ? '' : rate < 0 ? MINUS_SIGN : '+';
      rateText = COPY.overview.bodyRate(
        sign,
        formatNumber(amount, { minimumFractionDigits: 2, maximumFractionDigits: 2, locale }),
        unit,
      );
    }
    const summary =
      latest === undefined
        ? COPY.overview.bodyEmpty
        : COPY.overview.bodySummary(
            `${formatNumber(convert(latest.trendKg), { minimumFractionDigits: 1, maximumFractionDigits: 1, locale })} ${unit}`,
            rateText,
          );
    return {
      labels: points.map((p) => fmt.format(dateFromDay(p.day))),
      series,
      summary,
      hasPoints: points.length > 0,
    };
  }, [trend, unit, from, locale]);

  const latestMeasure = useMemo(() => {
    const candidates = (rows ?? []).filter((row) => row.kind !== 'weight' && !row.deleted);
    let best: (typeof candidates)[number] | undefined;
    for (const row of candidates) {
      if (
        best === undefined ||
        row.day > best.day ||
        (row.day === best.day && row.loggedAt > best.loggedAt)
      )
        best = row;
    }
    if (best === undefined || best.kind === 'weight') return null;
    const value = formatNumber(best.measure.value, { maximumFractionDigits: 1, locale });
    const unitText = best.kind === 'bodyFat' ? '%' : ` ${best.measure.unit}`;
    const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
      dateFromDay(best.day),
    );
    return COPY.overview.bodyLatestMeasure(COPY.body.kinds[best.kind], `${value}${unitText}`, date);
  }, [rows, locale]);

  return (
    <Card
      title={COPY.overview.bodyCard}
      footer={
        <RouterLink to="/body" className={STANDALONE_LINK_CLASS}>
          {COPY.overview.bodyLink}
        </RouterLink>
      }
    >
      <div data-testid="overview-body" className="flex flex-col gap-3">
        {chart === null ? (
          <LoadingSkeleton lines={3} label={`${COPY.loading}: ${COPY.overview.bodyCard}`} />
        ) : (
          <>
            {chart.hasPoints ? (
              // The chart states the trend sentence once, as its own text summary.
              <ChartContainer
                title={COPY.overview.bodyChartTitle}
                summary={chart.summary}
                labels={chart.labels}
                series={chart.series}
                height={180}
              />
            ) : (
              <p
                className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                data-testid="body-trend-summary"
              >
                {chart.summary}
              </p>
            )}
          </>
        )}
        {latestMeasure === null ? null : <p className={MUTED_CLASS}>{latestMeasure}</p>}
      </div>
    </Card>
  );
}
