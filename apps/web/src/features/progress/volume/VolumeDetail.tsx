/** `/progress/volume` content: weekly hard sets per muscle, and the estimated-freshness view with its reset. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Muscle } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { MuscleMap } from '@/features/training';
import type { Day } from '@/lib/dates';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { EmptyState } from '@/ui/Feedback';
import { SegmentedControl } from '@/ui/RadioGroup';
import { useWeeklyVolume } from '../derived';
import { DataTable } from '../DataTable';
import { DerivedGate, MUTED_CLASS, useLocale, useToday } from '../chrome';
import { COPY } from '../copy';
import { VOLUME_MODES, resolveWeek, shiftWeek, type VolumeMode } from '../search';
import { freshnessByMuscle } from './freshness';
import { resetMuscle, restoreResets, type FreshnessResets } from './freshnessReset';
import {
  clampWeek,
  earliestWeek,
  formatSets,
  freshnessHeat,
  heatMap,
  volumeSummary,
  weekRangeLabel,
  weekRows,
  type MuscleRow,
} from './volumeView';
import type { WeeklyVolumeValue } from './weeklyVolumeCompute';

const MODE_OPTIONS = VOLUME_MODES.map((mode) => ({ value: mode, label: COPY.volume.modes[mode] }));

export interface VolumeDetailProps {
  readonly mode: VolumeMode;
  /** The week asked for in the URL (any day); resolved against today and the first week with data here. */
  readonly week: Day | undefined;
  readonly onModeChange: (mode: VolumeMode) => void;
  readonly onWeekChange: (week: Day) => void;
}

export function VolumeDetail(props: VolumeDetailProps) {
  const state = useWeeklyVolume();
  return (
    <DerivedGate state={state} name={COPY.nav.volume}>
      {(value) => <VolumeBody value={value} {...props} />}
    </DerivedGate>
  );
}

function bandLabel(row: MuscleRow): string {
  switch (row.band) {
    case 'below':
      return COPY.volume.belowBand;
    case 'in':
      return COPY.volume.inBand;
    case 'above':
      return COPY.volume.aboveBand;
    case 'none':
      return '';
  }
}

function setsLabel(sets: number, locale: string): string {
  return sets === 1 ? COPY.volume.setsOne : COPY.volume.sets(formatSets(sets, locale));
}

function VolumeBody({
  value,
  mode,
  week,
  onModeChange,
  onWeekChange,
}: VolumeDetailProps & { readonly value: WeeklyVolumeValue }) {
  const today = useToday();
  const locale = useLocale();
  const settings = useSettings();
  const weekStart = settings.training.weekStart;
  const earliest = useMemo(() => earliestWeek(value), [value]);
  const current = resolveWeek(undefined, today, weekStart);
  const shown = clampWeek(resolveWeek(week, today, weekStart), earliest, today, weekStart);
  const rows = useMemo(() => weekRows(value, shown), [value, shown]);
  const [hovered, setHovered] = useState<Muscle | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const fresh = useMemo(
    () => freshnessByMuscle(value, settings.freshnessResets, nowMs),
    [value, settings.freshnessResets, nowMs],
  );

  const heat = useMemo(
    () => (mode === 'freshness' ? freshnessHeat(fresh) : heatMap(rows)),
    [mode, fresh, rows],
  );
  const hasSets = rows.some((row) => row.sets > 0);
  const canGoBack = earliest !== null && shown > earliest;
  const canGoForward = shown < current;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<VolumeMode>
          aria-label={COPY.volume.modeLabel}
          options={MODE_OPTIONS}
          value={mode}
          onChange={onModeChange}
        />
        {mode === 'volume' ? (
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={COPY.volume.weekLabel}
          >
            <Button
              variant="secondary"
              size="sm"
              isDisabled={!canGoBack}
              onPress={() => {
                onWeekChange(shiftWeek(shown, -1));
              }}
            >
              {COPY.volume.prevWeek}
            </Button>
            <span
              className="min-w-[8.5rem] text-center text-[length:var(--text-sm)] font-medium text-fg"
              data-testid="volume-week"
            >
              {shown === current ? COPY.volume.thisWeek : weekRangeLabel(shown, weekStart, locale)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              isDisabled={!canGoForward}
              onPress={() => {
                onWeekChange(shiftWeek(shown, 1));
              }}
            >
              {COPY.volume.nextWeek}
            </Button>
          </div>
        ) : null}
      </div>
      {mode === 'freshness' ? (
        <Banner variant="info" title={COPY.volume.freshnessTitle}>
          {COPY.volume.freshnessBanner}
        </Banner>
      ) : null}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-3 lg:sticky lg:top-40">
          <Card title={COPY.volume.mapLabel} headingLevel={2}>
            <div aria-hidden="true" data-testid="volume-map">
              <MuscleMap mode="heat" heat={heat} selectedMuscle={hovered} showLegend={false} />
            </div>
            <Legend mode={mode} />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {mode === 'volume' ? (
            <>
              <p
                className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                data-testid="volume-summary"
              >
                {volumeSummary(rows, locale)}
              </p>
              <p className={`${MUTED_CLASS} max-w-[var(--measure-prose)]`}>{COPY.volume.method}</p>
              {!hasSets ? (
                <EmptyState
                  title={COPY.volume.emptyTitle}
                  description={shown === current ? COPY.volume.empty : COPY.volume.emptyWeek}
                />
              ) : null}
            </>
          ) : null}
          {mode === 'volume' ? (
            <VolumeTable rows={rows} locale={locale} onHover={setHovered} />
          ) : (
            <FreshnessTable rows={rows} fresh={fresh} locale={locale} onHover={setHovered} />
          )}
          <p className={MUTED_CLASS}>{COPY.volume.targetBand}</p>
        </div>
      </div>
    </div>
  );
}

const SWATCH = [
  'var(--muscle-0)',
  'var(--muscle-1)',
  'var(--muscle-2)',
  'var(--muscle-3)',
  'var(--muscle-4)',
] as const;

function Legend({ mode }: { readonly mode: VolumeMode }) {
  const labels = mode === 'freshness' ? COPY.volume.freshnessLegend : COPY.volume.legend;
  return (
    <div className="mt-3 flex flex-col gap-1">
      <p className="m-0 text-[length:var(--text-xs)] font-semibold text-fg-muted">
        {COPY.volume.legendTitle}
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0" data-testid="volume-legend">
        {SWATCH.map((color, tier) => (
          <li
            key={color}
            className="flex items-center gap-1.5 text-[length:var(--text-xs)] text-fg-muted"
          >
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border border-line-control"
              style={{ background: color }}
            />
            {labels[tier as 0 | 1 | 2 | 3 | 4]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function VolumeTable({
  rows,
  locale,
  onHover,
}: {
  readonly rows: readonly MuscleRow[];
  readonly locale: string;
  readonly onHover: (muscle: Muscle | null) => void;
}) {
  return (
    <DataTable
      label={COPY.volume.tableLabel}
      rows={rows}
      rowKey={(row) => row.muscle}
      onRowHover={(row) => {
        onHover(row?.muscle ?? null);
      }}
      columns={[
        { id: 'muscle', header: COPY.volume.heading.muscle, cell: (row) => row.name },
        {
          id: 'sets',
          header: COPY.volume.heading.sets,
          numeric: true,
          cell: (row) => setsLabel(row.sets, locale),
        },
        { id: 'band', header: COPY.volume.heading.band, cell: (row) => bandLabel(row) },
      ]}
    />
  );
}

interface ResetNotice {
  readonly message: string;
  readonly previous: FreshnessResets | null;
  readonly error: boolean;
}

function FreshnessTable({
  rows,
  fresh,
  locale,
  onHover,
}: {
  readonly rows: readonly MuscleRow[];
  readonly fresh: Readonly<Record<Muscle, number>>;
  readonly locale: string;
  readonly onHover: (muscle: Muscle | null) => void;
}) {
  const [notice, setNotice] = useState<ResetNotice | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reset = (row: MuscleRow) => {
    resetMuscle(row.muscle)
      .then(({ previous }) => {
        if (alive.current)
          setNotice({ message: COPY.volume.resetDone(row.name), previous, error: false });
      })
      .catch(() => {
        if (alive.current)
          setNotice({ message: COPY.volume.resetFailed, previous: null, error: true });
      });
  };
  const undo = (previous: FreshnessResets) => {
    restoreResets(previous)
      .then(() => {
        if (alive.current) setNotice({ message: COPY.volume.undone, previous: null, error: false });
      })
      .catch(() => {
        if (alive.current)
          setNotice({ message: COPY.volume.undoFailed, previous: null, error: true });
      });
  };

  return (
    <>
      <DataTable
        label={COPY.volume.freshnessTableLabel}
        rows={rows}
        rowKey={(row) => row.muscle}
        onRowHover={(row) => {
          onHover(row?.muscle ?? null);
        }}
        columns={[
          { id: 'muscle', header: COPY.volume.heading.muscle, cell: (row) => row.name },
          {
            id: 'fresh',
            header: COPY.volume.heading.fresh,
            numeric: true,
            cell: (row) => COPY.volume.freshnessValue(Math.round(fresh[row.muscle])),
          },
          {
            id: 'sets',
            header: COPY.volume.heading.sets,
            numeric: true,
            className: 'hidden sm:table-cell',
            cell: (row) => setsLabel(row.sets, locale),
          },
          {
            id: 'action',
            header: COPY.volume.heading.action,
            numeric: true,
            cell: (row) => (
              <Button
                variant="secondary"
                size="sm"
                aria-label={COPY.volume.resetAria(row.name)}
                onPress={() => {
                  reset(row);
                }}
              >
                {COPY.volume.resetLabel}
              </Button>
            ),
          },
        ]}
      />
      <div aria-live="polite" role="status" className="min-h-[2.75rem]" data-testid="reset-status">
        {notice ? (
          <div className="flex flex-wrap items-center gap-3">
            <p
              className={`m-0 text-[length:var(--text-sm)] ${notice.error ? 'text-danger-text' : 'text-fg'}`}
            >
              {notice.message}
            </p>
            {notice.previous ? (
              <Button
                variant="ghost"
                size="sm"
                onPress={() => {
                  if (notice.previous) undo(notice.previous);
                }}
              >
                {COPY.volume.undo}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
