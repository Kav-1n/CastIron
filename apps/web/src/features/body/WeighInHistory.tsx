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
      <div className="relative w-full max-w-full min-w-0 overflow-x-auto">
        <table className="w-full min-w-0 border-collapse text-left text-[length:var(--text-sm)] text-fg">
          <caption className="sr-only">Recent weigh-ins</caption>
          <thead>
            <tr className="border-b border-line-subtle text-fg-muted">
              <th scope="col" className="py-2 pr-2 font-medium">
                Date
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Weight
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Trend
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Excluded
              </th>
              <th scope="col" className="py-2 pl-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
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
    <tr className="border-b border-line-subtle align-top last:border-b-0">
      <th scope="row" className="min-w-0 py-2 pr-2 font-normal">
        <span className="block text-fg">{date}</span>
        <span className="block text-fg-muted">{timeText(row, locale)}</span>
        {note ? (
          <span className="block max-w-[min(28rem,60vw)] [overflow-wrap:anywhere] text-fg-muted">
            {note}
          </span>
        ) : null}
      </th>
      <td className="whitespace-nowrap px-2 py-2 tabular-nums">
        {weightText(massToKg(row.measure.value, row.measure.unit), unit, locale)}
      </td>
      <td className="whitespace-nowrap px-2 py-2 tabular-nums text-fg-muted">
        {trendKg === undefined ? '—' : weightText(trendKg, unit, locale)}
      </td>
      <td className="px-2 py-2">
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
      <td className="py-1 pl-2 text-right">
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
