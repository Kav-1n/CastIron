import { useMemo, useRef, useState } from 'react';
import { MoreHorizontal, Pencil, Trash2, EyeOff, Eye } from 'lucide-react';
import { Button, IconButton } from '@/ui/Button';
import { ActionMenu } from '@/ui/Menu';
import { dateFromDay } from '@/lib/dates';
import type { BodyMetricRow, TrendPoint } from './data';
import { isReadOnlyMetric } from './data';
import { deviceLocale } from './locale';
import { COPY, weightText, type MassUnit } from './text';
import { massToKg } from './entry';
import { deleteMetric, toggleExclude } from './writes';

const INITIAL_ROWS = 20;

export interface WeighInHistoryProps {
  /** Weigh-ins only, oldest first. */
  readonly rows: readonly BodyMetricRow[];
  readonly points: readonly TrendPoint[];
  readonly unit: MassUnit;
  /** `opener` is the row's actions button, so closing the edit sheet returns focus to it. */
  readonly onEdit: (row: BodyMetricRow, opener: HTMLElement | null) => void;
}

function dateText(row: BodyMetricRow, locale: string | undefined): string {
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dateFromDay(row.day));
  return day;
}

function timeText(row: BodyMetricRow, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(row.loggedAt),
  );
}

/**
 * Recent weigh-ins with Date, Weight, Trend and Excluded columns (the accessible data table of BD-1). A row's
 * menu edits it, flips "Exclude from trend" or deletes it, each with Undo. Rows from a newer app version show
 * the update message and cannot be edited.
 */
export function WeighInHistory({ rows, points, unit, onEdit }: WeighInHistoryProps) {
  const locale = deviceLocale();
  const [showAll, setShowAll] = useState(false);
  const trendByDay = useMemo(() => new Map(points.map((p) => [p.day, p.trendKg])), [points]);
  const newestFirst = useMemo(() => [...rows].reverse(), [rows]);
  const shown = showAll ? newestFirst : newestFirst.slice(0, INITIAL_ROWS);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="w-full min-w-0 @container">
        <div className="relative w-full max-w-full min-w-0 overflow-x-auto">
          <table
            role="table"
            className="block w-full min-w-0 border-collapse text-left text-[length:var(--text-sm)] text-fg @[19rem]:table"
          >
            <caption className="sr-only">Recent weigh-ins</caption>
            <thead
              role="rowgroup"
              className="sr-only @[19rem]:not-sr-only @[19rem]:table-header-group"
            >
              <tr
                role="row"
                className="border-b border-line-subtle text-fg-muted @[19rem]:table-row"
              >
                <th role="columnheader" scope="col" className="py-2 pr-2 font-medium">
                  Date
                </th>
                <th role="columnheader" scope="col" className="px-2 py-2 font-medium">
                  Weight
                </th>
                <th role="columnheader" scope="col" className="px-2 py-2 font-medium">
                  Trend
                </th>
                <th role="columnheader" scope="col" className="px-2 py-2 font-medium">
                  Excluded
                </th>
                <th role="columnheader" scope="col" className="py-2 pl-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody
              role="rowgroup"
              className="flex flex-col divide-y divide-line-subtle @[19rem]:table-row-group @[19rem]:divide-y-0"
            >
              {shown.map((row) => (
                <HistoryRow
                  key={row.id}
                  row={row}
                  unit={unit}
                  locale={locale}
                  trendKg={trendByDay.get(row.day)}
                  onEdit={onEdit}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {newestFirst.length > INITIAL_ROWS ? (
        <div>
          <Button
            variant="ghost"
            onPress={() => {
              setShowAll((current) => !current);
            }}
          >
            {showAll ? 'Show fewer' : `Show all ${newestFirst.length}`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

interface HistoryRowProps {
  readonly row: BodyMetricRow;
  readonly unit: MassUnit;
  readonly locale: string | undefined;
  readonly trendKg: number | undefined;
  readonly onEdit: (row: BodyMetricRow, opener: HTMLElement | null) => void;
}

function HistoryRow({ row, unit, locale, trendKg, onEdit }: HistoryRowProps) {
  const readOnly = isReadOnlyMetric(row);
  const date = dateText(row, locale);
  const label = `${date}, ${timeText(row, locale)}`;
  const note = row.note.trim();
  const menuRef = useRef<HTMLSpanElement>(null);
  return (
    <tr
      role="row"
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 py-2.5 first:pt-0 last:pb-0 @[19rem]:table-row @[19rem]:border-b @[19rem]:border-line-subtle @[19rem]:align-top @[19rem]:last:border-b-0"
    >
      <th
        role="rowheader"
        scope="row"
        className="col-start-1 row-start-1 min-w-0 font-normal @[19rem]:table-cell @[19rem]:py-2 @[19rem]:pr-2"
      >
        <span className="block text-fg">{date}</span>
        <span className="block text-fg-muted">{timeText(row, locale)}</span>
        {note ? (
          <span className="block max-w-full [overflow-wrap:anywhere] text-fg-muted @[19rem]:max-w-[min(28rem,60vw)]">
            {note}
          </span>
        ) : null}
      </th>
      <td
        role="cell"
        data-label="Weight"
        className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 font-medium tabular-nums before:font-normal before:text-fg-muted before:content-[attr(data-label)] @[19rem]:table-cell @[19rem]:whitespace-nowrap @[19rem]:px-2 @[19rem]:py-2 @[19rem]:font-normal @[19rem]:before:content-none"
      >
        {weightText(massToKg(row.measure.value, row.measure.unit), unit, locale)}
      </td>
      <td
        role="cell"
        data-label="Trend"
        className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 text-fg-muted tabular-nums before:text-fg-muted before:content-[attr(data-label)] @[19rem]:table-cell @[19rem]:whitespace-nowrap @[19rem]:px-2 @[19rem]:py-2 @[19rem]:before:content-none"
      >
        {trendKg === undefined ? '—' : weightText(trendKg, unit, locale)}
      </td>
      <td
        role="cell"
        className={
          row.excludeFromTrend
            ? 'col-span-2 flex items-center @[19rem]:table-cell @[19rem]:px-2 @[19rem]:py-2'
            : 'sr-only @[19rem]:not-sr-only @[19rem]:table-cell @[19rem]:px-2 @[19rem]:py-2'
        }
      >
        {row.excludeFromTrend ? (
          <span className="inline-flex items-center gap-1 text-fg">
            <EyeOff className="h-4 w-4" aria-hidden="true" />
            Excluded
          </span>
        ) : (
          <>
            <span aria-hidden="true" className="text-fg-muted">
              —
            </span>
            <span className="sr-only">Included in trend</span>
          </>
        )}
      </td>
      <td
        role="cell"
        className="col-start-2 row-start-1 self-start justify-self-end @[19rem]:table-cell @[19rem]:py-1 @[19rem]:pl-2 @[19rem]:text-right"
      >
        {readOnly ? (
          <span className="text-fg-muted">{COPY.readOnly}</span>
        ) : (
          <span ref={menuRef}>
            <ActionMenu
              trigger={
                <IconButton aria-label={`Actions for weigh-in, ${label}`}>
                  <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                </IconButton>
              }
              items={[
                {
                  id: 'edit',
                  label: 'Edit',
                  icon: <Pencil className="h-4 w-4" aria-hidden="true" />,
                },
                {
                  id: 'exclude',
                  label: row.excludeFromTrend ? 'Include in trend' : 'Exclude from trend',
                  icon: row.excludeFromTrend ? (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ),
                },
                {
                  id: 'delete',
                  label: 'Delete',
                  destructive: true,
                  icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
                },
              ]}
              onAction={(id) => {
                if (id === 'edit') onEdit(row, menuRef.current?.querySelector('button') ?? null);
                else if (id === 'exclude') void toggleExclude(row);
                else void deleteMetric(row);
              }}
            />
          </span>
        )}
      </td>
    </tr>
  );
}
