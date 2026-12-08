/** The Strength Score card on `/progress`: the latest weekly score, its level or "Building", and a link to the detail. */
import { Card } from '@/ui/Card';
import { useStrengthHistory } from '../derived';
import { DerivedGate, MUTED_CLASS, RouterLink, STANDALONE_LINK_CLASS } from '../chrome';
import { COPY } from '../copy';
import { scoreSummary } from '../strength/strengthView';
import type { StrengthLatest } from '../strength/strengthHistory';

function gapText(latest: StrengthLatest | null): string {
  if (latest?.gap === 'noWeighIn') return COPY.strength.noWeighIn;
  if (latest?.gap === 'noSex') return COPY.strength.noSex;
  return COPY.overview.strengthEmpty;
}

export function StrengthCard() {
  const state = useStrengthHistory();
  return (
    <Card
      title={COPY.overview.strengthCard}
      footer={
        <RouterLink to="/progress/strength" className={STANDALONE_LINK_CLASS}>
          {COPY.seeDetails}
        </RouterLink>
      }
    >
      <div data-testid="overview-strength" className="flex flex-col gap-2">
        <DerivedGate state={state} name={COPY.overview.strengthCard}>
          {(value) => {
            const latest = value.latest;
            const summary = latest && latest.overall !== null ? scoreSummary(latest) : null;
            if (summary === null) return <p className={MUTED_CLASS}>{gapText(latest)}</p>;
            return (
              <>
                <p className="m-0 text-[length:var(--text-2xl)] font-bold tabular-nums text-fg">
                  {summary}
                </p>
                {latest && !latest.complete ? (
                  <p className={MUTED_CLASS}>{COPY.strength.buildingHint}</p>
                ) : null}
                <p className={MUTED_CLASS}>{COPY.estimateBadge}</p>
              </>
            );
          }}
        </DerivedGate>
      </div>
    </Card>
  );
}
