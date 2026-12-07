import { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import type { BodyMetricKind } from '@castiron/core/schema';
import { Button, IconButton } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ActionMenu } from '@/ui/Menu';
import { dateFromDay } from '@/lib/dates';
import type { BodyMetricRow } from './data';
import { isReadOnlyMetric } from './data';
import { MEASURE_KINDS, KIND_LABELS, unitForKind, valueInUnit, type MeasureKind } from './entry';
import { openerOf } from './chrome';
import { deviceLocale } from './locale';
import { COPY, metricValueText, type LengthUnit, type MassUnit } from './text';
import { deleteMetric } from './writes';

export interface MeasurementsPanelProps {
  /** Every live row; the panel keeps the non-weight kinds. */
  readonly rows: readonly BodyMetricRow[];
  readonly units: { readonly mass: MassUnit; readonly length: LengthUnit };
  /** `opener` is the button that was pressed, so closing the sheet returns focus to it. */
  readonly onAdd: (opener: HTMLElement | null) => void;
  readonly onEdit: (row: BodyMetricRow, opener: HTMLElement | null) => void;
}

function shortDate(day: string, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
    dateFromDay(day),
  );
}

/** Per-kind latest value with a sparkline and an expandable history (BD-2). Always visible, also in Numbers-light. */
export function MeasurementsPanel({ rows, units, onAdd, onEdit }: MeasurementsPanelProps) {
  const locale = deviceLocale();
  const byKind = useMemo(() => {
    const map = new Map<MeasureKind, BodyMetricRow[]>();
    for (const kind of MEASURE_KINDS) map.set(kind, []);
    for (const row of rows) {
      if (row.kind !== 'weight') map.get(row.kind)?.push(row);
    }
    return map;
  }, [rows]);
  const withData = MEASURE_KINDS.filter((kind) => (byKind.get(kind)?.length ?? 0) > 0);

  return (
    <Card
      title="Measurements"
      headingLevel={2}
      headerAction={
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onPress={(event) => {
            onAdd(openerOf(event.target));
          }}
        >
          Measure
        </Button>
      }
    >
      {withData.length === 0 ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          No measurements yet. Add body fat, waist, chest and more to see how they change over time.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {withData.map((kind) => (
            <MeasurementRow
              key={kind}
              kind={kind}
              entries={byKind.get(kind) ?? []}
              units={units}
              locale={locale}
              onEdit={onEdit}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

interface MeasurementRowProps {
  readonly kind: MeasureKind;
  /** Oldest first. */
  readonly entries: readonly BodyMetricRow[];
  readonly units: { readonly mass: MassUnit; readonly length: LengthUnit };
  readonly locale: string | undefined;
  readonly onEdit: (row: BodyMetricRow, opener: HTMLElement | null) => void;
}

function MeasurementRow({ kind, entries, units, locale, onEdit }: MeasurementRowProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const latest = entries[entries.length - 1] as BodyMetricRow;
  const label = KIND_LABELS[kind];
  const newestFirst = useMemo(() => [...entries].reverse(), [entries]);
  const values = useMemo(
    () => entries.map((row) => valueInUnit(row, unitForKind(kind, units))),
    [entries, kind, units],
  );

  return (
    <li className="border-b border-line-subtle last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((current) => !current);
        }}
        className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 py-2 text-left text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[length:var(--text-base)] font-medium">{label}</span>
          <span className="block text-[length:var(--text-sm)] text-fg-muted">
            {shortDate(latest.day, locale)}
          </span>
        </span>
        <Sparkline values={values} label={`${label} over ${values.length} entries`} />
        <span className="tabular-nums text-[length:var(--text-base)] text-fg">
          {metricValueText(latest, units, locale)}
        </span>
      </button>
      {open ? (
        <ul
          id={panelId}
          aria-label={`${label} history`}
          className="m-0 mb-2 flex list-none flex-col p-0 pl-7"
        >
          {newestFirst.map((row) => (
            <HistoryItem
              key={row.id}
              row={row}
              kind={kind}
              units={units}
              locale={locale}
              onEdit={onEdit}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

interface HistoryItemProps {
  readonly row: BodyMetricRow;
  readonly kind: BodyMetricKind;
  readonly units: { readonly mass: MassUnit; readonly length: LengthUnit };
  readonly locale: string | undefined;
  readonly onEdit: (row: BodyMetricRow, opener: HTMLElement | null) => void;
}

function HistoryItem({ row, kind, units, locale, onEdit }: HistoryItemProps) {
  const text = metricValueText(row, units, locale);
  const date = shortDate(row.day, locale);
  const note = row.note.trim();
  const menuRef = useRef<HTMLSpanElement>(null);
  return (
    <li className="flex min-h-[44px] items-center gap-2 text-[length:var(--text-sm)]">
      <span className="min-w-0 flex-1">
        <span className="tabular-nums text-fg">{text}</span>
        <span className="text-fg-muted">{` · ${date}`}</span>
        {note ? <span className="block break-words text-fg-muted">{note}</span> : null}
      </span>
      {isReadOnlyMetric(row) ? (
        <span className="text-fg-muted">{COPY.readOnly}</span>
      ) : (
        <span ref={menuRef}>
          <ActionMenu
            trigger={
              <IconButton aria-label={`Actions for ${KIND_LABELS[kind].toLowerCase()}, ${date}`}>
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
                id: 'delete',
                label: 'Delete',
                destructive: true,
                icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
              },
            ]}
            onAction={(id) => {
              if (id === 'edit') onEdit(row, menuRef.current?.querySelector('button') ?? null);
              else void deleteMetric(row);
            }}
          />
        </span>
      )}
    </li>
  );
}

const SPARK_W = 64;
const SPARK_H = 24;

/** A tiny line of the last values; hidden from assistive tech detail but named so it is not a bare image. */
export function Sparkline({
  values,
  label,
}: {
  readonly values: readonly number[];
  readonly label: string;
}) {
  if (values.length < 2) return null;
  const recent = values.slice(-12);
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const span = max - min || 1;
  const step = SPARK_W / (recent.length - 1);
  const points = recent
    .map(
      (v, i) =>
        `${(i * step).toFixed(1)},${(SPARK_H - 2 - ((v - min) / span) * (SPARK_H - 4)).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg
      role="img"
      aria-label={label}
      width={SPARK_W}
      height={SPARK_H}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className="shrink-0 text-accent"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
