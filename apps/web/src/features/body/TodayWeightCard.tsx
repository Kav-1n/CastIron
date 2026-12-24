import { useId, useMemo, useState } from 'react';
import { Plus, Table as TableIcon } from 'lucide-react';
import { kgToLb } from '@castiron/core/units';
import { getBootSnapshot, useSettings, useSettingsRead } from '@/db';
import { addDays, dateFromDay, diffDays } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { useTodayCardReady } from '@/lib/quietLazy';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { ToggleButton } from '@/ui/ToggleButton';
import { LINK_BUTTON_CLASS, RouterLink } from './chrome';
import { useWeightTrendState, type TrendPoint } from './data';
import { deviceLocale } from './locale';
import { Sparkline } from './Sparkline';
import { trendSummary, weightText, type MassUnit } from './text';

const SPARKLINE_DAYS = 30;
const SPARKLINE_WIDTH = 224;
const SPARKLINE_HEIGHT = 44;

const TH_CLS = 'border-b border-line-subtle px-3 py-2 text-fg-muted';
const TD_CLS = 'px-3 py-2 tabular-nums text-fg-muted';

/** Points within the trailing 30-day window ending on the newest weigh-in. */
export function trendWindow30d(points: readonly TrendPoint[]): readonly TrendPoint[] {
  const latest = points.at(-1);
  if (!latest) return [];
  const cutoff = addDays(latest.day, -SPARKLINE_DAYS);
  return points.filter((point) => point.day >= cutoff);
}

/**
 * Plain-English 30-day trend summary for the sparkline's accessible name, e.g.
 * `"Trend 81.4 kg, down 0.6 kg in 30 days"`. Neutral on purpose (WB-1).
 */
export function trendSparklineSummary(
  windowPoints: readonly TrendPoint[],
  unit: MassUnit,
  locale?: string,
): string {
  const first = windowPoints[0];
  const latest = windowPoints.at(-1);
  if (!first || !latest || windowPoints.length < 2) return '';
  const base = `Trend ${weightText(latest.trendKg, unit, locale)}`;
  const deltaKg = latest.trendKg - first.trendKg;
  const amount = unit === 'lb' ? kgToLb(Math.abs(deltaKg)) : Math.abs(deltaKg);
  const rounded = Math.round(amount * 10) / 10;
  if (rounded === 0) return `${base}, no change in 30 days`;
  const shown = formatNumber(rounded, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    ...(locale ? { locale } : {}),
  });
  return `${base}, ${deltaKg < 0 ? 'down' : 'up'} ${shown} ${unit} in 30 days`;
}

function shortDate(day: string, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
    dateFromDay(day),
  );
}

/**
 * Today card `body.weightTrend`: the latest trend weight, the 7-day change, a 30-day trend sparkline (TD-4)
 * with a disclosed native data table (PR-6), and a link to log a weigh-in.
 * Renders nothing while Numbers-light is on (WB-2).
 */
export default function TodayWeightCard() {
  const settings = useSettings();
  const { trend: stored, status } = useWeightTrendState();
  // A first compute that failed shows as no weigh-ins.
  const trend = useMemo(
    () =>
      stored === undefined && status === 'error'
        ? { points: [], latest: undefined, weeklyRateKg: null }
        : stored,
    [stored, status],
  );
  const settingsRead = useSettingsRead();
  useTodayCardReady(
    settingsRead &&
      (settings.wellbeing.numbersLight || (trend !== undefined && status !== 'stale')),
  );
  const locale = useMemo(() => deviceLocale(), []);
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();

  const windowPoints = useMemo(() => (trend ? trendWindow30d(trend.points) : []), [trend]);

  if (settings.wellbeing.numbersLight) return null;
  const unit = settings.units.mass;

  const sparkValues = windowPoints.map((point) =>
    unit === 'lb' ? kgToLb(point.trendKg) : point.trendKg,
  );
  const firstDay = windowPoints[0]?.day;
  const sparkDays = firstDay
    ? windowPoints.map((point) => diffDays(firstDay, point.day))
    : undefined;
  const sparkSummary = trendSparklineSummary(windowPoints, unit, locale);
  const hasSparkline = windowPoints.length >= 2;

  const headerAction = (
    <RouterLink
      to="/body"
      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover"
    >
      Body
    </RouterLink>
  );

  return (
    <Card title="Weight trend" headingLevel={2} headerAction={headerAction}>
      <div className="flex flex-col gap-3">
        {trend === undefined ? (
          <LoadingSkeleton
            className={getBootSnapshot().hasSyncedRecords ? 'h-[224px] w-full' : 'h-[48px] w-full'}
            label="Loading your weight trend"
          />
        ) : trend.latest ? (
          <>
            <div className="flex flex-col gap-0.5">
              <span className="text-[length:var(--text-2xs)] font-bold uppercase tracking-[var(--tracking-caps)] text-fg-tertiary">
                Current trend
              </span>
              <p className="m-0 text-[length:var(--text-xl)] font-bold tracking-[var(--tracking-tight)] tabular-nums text-fg">
                {weightText(trend.latest.trendKg, unit, locale)}
              </p>
              <p
                className="m-0 text-[length:var(--text-sm)] tabular-nums text-fg-muted"
                data-testid="today-trend"
              >
                {trendSummary(trend.latest, trend.weeklyRateKg, unit, locale)}
              </p>
            </div>

            {hasSparkline ? (
              <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[length:var(--text-2xs)] font-bold uppercase tracking-[var(--tracking-caps)] text-fg-tertiary">
                    30-day trend
                  </span>
                  <ToggleButton
                    isSelected={showTable}
                    onChange={setShowTable}
                    {...(showTable ? { 'aria-controls': tableId } : {})}
                    className="shrink-0 text-[length:var(--text-xs)]"
                  >
                    <TableIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Data table</span>
                  </ToggleButton>
                </div>

                <Sparkline
                  values={sparkValues}
                  {...(sparkDays ? { xValues: sparkDays } : {})}
                  label={sparkSummary}
                  width={SPARKLINE_WIDTH}
                  height={SPARKLINE_HEIGHT}
                  maxPoints={SPARKLINE_DAYS + 1}
                  showEndDot
                  className="block max-w-full text-[var(--chart-1)]"
                />

                <p
                  aria-hidden="true"
                  className="m-0 text-[length:var(--text-xs)] tabular-nums text-fg-muted"
                >
                  {sparkSummary}
                </p>

                {showTable ? (
                  <div
                    id={tableId}
                    className="relative overflow-x-auto rounded-[var(--radius-sm)] border border-line-subtle bg-surface-raised"
                  >
                    <table className="w-full border-collapse text-left text-[length:var(--text-sm)]">
                      <caption className="sr-only">Weight trend data table</caption>
                      <thead className="bg-surface-sunken text-[length:var(--text-xs)] font-semibold text-fg-muted">
                        <tr>
                          <th scope="col" className={TH_CLS}>
                            Date
                          </th>
                          <th scope="col" className={`${TH_CLS} text-right`}>
                            Trend
                          </th>
                          <th scope="col" className={`${TH_CLS} text-right`}>
                            Weight
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {windowPoints.map((point) => (
                          <tr
                            key={point.day}
                            className="border-b border-line-subtle last:border-b-0 odd:bg-surface-raised even:bg-surface-canvas"
                          >
                            <th scope="row" className="px-3 py-2 text-left font-medium text-fg">
                              {shortDate(point.day, locale)}
                            </th>
                            <td className={`${TD_CLS} text-right`}>
                              {weightText(point.trendKg, unit, locale)}
                            </td>
                            <td className={`${TD_CLS} text-right`}>
                              {weightText(point.weightKg, unit, locale)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                Log another weigh-in to plot your 30-day trend.
              </p>
            )}
          </>
        ) : (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Log a weigh-in and Castiron will draw your trend here.
          </p>
        )}

        <div>
          <RouterLink to="/body?sheet=weight" className={LINK_BUTTON_CLASS}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log weigh-in
          </RouterLink>
        </div>
      </div>
    </Card>
  );
}
