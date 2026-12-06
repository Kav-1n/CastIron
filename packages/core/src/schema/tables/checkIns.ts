/**
 * `checkIns`: an append-only log of target decisions (ARCHITECTURE §4.9 Targets and body, TG-3). A new decision
 * is a new record; deleting one is an undo. The targets for a day come from the last live check-in with
 * `effectiveFrom ≤ day`, ordered by `(effectiveFrom, hlc, id)`.
 */
import { z } from '../zod.ts';
import { DailyTargets, Day, Note } from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';
import { Goal } from './targets.ts';

export const CHECK_IN_KINDS = ['initial', 'adaptive', 'static', 'manual', 'goalChange'] as const;
export const CheckInKind = z.enum(CHECK_IN_KINDS);
export type CheckInKind = z.infer<typeof CheckInKind>;

/** Where an expenditure estimate came from: the adaptive model or the BMR × PAL formula. */
export const TDEE_SOURCES = ['adaptive', 'formula'] as const;
export const TdeeSource = z.enum(TDEE_SOURCES);
export type TdeeSource = z.infer<typeof TdeeSource>;

export const TdeeEstimate = z.looseObject({
  estimateKcal: z.number().min(0),
  /** One standard deviation of the estimate, for the ± range. */
  sdKcal: z.number().min(0),
  source: TdeeSource,
});
export type TdeeEstimate = z.infer<typeof TdeeEstimate>;

/** What the decision was based on, for "why this number": the rule version and the numbers used. */
export const CheckInInputs = z.looseObject({ ruleVersion: z.int().min(1) });
export type CheckInInputs = z.infer<typeof CheckInInputs>;

export const checkInShape = {
  effectiveFrom: Day,
  kind: CheckInKind,
  /** The targets goal when the decision was made, so history explains each number. */
  goal: Goal,
  targets: DailyTargets,
  tdee: TdeeEstimate.nullable(),
  inputs: CheckInInputs,
  note: Note,
};

export const CheckInFields = z.looseObject(checkInShape);
export type CheckInFields = z.infer<typeof CheckInFields>;

export const CheckIn = withEnvelope(checkInShape);
export type CheckIn = z.infer<typeof CheckIn>;

export const checkIns = defineTable({
  name: 'checkIns',
  version: 1,
  fields: CheckInFields,
  record: CheckIn,
  fieldNames: Object.keys(checkInShape),
  writeGroups: {},
  logicalKey: null,
  defaults: { tdee: null, note: '' },
});
