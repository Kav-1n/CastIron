/** `/progress/nutrition` content: calories and macros over 7, 30 or 90 days, adaptive expenditure and micronutrients. */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ageInYears } from '@castiron/core/nutrition';
import { kcalToKj } from '@castiron/core/units';
import { getTargetsRange, useNutritionDaily, useSettings } from '@/db';
import { useNumbersLight, useTdee } from '@/features/targets';
import { addDays, dateFromDay, type Day } from '@/lib/dates';
import {
  formatEnergy,
  formatMacro,
  formatNumber,
  formatUncertainty,
  formatVolume,
} from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Card } from '@/ui/Card';
import { ChartContainer } from '@/ui/ChartContainer';
import { EmptyState } from '@/ui/Feedback';
import { SegmentedControl } from '@/ui/RadioGroup';
import { DataTable } from '../DataTable';
import {
  CardBoundary,
  DerivedGate,
  MUTED_CLASS,
  RouterLink,
  LINK_BUTTON_CLASS,
  useLocale,
  useToday,
} from '../chrome';
import { COPY } from '../copy';
import { NUTRITION_RANGES, type NutritionRange } from '../search';
import { describeExpenditure, type ExpenditureView } from './expenditureView';
import {
  averageWaterMl,
  chartColumns,
  computeTrend,
  microRows,
  trendDays,
  trendWindow,
  type MicroKey,
  type MicroRow,
  type NutritionTrend,
} from './trendData';

const RANGE_OPTIONS = NUTRITION_RANGES.map((value) => ({
  value: String(value),
  label: value === 7 ? COPY.range.days7 : value === 30 ? COPY.range.days30 : COPY.range.days90,
}));

/** Fewer logged days than this and the trend screen shows its empty state. */
export const MIN_LOGGED_DAYS = 3;

export interface NutritionDetailProps {
  readonly range: NutritionRange;
  readonly onRangeChange: (range: NutritionRange) => void;
}

export function NutritionDetail({ range, onRangeChange }: NutritionDetailProps) {
  const today = useToday();
  const numbersLight = useNumbersLight();
  const from = addDays(today, 1 - range);
  const daily = useNutritionDaily(from, today);
  const targets = useLiveQuery(() => getTargetsRange(from, today), [from, today]);
  return (
    <div className="flex flex-col gap-5">
      {/* The control re-checks its layout with a ResizeObserver on its parent. This wrapper keeps that parent one
          row tall: on the page column, any late growth of the page during a frame raised WebKit's "ResizeObserver
          loop completed with undelivered notifications" (FIX-RO-LOOP). flex-col keeps the control's layout as it was. */}
      <div className="flex flex-col">
        <SegmentedControl
          aria-label={COPY.nutrition.rangeLabel}
          options={RANGE_OPTIONS}
          value={String(range)}
          onChange={(value) => {
            const next = NUTRITION_RANGES.find((r) => String(r) === value);
            if (next !== undefined) onRangeChange(next);
          }}
        />
      </div>
      <DerivedGate state={daily} name={COPY.nav.nutrition}>
        {(days) => (
          <NutritionBody
            today={today}
            range={range}
            days={days}
            targets={targets ?? []}
            numbersLight={numbersLight}
          />
        )}
      </DerivedGate>
      <ExpenditureCard today={today} numbersLight={numbersLight} />
    </div>
  );
}

function NutritionBody({
  today,
  range,
  days,
  targets,
  numbersLight,
}: {
  readonly today: Day;
  readonly range: NutritionRange;
  readonly days: Parameters<typeof trendDays>[0];
  readonly targets: Parameters<typeof trendDays>[1];
  readonly numbersLight: boolean;
}) {
  const locale = useLocale();
  const settings = useSettings();
  // An unfinished today is left out (Q3-3-30, `trendWindow`, shared with the overview card). Everything below
  // (charts, averages, the days-logged line, water and micronutrients) then uses the same days.
  const span = useMemo(() => trendWindow(days, today, range), [days, today, range]);
  const { days: usedDays, lastDay, windowDays, todayLeftOut } = span;
  const paired = useMemo(() => trendDays(usedDays, targets), [usedDays, targets]);
  const trend = useMemo(
    () => computeTrend(lastDay, paired, windowDays),
    [lastDay, paired, windowDays],
  );
  const columns = useMemo(() => chartColumns(paired), [paired]);
  const labels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
    return columns.days.map((day) => fmt.format(dateFromDay(day)));
  }, [columns.days, locale]);

  if (trend === null || trend.daysLogged < MIN_LOGGED_DAYS) {
    return (
      <EmptyState
        title={COPY.nutrition.emptyTitle}
        description={COPY.nutrition.empty}
        action={
          <div className="flex flex-col items-start gap-3">
            {todayLeftOut ? (
              <p className={MUTED_CLASS} data-testid="nutrition-today-counts">
                {COPY.nutrition.todayCounts}
              </p>
            ) : null}
            <RouterLink to="/food" className={LINK_BUTTON_CLASS}>
              {COPY.nutrition.logFood}
            </RouterLink>
          </div>
        }
      />
    );
  }

  const avg = (key: string): number | null => trend.nutrients[key]?.averageIntake ?? null;
  const energyUnit = settings.units.energy;
  const micro = microRows(trend, {
    ageYears:
      settings.profile.birthYearMonth === null
        ? null
        : ageInYears(settings.profile.birthYearMonth, today),
    equationSex: settings.profile.equationSex,
    lifeStage: settings.profile.lifeStage,
  });
  const protein = avg('proteinG');
  const carbs = avg('carbsG');
  const fat = avg('fatG');
  const fmtG = (value: number | null): string =>
    value === null ? COPY.nutrition.notRecorded : formatMacro(value, { locale });

  // Water lives on the day, not in its nutrients: average only the days that logged some (a day without is missing, not 0).
  const water = averageWaterMl(usedDays);
  const energyAverage = avg('energyKcal');
  const energyTarget = trend.nutrients['energyKcal']?.comparison?.averageTarget ?? null;

  return (
    <>
      <p className={MUTED_CLASS} data-testid="nutrition-days-logged">
        {COPY.nutrition.daysLogged(trend.daysLogged, windowDays)}
      </p>
      {todayLeftOut ? (
        <p className={MUTED_CLASS} data-testid="nutrition-today-left-out">
          {COPY.nutrition.todayLeftOut(numbersLight)}
        </p>
      ) : null}
      {numbersLight ? <Banner variant="wellbeing">{COPY.nutrition.numbersLightNote}</Banner> : null}
      {/* Two charts side by side from lg up (Route 5); the micronutrient table below stays full width. */}
      <div className={`grid grid-cols-1 gap-5 ${numbersLight ? '' : 'lg:grid-cols-2'}`}>
        {numbersLight ? null : (
          <ChartContainer
            title={COPY.nutrition.caloriesTitle}
            summary={COPY.nutrition.caloriesSummary(
              energyAverage === null ? '—' : formatEnergy(energyAverage, energyUnit, locale),
              energyTarget === null ? null : formatEnergy(energyTarget, energyUnit, locale),
            )}
            labels={labels}
            series={[
              {
                id: 'calories',
                label: COPY.nutrition.caloriesIntake,
                unit: energyUnit === 'kj' ? 'kJ' : 'kcal',
                values: columns.calories.map((v) =>
                  v === null || energyUnit !== 'kj' ? v : Math.round(kcalToKj(v)),
                ),
              },
              {
                id: 'target',
                label: COPY.nutrition.caloriesTarget,
                unit: energyUnit === 'kj' ? 'kJ' : 'kcal',
                values: columns.calorieTarget.map((v) =>
                  v === null || energyUnit !== 'kj' ? v : Math.round(kcalToKj(v)),
                ),
              },
            ]}
            emptyMessage={COPY.nutrition.chartEmpty}
          />
        )}
        <ChartContainer
          title={COPY.nutrition.macrosTitle}
          summary={COPY.nutrition.macrosSummary(fmtG(protein), fmtG(carbs), fmtG(fat))}
          labels={labels}
          series={[
            {
              id: 'protein',
              label: COPY.nutrition.macroProtein,
              unit: 'g',
              values: columns.protein,
            },
            { id: 'carbs', label: COPY.nutrition.macroCarbs, unit: 'g', values: columns.carbs },
            { id: 'fat', label: COPY.nutrition.macroFat, unit: 'g', values: columns.fat },
          ]}
          emptyMessage={COPY.nutrition.chartEmpty}
        />
      </div>
      <Card title={COPY.nutrition.averagesTitle} headingLevel={2}>
        <dl
          className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3"
          data-testid="nutrition-averages"
        >
          {numbersLight || energyAverage === null ? null : (
            <Average
              label={COPY.nutrition.energy}
              value={formatEnergy(energyAverage, energyUnit, locale)}
            />
          )}
          <Average label={COPY.nutrition.protein} value={fmtG(protein)} />
          <Average label={COPY.nutrition.carbs} value={fmtG(carbs)} />
          <Average label={COPY.nutrition.fat} value={fmtG(fat)} />
          <Average label={COPY.nutrition.fiber} value={fmtG(avg('fiberG'))} />
          <Average
            label={COPY.nutrition.water}
            value={
              water === null
                ? COPY.nutrition.notRecorded
                : formatVolume(water, settings.units.volume, locale)
            }
          />
        </dl>
        <p className={`${MUTED_CLASS} mt-2`}>{COPY.nutrition.perDay}</p>
      </Card>
      <Micronutrients
        rows={micro.rows}
        hasReferences={micro.hasReferences}
        trend={trend}
        locale={locale}
      />
    </>
  );
}

function Average({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[length:var(--text-xs)] text-fg-muted">{label}</dt>
      <dd className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">{value}</dd>
    </div>
  );
}

const MICRO_UNITS: Readonly<Record<MicroKey, string>> = {
  sodiumMg: 'mg',
  potassiumMg: 'mg',
  calciumMg: 'mg',
  ironMg: 'mg',
  vitaminDMcg: 'mcg',
  vitaminCMg: 'mg',
  cholesterolMg: 'mg',
  sugarsG: 'g',
  addedSugarsG: 'g',
  satFatG: 'g',
  transFatG: 'g',
};

/** Small-dose nutrients (iron, vitamins C and D) always read with one decimal, whatever their size. */
const ONE_DECIMAL: ReadonlySet<MicroKey> = new Set(['ironMg', 'vitaminCMg', 'vitaminDMcg']);

function Micronutrients({
  rows,
  hasReferences,
  trend,
  locale,
}: {
  readonly rows: readonly MicroRow[];
  readonly hasReferences: boolean;
  readonly trend: NutritionTrend;
  readonly locale: string;
}) {
  const amount = (key: MicroKey, value: number): string =>
    `${formatNumber(value, {
      ...(ONE_DECIMAL.has(key) ? { minimumFractionDigits: 1 } : {}),
      maximumFractionDigits: ONE_DECIMAL.has(key) || value < 10 ? 1 : 0,
      locale,
    })} ${MICRO_UNITS[key]}`;
  return (
    <Card title={COPY.nutrition.microTitle} headingLevel={2}>
      <div className="flex flex-col gap-3">
        <p className={MUTED_CLASS} data-testid="micro-basis">
          {COPY.nutrition.microBasis(trend.daysLogged)}
        </p>
        {hasReferences ? null : <p className={MUTED_CLASS}>{COPY.nutrition.microNoRefs}</p>}
        <DataTable
          label={COPY.nutrition.microTitle}
          rows={rows}
          rowKey={(row) => row.key}
          columns={[
            {
              id: 'nutrient',
              header: COPY.nutrition.microHeading.nutrient,
              cell: (row) => (
                <>
                  {COPY.nutrition.micro[row.key]}
                  <span
                    className="block text-[length:var(--text-xs)] font-normal text-fg-muted"
                    data-testid={`micro-basis-${row.key}`}
                  >
                    {COPY.nutrition.microRowBasis(row.knownDays, row.daysLogged)}
                  </span>
                </>
              ),
            },
            {
              id: 'average',
              header: COPY.nutrition.microHeading.average,
              numeric: true,
              // "2,796 mg" and "No data" never break over two lines (Q3-3-30).
              className: 'whitespace-nowrap',
              cell: (row) =>
                row.average === null ? COPY.nutrition.microNoData : amount(row.key, row.average),
            },
            {
              id: 'goal',
              header: COPY.nutrition.microHeading.goal,
              cell: (row) => {
                const parts: string[] = [];
                if (row.goal !== null)
                  parts.push(COPY.nutrition.microGoalAtLeast(amount(row.key, row.goal)));
                if (row.upper !== null)
                  parts.push(COPY.nutrition.microUpperAtMost(amount(row.key, row.upper)));
                const reference = parts.length === 0 ? '—' : parts.join(' · ');
                // Above the limit is a calm neutral note (never an alarm colour).
                return row.over ? (
                  <>
                    {reference}
                    <span
                      className="block font-medium text-nutrition-over-text"
                      data-testid={`micro-over-${row.key}`}
                    >
                      {COPY.nutrition.microOver}
                    </span>
                  </>
                ) : (
                  reference
                );
              },
            },
          ]}
        />
        <p className={MUTED_CLASS}>{COPY.nutrition.microFootnote}</p>
      </div>
    </Card>
  );
}

/** The card is omitted in Numbers-light, and its `useTdee` read never starts there. */
function ExpenditureCard({
  today,
  numbersLight,
}: {
  readonly today: Day;
  readonly numbersLight: boolean;
}) {
  if (numbersLight) return null;
  // Its own boundary: a failed `useTdee` compute (or a render error) shows this card's Retry and diagnostics link
  // while the charts above keep rendering, and Retry remounts only this card.
  return (
    <CardBoundary name={COPY.nutrition.expenditureTitle}>
      <ExpenditureLive today={today} />
    </CardBoundary>
  );
}

function ExpenditureLive({ today }: { readonly today: Day }) {
  const settings = useSettings();
  const tdee = useTdee(today);
  const locale = useLocale();
  const unit = settings.units.energy;
  const ageYears =
    settings.profile.birthYearMonth === null
      ? null
      : ageInYears(settings.profile.birthYearMonth, today);
  return (
    <Card title={COPY.nutrition.expenditureTitle} headingLevel={2}>
      <div className="flex flex-col gap-2" data-testid="adaptive-expenditure">
        <DerivedGate state={tdee} name={COPY.nutrition.expenditureTitle}>
          {(value) => (
            <ExpenditureBody
              value={describeExpenditure(value, ageYears)}
              unit={unit}
              locale={locale}
            />
          )}
        </DerivedGate>
      </div>
    </Card>
  );
}

function ExpenditureBody({
  value,
  unit,
  locale,
}: {
  readonly value: ExpenditureView;
  readonly unit: 'kcal' | 'kj';
  readonly locale: string;
}) {
  const convert = (kcal: number): number => (unit === 'kj' ? kcalToKj(kcal) : kcal);
  const label = unit === 'kj' ? 'kJ/day' : COPY.nutrition.expenditureUnit;
  switch (value.kind) {
    case 'estimate':
      return (
        <>
          <p
            className="m-0 text-[length:var(--text-xl)] font-semibold text-fg"
            data-testid="expenditure-estimate"
          >
            {formatUncertainty(convert(value.estimateKcal), convert(value.sdKcal), label, locale)}
          </p>
          <p className={MUTED_CLASS}>{COPY.nutrition.expenditureConfidence[value.confidence]}</p>
        </>
      );
    case 'suspended':
      return (
        <>
          <p
            className="m-0 text-[length:var(--text-xl)] font-semibold text-fg"
            data-testid="expenditure-estimate"
          >
            {formatUncertainty(convert(value.estimateKcal), convert(value.sdKcal), label, locale)}
          </p>
          <p className={MUTED_CLASS}>{COPY.nutrition.expenditureSuspended}</p>
        </>
      );
    case 'warmup':
      return (
        <>
          <p
            className="m-0 text-[length:var(--text-base)] text-fg"
            data-testid="expenditure-warmup"
          >
            {COPY.nutrition.expenditureWarmup(
              value.completeDaysNeeded,
              value.weighInsNeeded,
              value.daysNeeded,
            )}
          </p>
          <p className={MUTED_CLASS}>
            {COPY.nutrition.expenditureWarmupHeld(
              formatUncertainty(
                convert(value.held.estimateKcal),
                convert(value.held.sdKcal),
                label,
                locale,
              ),
            )}
          </p>
        </>
      );
    case 'incompleteProfile':
      return (
        <>
          <p
            className="m-0 text-[length:var(--text-base)] text-fg"
            data-testid="expenditure-needs-profile"
          >
            {COPY.nutrition.expenditureIncompleteProfile}
          </p>
          <RouterLink to="/targets" className={LINK_BUTTON_CLASS}>
            {COPY.openTargets}
          </RouterLink>
        </>
      );
    case 'underAge':
      return <p className={MUTED_CLASS}>{COPY.nutrition.expenditureUnderAge}</p>;
  }
}
