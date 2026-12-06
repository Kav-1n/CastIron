/** `bodyMetrics`: one weigh-in or body measurement (ARCHITECTURE §4.9 Targets and body). */
import { z } from '../zod.ts';
import { Day, EpochMs, LENGTH_UNITS, MASS_UNITS, Note, PERCENT_UNITS, measure } from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

export const BODY_METRIC_KINDS = [
  'weight',
  'bodyFat',
  'waist',
  'hips',
  'chest',
  'neck',
  'arm',
  'thigh',
  'calf',
] as const;
export const BodyMetricKind = z.enum(BODY_METRIC_KINDS);
export type BodyMetricKind = z.infer<typeof BodyMetricKind>;

/** The units a body metric may be entered in. */
export const BODY_METRIC_UNITS = [...MASS_UNITS, ...PERCENT_UNITS, ...LENGTH_UNITS] as const;

/**
 * The unit family each kind expects. `kind` and `measure` form the `g:metric` write group (§4.4), so they always
 * change and merge together, and the record schema enforces the pairing.
 */
export const BODY_METRIC_KIND_UNITS: Readonly<
  Record<BodyMetricKind, readonly (typeof BODY_METRIC_UNITS)[number][]>
> = {
  weight: MASS_UNITS,
  bodyFat: PERCENT_UNITS,
  waist: LENGTH_UNITS,
  hips: LENGTH_UNITS,
  chest: LENGTH_UNITS,
  neck: LENGTH_UNITS,
  arm: LENGTH_UNITS,
  thigh: LENGTH_UNITS,
  calf: LENGTH_UNITS,
};

/** A body measurement: positive; body fat at most 100 percent. */
export const BodyMeasure = measure(BODY_METRIC_UNITS, { gt: 0 }).superRefine((m, ctx) => {
  if (m.unit === 'percent' && m.value > 100) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: 'A percentage is at most 100' });
  }
});
export type BodyMeasure = z.infer<typeof BodyMeasure>;

export const bodyMetricShape = {
  kind: BodyMetricKind,
  day: Day,
  loggedAt: EpochMs,
  measure: BodyMeasure,
  note: Note,
  /** Left out of the trend weight, for example a weigh-in after a salty dinner. */
  excludeFromTrend: z.boolean(),
};

type BodyMetricShaped = z.infer<z.ZodObject<typeof bodyMetricShape>>;

/** The measure's unit fits the kind, for example `weight` in kg or lb. Both fields are in `g:metric`. */
function checkBodyMetric(metric: BodyMetricShaped, ctx: z.RefinementCtx<BodyMetricShaped>): void {
  const units: readonly string[] = BODY_METRIC_KIND_UNITS[metric.kind];
  if (!units.includes(metric.measure.unit)) {
    ctx.addIssue({
      code: 'custom',
      path: ['measure', 'unit'],
      message: `A ${metric.kind} is measured in ${units.join(' or ')}`,
    });
  }
}

const BodyMetricFieldsBase = z.looseObject(bodyMetricShape);
export type BodyMetricFields = z.infer<typeof BodyMetricFieldsBase>;
export const BodyMetricFields = BodyMetricFieldsBase.superRefine(checkBodyMetric);

export const BodyMetric = withEnvelope(bodyMetricShape).superRefine(checkBodyMetric);
export type BodyMetric = z.infer<typeof BodyMetric>;

export const bodyMetrics = defineTable({
  name: 'bodyMetrics',
  version: 1,
  fields: BodyMetricFields,
  record: BodyMetric,
  fieldNames: Object.keys(bodyMetricShape),
  writeGroups: { 'g:placement': ['day', 'loggedAt'], 'g:metric': ['kind', 'measure'] },
  logicalKey: null,
  defaults: { note: '', excludeFromTrend: false },
});
