/** `/progress/volume` content: weekly hard sets per muscle, and the estimated-freshness view with its reset. */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Muscle } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { MuscleMap } from '@/features/training';
import type { Day } from '@/lib/dates';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { EmptyState } from '@/ui/Feedback';
import { SegmentedControl } from '@/ui/RadioGroup';
import { SplitPane } from '@/ui/SplitPane';
import { pushToast } from '@/ui/Toast';
import { useWeeklyVolume } from '../derived';
import { DataTable } from '../DataTable';
import { DerivedGate, MUTED_CLASS, useLocale, useToday } from '../chrome';
import { COPY } from '../copy';
import { VOLUME_MODES, resolveWeek, shiftWeek, type VolumeMode } from '../search';
import { freshnessByMuscle } from './freshness';
import { resetMuscle, undoMuscleReset } from './freshnessReset';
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
  // The map follows the row under the pointer, then the row with keyboard focus, then the selected row.
  const [hovered, setHovered] = useState<Muscle | null>(null);
  const [focused, setFocused] = useState<Muscle | null>(null);
  const [selected, setSelected] = useState<Muscle | null>(null);
  const active = hovered ?? focused ?? selected;
  const tableRef = useRef<HTMLDivElement | null>(null);
  const muscleOf = (key: string | null): Muscle | null =>
    key === null ? null : (rows.find((row) => row.muscle === key)?.muscle ?? null);
  const table: TableLink = {
    selected,
    containerRef: tableRef,
    onHover: setHovered,
    onFocusRow: (key) => {
      setFocused(muscleOf(key));
    },
    onSelect: (key) => {
      setSelected(muscleOf(key));
    },
  };
  // A click on a map region selects its row (a second click clears it) and brings the row into view. The map has no tab
  // stop: it is a pointer shortcut, the table gives keyboard and screen-reader users the same data.
  const pickOnMap = (muscle: Muscle) => {
    if (selected === muscle) {
      setSelected(null);
      return;
    }
    setSelected(muscle);
    const row = tableRef.current?.querySelector<HTMLElement>(`[data-row-key="${muscle}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  };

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
      <SplitPane
        variant="main-inspector"
        className="max-lg:[&>aside]:order-first lg:[&>aside]:top-40"
        primary={
          <div className="flex min-w-0 flex-col gap-3">
            {mode === 'volume' ? (
              <>
                <p
                  className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                  data-testid="volume-summary"
                >
                  {volumeSummary(rows, locale)}
                </p>
                <p className={`${MUTED_CLASS} max-w-[var(--measure-prose)]`}>
                  {COPY.volume.method}
                </p>
                {!hasSets ? (
                  <EmptyState
                    title={COPY.volume.emptyTitle}
                    description={shown === current ? COPY.volume.empty : COPY.volume.emptyWeek}
                  />
                ) : null}
              </>
            ) : null}
            {mode === 'volume' ? (
              <VolumeTable rows={rows} locale={locale} table={table} />
            ) : (
              <FreshnessTable rows={rows} fresh={fresh} locale={locale} table={table} />
            )}
            {mode === 'volume' ? <p className={MUTED_CLASS}>{COPY.volume.targetBand}</p> : null}
          </div>
        }
        secondary={
          <Card title={COPY.volume.mapLabel} headingLevel={2}>
            <div aria-hidden="true" data-testid="volume-map">
              <MuscleMap
                mode="heat"
                heat={heat}
                selectedMuscle={active}
                onSelectMuscle={pickOnMap}
                showLegend={false}
              />
            </div>
            <Legend mode={mode} />
          </Card>
        }
      />
    </div>
  );
}

/** What the map and the two tables share: which row is selected, hovered or focused. */
interface TableLink {
  readonly selected: Muscle | null;
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly onHover: (muscle: Muscle | null) => void;
  readonly onFocusRow: (key: string | null) => void;
  readonly onSelect: (key: string | null) => void;
}

const SWATCH = [
  'var(--muscle-0)',
  'var(--muscle-1)',
  'var(--muscle-2)',
  'var(--muscle-3)',
  'var(--muscle-4)',
] as const;

const VOLUME_SWATCH_CLASS = [
  'inline-block h-3.5 w-3.5 shrink-0 rounded-[3px]',
  'border border-[var(--muscle-stroke)]',
].join(' ');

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
              data-muscle-heat-swatch={String(tier)}
              className={VOLUME_SWATCH_CLASS}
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
  table,
}: {
  readonly rows: readonly MuscleRow[];
  readonly locale: string;
  readonly table: TableLink;
}) {
  return (
    <DataTable
      label={COPY.volume.tableLabel}
      rows={rows}
      rowKey={(row) => row.muscle}
      containerRef={table.containerRef}
      selectedKey={table.selected}
      onSelectedKeyChange={table.onSelect}
      onRowFocus={table.onFocusRow}
      onRowHover={(row) => {
        table.onHover(row?.muscle ?? null);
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

/** Resets one muscle and offers Undo in a toast (visible on an iPhone, announced politely). */
function resetWithUndo(row: MuscleRow): void {
  resetMuscle(row.muscle)
    .then((outcome) => {
      pushToast({
        message: COPY.volume.resetDone(row.name),
        variant: 'undo',
        action: {
          label: COPY.volume.undo,
          onAction: () =>
            undoMuscleReset(row.muscle, outcome)
              .then((changed) => {
                // Nothing to undo means the muscle was reset again later; the newer reset stays and is visible.
                if (changed) pushToast({ message: COPY.volume.undone, variant: 'neutral' });
              })
              .catch(() => {
                pushToast({ message: COPY.volume.undoFailed, variant: 'error' });
              }),
        },
      });
    })
    .catch(() => {
      pushToast({ message: COPY.volume.resetFailed, variant: 'error' });
    });
}

function FreshnessTable({
  rows,
  fresh,
  locale,
  table,
}: {
  readonly rows: readonly MuscleRow[];
  readonly fresh: Readonly<Record<Muscle, number>>;
  readonly locale: string;
  readonly table: TableLink;
}) {
  return (
    <DataTable
      label={COPY.volume.freshnessTableLabel}
      rows={rows}
      rowKey={(row) => row.muscle}
      containerRef={table.containerRef}
      selectedKey={table.selected}
      onSelectedKeyChange={table.onSelect}
      onRowFocus={table.onFocusRow}
      onRowHover={(row) => {
        table.onHover(row?.muscle ?? null);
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
                resetWithUndo(row);
              }}
            >
              {COPY.volume.resetLabel}
            </Button>
          ),
        },
      ]}
    />
  );
}
