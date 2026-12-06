/** `waterLogs`: one record per water tap (ARCHITECTURE §4.9 Nutrition, NU-5). */
import { z } from '../zod.ts';
import { Day, EpochMs, VOLUME_UNITS, measure } from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

export const waterLogShape = {
  day: Day,
  loggedAt: EpochMs,
  /** The amount as entered, in ml or US fl oz (> 0). */
  amount: measure(VOLUME_UNITS, { gt: 0 }),
};

export const WaterLogFields = z.looseObject(waterLogShape);
export type WaterLogFields = z.infer<typeof WaterLogFields>;

export const WaterLog = withEnvelope(waterLogShape);
export type WaterLog = z.infer<typeof WaterLog>;

export const waterLogs = defineTable({
  name: 'waterLogs',
  version: 1,
  fields: WaterLogFields,
  record: WaterLog,
  fieldNames: Object.keys(waterLogShape),
  writeGroups: { 'g:placement': ['day', 'loggedAt'] },
  logicalKey: null,
  defaults: {},
});
