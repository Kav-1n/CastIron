import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useSettings } from '@/db';
import { Card } from '@/ui/Card';
import { LINK_BUTTON_CLASS, RouterLink } from './chrome';
import { useWeightTrend } from './data';
import { deviceLocale } from './locale';
import { trendSummary } from './text';

/**
 * Today card `body.weightTrend`: the latest trend weight and the 7-day change, with a link to log a weigh-in.
 * It renders nothing while Numbers-light is on, because every figure on it is a weight.
 */
export default function TodayWeightCard() {
  const settings = useSettings();
  const trend = useWeightTrend();
  const locale = useMemo(() => deviceLocale(), []);
  if (settings.wellbeing.numbersLight) return null;
  const unit = settings.units.mass;

  return (
    <Card title="Weight trend" headingLevel={2}>
      {trend === undefined ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">Loading your weight trend</p>
      ) : trend.latest ? (
        <p
          className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
          data-testid="today-trend"
        >
          {trendSummary(trend.latest, trend.weeklyRateKg, unit, locale)}
        </p>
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
    </Card>
  );
}
