/**
 * `dayStatus`: whether a diary day is complete, for adaptive TDEE (ARCHITECTURE §4.9 Nutrition, NU-6).
 * Logical key `day`: one live record per day (§4.10).
 */
import { z } from '../zod.ts';
import { Day, Note } from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

export const dayStatusShape = {
  day: Day,
  /**
   * true or false when the user decided; null for automatic, where `core/nutrition` decides whether the day
   * "looks incomplete".
   */
  complete: z.boolean().nullable(),
  note: Note,
};

export const DayStatusFields = z.looseObject(dayStatusShape);
export type DayStatusFields = z.infer<typeof DayStatusFields>;

export const DayStatus = withEnvelope(dayStatusShape);
export type DayStatus = z.infer<typeof DayStatus>;

export const dayStatus = defineTable({
  name: 'dayStatus',
  version: 1,
  fields: DayStatusFields,
  record: DayStatus,
  fieldNames: Object.keys(dayStatusShape),
  writeGroups: {},
  logicalKey: 'day',
  defaults: { complete: null, note: '' },
});
