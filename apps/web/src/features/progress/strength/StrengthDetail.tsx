/** `/progress/strength` content: the score, its gaps, the weekly chart, the group breakdown and how it works. */
import { useMemo, useState } from 'react';
import { dotsScore, STRENGTH_RULE } from '@castiron/core/training';
import type { Anchor } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { useExerciseStats, type ExerciseStatsMap } from '@/features/training';
import { useNumbersLight } from '@/features/targets';
import { formatMass, formatNumber } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChartContainer } from '@/ui/ChartContainer';
import { DEFAULT_STRENGTH_RANGE, exercisePath, type StrengthRange } from '../search';
import { useStrengthHistory } from '../derived';
import { DataTable } from '../DataTable';
import {
  DerivedGate,
  LINK_BUTTON_CLASS,
  MUTED_CLASS,
  RouterLink,
  STANDALONE_LINK_CLASS,
  useLocale,
  useToday,
} from '../chrome';
import { ANCHOR_LABELS, COPY, GROUP_LABELS } from '../copy';
import { useAnchorExercises } from './anchorExercises';
import {
  ANCHORS,
  THRESHOLD_POINTS,
  buildStrengthChart,
  gapWeekLabel,
  levelBands,
  scoreSummary,
  thresholdRows,
  weekEndLabel,
} from './strengthView';
import { STRENGTH_GROUPS, type StrengthGroup, type StrengthHistoryValue } from './strengthHistory';

const RANGE_OPTIONS = [
  { value: '3m', label: COPY.range.threeMonths },
  { value: '6m', label: COPY.range.sixMonths },
  { value: '1y', label: COPY.range.oneYear },
  { value: 'all', label: COPY.range.all },
] as const satisfies readonly { readonly value: StrengthRange; readonly label: string }[];

/** Weeks the history table shows before "Show all". */
const HISTORY_RECENT_WEEKS = 8;

const GROUP_ANCHORS: Readonly<Record<StrengthGroup, readonly Anchor[]>> = {
  legs: ['squat', 'deadlift'],
  back: ['pullup', 'row'],
  chest: ['bench'],
  shoulders: ['ohp'],
  arms: ['curl'],
};

export interface StrengthDetailProps {
  readonly range: StrengthRange | undefined;
  readonly onRangeChange: (range: StrengthRange) => void;
}

export function StrengthDetail({
  range = DEFAULT_STRENGTH_RANGE,
  onRangeChange,
}: StrengthDetailProps) {
  const state = useStrengthHistory();
  return (
    <DerivedGate state={state} name={COPY.strength.cardTitle}>
      {(value) => <StrengthBody value={value} range={range} onRangeChange={onRangeChange} />}
    </DerivedGate>
  );
}

function StrengthBody({
  value,
  range,
  onRangeChange,
}: {
  readonly value: StrengthHistoryValue;
  readonly range: StrengthRange;
  readonly onRangeChange: (range: StrengthRange) => void;
}) {
  const latest = value.latest;
  const summary = latest ? scoreSummary(latest) : null;
  const hasBreakdown = latest !== null && latest.groups !== null;
  // From lg up the score, chart and method sit in the left column and the group breakdown in a 420px right column
  // (Route 2). The DOM order is the iPhone order, so the single column reads score, chart, breakdown, method.
  const left = hasBreakdown ? 'min-w-0 lg:col-start-1' : 'min-w-0';
  return (
    <div
      className={`grid grid-cols-1 gap-5 ${hasBreakdown ? 'lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start' : ''}`}
    >
      <Card
        className={left}
        title={COPY.strength.cardTitle}
        headerAction={
          <span className="rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2.5 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
            {COPY.estimateBadge}
          </span>
        }
      >
        <div className="flex flex-col gap-3">
          {summary !== null ? (
            <p
              className="m-0 min-w-0 text-[length:var(--text-2xl)] font-bold text-fg [overflow-wrap:anywhere] [hyphens:auto]"
              data-testid="strength-summary"
            >
              {summary}
            </p>
          ) : null}
          {latest && !latest.complete && summary !== null ? (
            <p className={`${MUTED_CLASS} max-w-[var(--measure-prose)]`}>
              {COPY.strength.buildingHint}
            </p>
          ) : null}
          <Gaps value={value} />
        </div>
      </Card>
      <div className={left}>
        <ScoreChart value={value} range={range} onRangeChange={onRangeChange} />
      </div>
      {hasBreakdown ? (
        <div className="min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <Breakdown value={value} />
        </div>
      ) : null}
      <div className={left}>
        <Explanation sex={value.equationSex} />
      </div>
    </div>
  );
}

function Gaps({ value }: { readonly value: StrengthHistoryValue }) {
  const noSex = value.equationSex === null || value.equationSex === 'neither';
  return (
    <div className="flex flex-col gap-3">
      {value.scoredSetCount === 0 ? (
        <Banner variant="info" title={COPY.strength.noLiftsTitle}>
          <p className="m-0">{COPY.strength.noLifts}</p>
          <ul
            className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0"
            data-testid="anchor-list"
          >
            {ANCHORS.map((anchor) => (
              <li key={anchor}>{ANCHOR_LABELS[anchor]}</li>
            ))}
          </ul>
        </Banner>
      ) : null}
      {!value.hasWeighIn ? (
        <Banner
          variant="info"
          title={COPY.strength.noWeighInTitle}
          actions={
            <RouterLink to="/body" className={LINK_BUTTON_CLASS}>
              {COPY.strength.logWeighIn}
            </RouterLink>
          }
        >
          {COPY.strength.noWeighIn}
        </Banner>
      ) : null}
      {noSex ? (
        <Banner
          variant="info"
          title={COPY.strength.noSexTitle}
          actions={
            <RouterLink to="/targets" className={LINK_BUTTON_CLASS}>
              {COPY.openTargets}
            </RouterLink>
          }
        >
          {COPY.strength.noSex}
        </Banner>
      ) : null}
    </div>
  );
}

function ScoreChart({
  value,
  range,
  onRangeChange,
}: {
  readonly value: StrengthHistoryValue;
  readonly range: StrengthRange;
  readonly onRangeChange: (range: StrengthRange) => void;
}) {
  const today = useToday();
  const locale = useLocale();
  const [showAll, setShowAll] = useState(false);
  const chart = useMemo(
    () => buildStrengthChart(value.points, range, today, locale),
    [value.points, range, today, locale],
  );
  const history = useMemo(
    () =>
      [...value.points]
        .reverse()
        .slice(0, 52)
        .map((point) => ({
          key: point.weekEnd,
          week: weekEndLabel(point.weekEnd, today, locale),
          score: scoreSummary(point) ?? gapWeekLabel(point.gap),
          groups: point.overall === null ? '' : `${String(point.scored)}/5`,
        })),
    [value.points, today, locale],
  );
  // The page scrolls, so the table doesn't: it shows the latest weeks and grows in place on "Show all" (Q3-3-29).
  const rows = showAll ? history : history.slice(0, HISTORY_RECENT_WEEKS);
  return (
    <div className="flex flex-col gap-3">
      <ChartContainer<StrengthRange>
        title={COPY.strength.chartTitle}
        summary={chart.summary}
        labels={chart.labels}
        series={[{ id: 'score', label: COPY.strength.chartSeries, values: chart.values }]}
        isEstimate
        rangeOptions={RANGE_OPTIONS}
        range={range}
        onRangeChange={onRangeChange}
        emptyMessage={COPY.strength.chartEmpty}
      />
      {history.length > 0 ? (
        <Card title={COPY.strength.historyTitle} headingLevel={3}>
          <DataTable
            label={COPY.strength.chartTitle}
            rows={rows}
            rowKey={(row) => row.key}
            columns={[
              { id: 'week', header: COPY.strength.tableWeek, cell: (row) => row.week },
              { id: 'score', header: COPY.strength.tableScore, cell: (row) => row.score },
              {
                id: 'groups',
                header: COPY.strength.tableGroups,
                cell: (row) => row.groups,
                className: 'hidden sm:table-cell',
              },
            ]}
          />
          {history.length > HISTORY_RECENT_WEEKS ? (
            <div className="mt-3">
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={showAll}
                onPress={() => {
                  setShowAll((shown) => !shown);
                }}
              >
                {showAll
                  ? COPY.strength.historyShowRecent(HISTORY_RECENT_WEEKS)
                  : COPY.strength.historyShowAll(history.length)}
              </Button>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

function Breakdown({ value }: { readonly value: StrengthHistoryValue }) {
  const latest = value.latest;
  const settings = useSettings();
  const numbersLight = useNumbersLight();
  const anchorsByLift = useAnchorExercises();
  const stats = useExerciseStats();
  const statMap: ExerciseStatsMap = stats.value ?? {};
  const unit = settings.units.mass;
  if (!latest || latest.groups === null || latest.groupScored === null) return null;
  const sex =
    value.equationSex === 'male' || value.equationSex === 'female' ? value.equationSex : null;
  // `dotsScore(1, …)` is core's body-weight factor: the score one kilogram of total earns at this body weight.
  const factor =
    sex !== null && latest.bodyweightKg !== null ? dotsScore(1, latest.bodyweightKg, sex) : null;
  return (
    <Card title={COPY.strength.breakdownTitle}>
      <div className="flex flex-col gap-4">
        <p className={MUTED_CLASS} data-testid="dots-line">
          {numbersLight || latest.bodyweightKg === null || factor === null
            ? COPY.strength.normalised
            : `${COPY.strength.dotsFactor}: ×${formatNumber(factor, { maximumFractionDigits: 2 })} · ${formatMass(latest.bodyweightKg, unit, { precision: 'bodyweight' })}`}
        </p>
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {STRENGTH_GROUPS.map((group) => {
            const score = latest.groups?.[group] ?? 0;
            const trained = latest.groupScored?.[group] === true;
            return (
              <li key={group} className="flex flex-col gap-2" data-testid={`group-${group}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
                    {GROUP_LABELS[group]}
                  </h3>
                  <span className="text-[length:var(--text-sm)] text-fg-muted">
                    {trained
                      ? COPY.strength.groupScore(Math.round(score))
                      : COPY.strength.groupNotTrained}
                  </span>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{
                      width: `${String(Math.min(100, (score / STRENGTH_RULE.max) * 100))}%`,
                    }}
                  />
                </div>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {GROUP_ANCHORS[group].map((anchor) => (
                    <AnchorRow
                      key={anchor}
                      anchor={anchor}
                      score={latest.anchors[anchor]}
                      exercises={anchorsByLift[anchor] ?? []}
                      stats={statMap}
                      unit={unit}
                    />
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

function AnchorRow({
  anchor,
  score,
  exercises,
  stats,
  unit,
}: {
  readonly anchor: Anchor;
  readonly score: number | undefined;
  readonly exercises: readonly { readonly id: string; readonly name: string }[];
  readonly stats: ExerciseStatsMap;
  readonly unit: 'kg' | 'lb';
}) {
  const contributing = exercises
    .map((exercise) => ({ exercise, e1rm: stats[exercise.id]?.maxE1rmKg ?? null }))
    .filter(
      (entry): entry is { exercise: { id: string; name: string }; e1rm: number } =>
        entry.e1rm !== null,
    );
  return (
    <li className="flex flex-col gap-0.5 rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2">
      <span className="text-[length:var(--text-sm)] font-medium text-fg">
        {score === undefined
          ? ANCHOR_LABELS[anchor]
          : COPY.strength.anchorLine(ANCHOR_LABELS[anchor], Math.round(score))}
      </span>
      {contributing.length === 0 ? (
        <span className="text-[length:var(--text-xs)] text-fg-muted">
          {COPY.strength.noContributing}
        </span>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-x-2 p-0">
          {contributing.map(({ exercise, e1rm }) => (
            <li key={exercise.id}>
              <RouterLink
                to={exercisePath(exercise.id)}
                className={`${STANDALONE_LINK_CLASS} text-[length:var(--text-sm)]`}
              >
                {exercise.name} · {COPY.strength.bestE1rm}{' '}
                {formatMass(e1rm, unit, { precision: 'e1rm' })}
              </RouterLink>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Explanation({ sex }: { readonly sex: StrengthHistoryValue['equationSex'] }) {
  const bands = useMemo(() => levelBands(), []);
  const weights = Object.entries(STRENGTH_RULE.weights)
    .map(([group, w]) => `${GROUP_LABELS[group as StrengthGroup]} ${String(Math.round(w * 100))}%`)
    .join(', ');
  const sexes: ('male' | 'female')[] =
    sex === 'male' ? ['male'] : sex === 'female' ? ['female'] : ['male', 'female'];
  return (
    <Card
      title={COPY.strength.explainTitle}
      headerAction={
        <span className="rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2.5 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
          {COPY.estimateBadge}
        </span>
      }
    >
      <div className="flex max-w-[var(--measure-prose)] flex-col gap-3 text-[length:var(--text-sm)] text-fg-muted">
        <p className="m-0">{COPY.strength.explainIntro}</p>
        <p className="m-0">
          {COPY.strength.explainDecay(
            STRENGTH_RULE.graceDays,
            Math.round((1 - STRENGTH_RULE.weeklyDecay) * 100),
            Math.round(STRENGTH_RULE.decayFloor * 100),
            STRENGTH_RULE.windowDays,
          )}
        </p>
        <p className="m-0">{COPY.strength.explainKx}</p>
        <p className="m-0">{COPY.strength.explainGroups(weights)}</p>
        <h3 className="m-0 mt-2 text-[length:var(--text-base)] font-semibold text-fg">
          {COPY.strength.bandsTitle}
        </h3>
        <DataTable
          label={COPY.strength.bandsTitle}
          rows={bands}
          rowKey={(band) => band.level}
          columns={[
            { id: 'level', header: COPY.strength.bandsHeading.level, cell: (band) => band.label },
            {
              id: 'range',
              header: COPY.strength.bandsHeading.range,
              cell: (band) => COPY.strength.bandRange(band.from, band.to),
            },
          ]}
        />
        <p className="m-0">{COPY.strength.bandsNote}</p>
        <h3 className="m-0 mt-2 text-[length:var(--text-base)] font-semibold text-fg">
          {COPY.strength.thresholdsTitle}
        </h3>
        <p className="m-0">{COPY.strength.thresholdsIntro}</p>
        <p className="m-0">
          {sex === 'male' || sex === 'female'
            ? COPY.strength.thresholdsFor(
                sex === 'male' ? COPY.strength.male : COPY.strength.female,
              )
            : COPY.strength.thresholdsBoth}
        </p>
        {sexes.map((s) => (
          <div key={s} className="flex flex-col gap-2">
            {sexes.length > 1 ? (
              <h4 className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">
                {s === 'male' ? COPY.strength.male : COPY.strength.female}
              </h4>
            ) : null}
            <DataTable
              label={COPY.strength.thresholdsFor(
                s === 'male' ? COPY.strength.male : COPY.strength.female,
              )}
              rows={thresholdRows(s)}
              rowKey={(row) => row.anchor}
              columns={[
                {
                  id: 'lift',
                  header: COPY.strength.thresholdsHeading.lift,
                  cell: (row) => ANCHOR_LABELS[row.anchor],
                },
                ...THRESHOLD_POINTS.map((points, index) => ({
                  id: `p${String(points)}`,
                  header: COPY.strength.thresholdsHeading.points(points),
                  numeric: true,
                  cell: (row: { readonly ratios: readonly number[] }) =>
                    COPY.strength.multiple(
                      formatNumber(row.ratios[index] ?? 0, { maximumFractionDigits: 2 }),
                    ),
                })),
              ]}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}
