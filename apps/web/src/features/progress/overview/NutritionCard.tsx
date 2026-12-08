/** The 7-day nutrition card on `/progress`. Shows days logged and average protein; never energy figures. */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getTargetsRange, useNutritionDaily } from '@/db';
import { addDays } from '@/lib/dates';
import { formatMacro } from '@/lib/format';
import { Card } from '@/ui/Card';
import {
  DerivedGate,
  MUTED_CLASS,
  RouterLink,
  STANDALONE_LINK_CLASS,
  useLocale,
  useToday,
} from '../chrome';
import { COPY } from '../copy';
import { MIN_LOGGED_DAYS } from '../nutrition/NutritionDetail';
import { computeTrend, trendDays } from '../nutrition/trendData';

export function NutritionCard() {
  const today = useToday();
  const locale = useLocale();
  const from = addDays(today, -6);
  const daily = useNutritionDaily(from, today);
  const targets = useLiveQuery(() => getTargetsRange(from, today), [from, today]);
  const body = useMemo(
    () => (days: Parameters<typeof trendDays>[0]) => {
      const trend = computeTrend(today, trendDays(days, targets ?? []), 7);
      if (trend === null || trend.daysLogged < MIN_LOGGED_DAYS) return null;
      const protein = trend.nutrients['proteinG']?.averageIntake ?? null;
      return COPY.overview.nutritionLine(
        trend.daysLogged,
        protein === null ? null : formatMacro(protein, { locale }),
      );
    },
    [today, targets, locale],
  );
  return (
    <Card
      title={COPY.overview.nutritionCard}
      footer={
        <RouterLink to="/progress/nutrition" className={STANDALONE_LINK_CLASS}>
          {COPY.seeDetails}
        </RouterLink>
      }
    >
      <div data-testid="overview-nutrition">
        <DerivedGate state={daily} name={COPY.overview.nutritionCard}>
          {(days) => {
            const line = body(days);
            return line === null ? (
              <p className={MUTED_CLASS}>{COPY.overview.nutritionEmpty}</p>
            ) : (
              <p className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">{line}</p>
            );
          }}
        </DerivedGate>
      </div>
    </Card>
  );
}
