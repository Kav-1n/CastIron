/** The weekly volume card on `/progress`: this week's hard sets and how many muscles sit in the 6–20 band. */
import { Card } from '@/ui/Card';
import { startOfWeek } from '@/lib/dates';
import { useWeeklyVolume } from '../derived';
import {
  DerivedGate,
  MUTED_CLASS,
  RouterLink,
  STANDALONE_LINK_CLASS,
  useLocale,
  useToday,
} from '../chrome';
import { COPY } from '../copy';
import { totalSets, volumeSummary, weekRows } from '../volume/volumeView';

export function VolumeCard() {
  const state = useWeeklyVolume();
  const today = useToday();
  const locale = useLocale();
  return (
    <Card
      title={COPY.overview.volumeCard}
      footer={
        <RouterLink to="/progress/volume" className={STANDALONE_LINK_CLASS}>
          {COPY.seeDetails}
        </RouterLink>
      }
    >
      <div data-testid="overview-volume">
        <DerivedGate state={state} name={COPY.overview.volumeCard}>
          {(value) => {
            const rows = weekRows(value, startOfWeek(today, value.weekStart));
            if (!(totalSets(rows) > 0))
              return <p className={MUTED_CLASS}>{COPY.overview.volumeEmpty}</p>;
            return (
              <p className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
                {volumeSummary(rows, locale)}
              </p>
            );
          }}
        </DerivedGate>
      </div>
    </Card>
  );
}
