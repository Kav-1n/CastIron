/** `diaryEntries`: one logged food (ARCHITECTURE §4.9 Nutrition). */
import { z } from '../zod.ts';
import {
  Day,
  EpochMs,
  Name,
  Note,
  Uuid,
  checkNutritionSnapshot,
  nutritionSnapshotShape,
} from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/** Links the entries created by logging one saved meal or multi-add, so they can be shown and moved together. */
export const DiaryEntryGroup = z.looseObject({ id: Uuid, label: Name });
export type DiaryEntryGroup = z.infer<typeof DiaryEntryGroup>;

export const diaryEntryShape = {
  ...nutritionSnapshotShape,
  day: Day,
  loggedAt: EpochMs,
  /** A `settings.diary.sections` id, or null in timeline mode. */
  sectionId: Uuid.nullable(),
  group: DiaryEntryGroup.nullable(),
  note: Note,
  flags: z.looseObject({
    /** The source failed a plausibility check: show "Check the label". */
    checkLabel: z.boolean(),
    /** The user marked the amount as a guess. */
    estimated: z.boolean(),
  }),
};

const DiaryEntryFieldsBase = z.looseObject(diaryEntryShape);
export type DiaryEntryFields = z.infer<typeof DiaryEntryFieldsBase>;
/** All snapshot fields sit in the `g:nutrition` write group, so the snapshot rules stay inside one unit. */
export const DiaryEntryFields = DiaryEntryFieldsBase.superRefine(checkNutritionSnapshot);

export const DiaryEntry = withEnvelope(diaryEntryShape).superRefine(checkNutritionSnapshot);
export type DiaryEntry = z.infer<typeof DiaryEntry>;

export const diaryEntries = defineTable({
  name: 'diaryEntries',
  version: 1,
  fields: DiaryEntryFields,
  record: DiaryEntry,
  fieldNames: Object.keys(diaryEntryShape),
  writeGroups: {
    'g:placement': ['day', 'loggedAt', 'sectionId'],
    'g:nutrition': [
      'foodKey',
      'source',
      'name',
      'brand',
      'qty',
      'unit',
      'portionLabel',
      'per',
      'resolvedQty',
      'portions',
      'totals',
    ],
  },
  logicalKey: null,
  defaults: {
    brand: null,
    portionLabel: null,
    portions: [],
    sectionId: null,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  },
});
