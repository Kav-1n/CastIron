/**
 * The 7-day nutrition card on `/progress`. Shows days logged and average protein; never energy figures. It counts
 * the same days as `/progress/nutrition` (`trendWindow`): an unfinished today is left out, and the card says so.
 */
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
import { computeTrend, trendDays, trendWindow } from '../nutrition/trendData';

interface CardBody {
  /** The days-logged line, or `null` below `MIN_LOGGED_DAYS` (the detail screen shows its empty state then). */
  readonly line: string | null;
  readonly todayLeftOut: boolean;
}

export function NutritionCard() {
  const today = useToday();
  const locale = useLocale();
  const from = addDays(today, -6);
  const daily = useNutritionDaily(from, today);
  const targets = useLiveQuery(() => getTargetsRange(from, today), [from, today]);
  const body = useMemo(
    () =>
      (days: Parameters<typeof trendDays>[0]): CardBody => {
        const span = trendWindow(days, today, 7);
        const trend = computeTrend(
          span.lastDay,
          trendDays(span.days, targets ?? []),
          span.windowDays,
        );
        if (trend === null || trend.daysLogged < MIN_LOGGED_DAYS)
          return { line: null, todayLeftOut: span.todayLeftOut };
        const protein = trend.nutrients['proteinG']?.averageIntake ?? null;
        const line = COPY.overview.nutritionLine(
          trend.daysLogged,
          span.windowDays,
          protein === null ? null : formatMacro(protein, { locale }),
        );
        return { line, todayLeftOut: span.todayLeftOut };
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
            const { line, todayLeftOut } = body(days);
            return (
              <>
                {line === null ? (
                  <p className={MUTED_CLASS}>{COPY.overview.nutritionEmpty}</p>
                ) : (
                  <p className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">{line}</p>
                )}
                {todayLeftOut ? (
                  <p className={`${MUTED_CLASS} mt-1`} data-testid="overview-nutrition-today">
                    {COPY.nutrition.todayCounts}
                  </p>
                ) : null}
              </>
            );
          }}
        </DerivedGate>
      </div>
    </Card>
  );
}
