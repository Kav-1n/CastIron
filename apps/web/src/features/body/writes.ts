import { normalizeText, type BodyMetricKind, type Day } from '@castiron/core/schema';
import { put, remove, restore } from '@/db';
import { pushToast } from '@/ui/Toast';
import type { BodyMetricRow } from './data';
import { KIND_LABELS, loggedAtOf, type EntryUnit } from './entry';
import { COPY, metricValueText, type LengthUnit, type MassUnit } from './text';

export interface MetricDraft {
  /** Set when editing; a new `crypto.randomUUID()` otherwise. */
  readonly id?: string;
  readonly kind: BodyMetricKind;
  readonly value: number;
  readonly unit: EntryUnit;
  readonly day: Day;
  /** `HH:MM`, local. */
  readonly time: string;
  readonly note: string;
  readonly excludeFromTrend: boolean;
}

type MetricFields = Parameters<typeof put<'bodyMetrics'>>[1];

function fieldsOf(row: BodyMetricRow): MetricFields {
  return {
    id: row.id,
    kind: row.kind,
    day: row.day,
    loggedAt: row.loggedAt,
    measure: { value: row.measure.value, unit: row.measure.unit },
    note: row.note,
    excludeFromTrend: row.excludeFromTrend,
  };
}

/** Writes one weigh-in or measurement through `put`. The entered unit is stored as typed. */
export async function saveMetric(draft: MetricDraft): Promise<BodyMetricRow> {
  const loggedAt = loggedAtOf(draft.day, draft.time);
  if (loggedAt === null) throw new RangeError('Invalid day or time');
  return put('bodyMetrics', {
    id: draft.id ?? crypto.randomUUID(),
    kind: draft.kind,
    day: draft.day,
    loggedAt,
    measure: { value: draft.value, unit: draft.unit },
    note: normalizeText(draft.note),
    excludeFromTrend: draft.excludeFromTrend,
  });
}

export interface DisplayUnits {
  readonly mass: MassUnit;
  readonly length: LengthUnit;
}

/**
 * The toast after a save. A weigh-in saved while Numbers-light is on never echoes its number (content.md §3.3);
 * measurements and body fat stay visible. An edit offers Undo that puts the previous fields back.
 */
export function announceSaved(
  saved: BodyMetricRow,
  options: {
    readonly numbersLight: boolean;
    readonly units: DisplayUnits;
    readonly locale?: string;
    readonly previous?: BodyMetricRow;
  },
): void {
  const { numbersLight, units, locale, previous } = options;
  const hideNumber = saved.kind === 'weight' && numbersLight;
  const shown = hideNumber ? '' : `: ${metricValueText(saved, units, locale)}`;
  const message =
    saved.kind === 'weight'
      ? `${COPY.weighInSaved}${shown}`
      : `${KIND_LABELS[saved.kind]} saved${shown}`;
  pushToast({
    message,
    variant: previous ? 'undo' : 'success',
    ...(previous
      ? {
          action: {
            label: 'Undo',
            onAction: async () => {
              await put('bodyMetrics', fieldsOf(previous));
            },
          },
        }
      : {}),
  });
}

function nameOf(row: BodyMetricRow): string {
  return row.kind === 'weight' ? 'Weigh-in' : KIND_LABELS[row.kind];
}

/** Deletes a row with an Undo toast (5 s or more, the shared floor). */
export async function deleteMetric(row: BodyMetricRow): Promise<void> {
  const ref = await remove('bodyMetrics', row.id);
  pushToast({
    message: `${nameOf(row)} deleted`,
    variant: 'undo',
    action: {
      label: 'Undo',
      onAction: async () => {
        await restore(ref.table, ref.id);
      },
    },
  });
}

/** Flips "Exclude from trend" on a weigh-in, with Undo. */
export async function toggleExclude(row: BodyMetricRow): Promise<void> {
  const next = !row.excludeFromTrend;
  await put('bodyMetrics', { ...fieldsOf(row), excludeFromTrend: next });
  pushToast({
    message: next ? 'Left out of your trend' : 'Back in your trend',
    variant: 'undo',
    action: {
      label: 'Undo',
      onAction: async () => {
        await put('bodyMetrics', fieldsOf(row));
      },
    },
  });
}
