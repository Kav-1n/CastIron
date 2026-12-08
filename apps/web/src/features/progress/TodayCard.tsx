/**
 * The Today card `progress-summary`: the latest Strength Score and this week's volume in two lines, with a link to
 * `/progress`. Lazy chunk; `TodayCardEntry.tsx` is its eager wrapper. Both figures are kept in Numbers-light (neither
 * is energy or body weight).
 */
import { startOfWeek } from '@/lib/dates';
import { Card } from '@/ui/Card';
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
import { totalSets, volumeSummary, weekRows } from './volume/volumeView';

function TodayCardBody() {
  const strength = useStrengthHistory();
  const volume = useWeeklyVolume();
  const today = useToday();
  const locale = useLocale();
  const retry = useCardRetry();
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
        {strengthLine !== null || volumeLine !== null ? (
          <div className="flex flex-col gap-1">
            {strengthLine !== null ? (
              <p className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
                {COPY.today.strength(strengthLine)}
              </p>
            ) : null}
            {volumeLine !== null ? (
              <p className="m-0 text-[length:var(--text-base)] text-fg">
                {COPY.today.volume(volumeLine)}
              </p>
            ) : null}
          </div>
        ) : (
          <p className={MUTED_CLASS}>{loading ? COPY.loading : COPY.today.empty}</p>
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
