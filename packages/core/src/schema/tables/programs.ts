/** `programs`: a schedule of routines over weeks (ARCHITECTURE §4.9 Training). */
import { z } from '../zod.ts';
import { Day, Name, Uuid, Weekday } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/** Most routines one program cycles through. */
export const PROGRAM_ROUTINES_MAX = 14;

export const PROGRAM_TEMPLATES = ['ppl6', 'upperLower4', 'fullBody3', '531', 'gzclp'] as const;
export const ProgramTemplate = z.enum(PROGRAM_TEMPLATES);
export type ProgramTemplate = z.infer<typeof ProgramTemplate>;

/** Train on fixed weekdays (0 = Sunday), unique, at least one. */
export const WeekdaySchedule = z
  .looseObject({
    type: z.literal('weekdays'),
    days: z.array(Weekday).min(1).max(7),
  })
  .superRefine((schedule, ctx) => {
    checkUnique(schedule.days, (day) => day, ctx, ['days'], 'weekday');
  });

/** Do the next routine whenever the user trains. */
export const RotationSchedule = z.looseObject({ type: z.literal('rotation') });

export const ProgramSchedule = z.discriminatedUnion('type', [WeekdaySchedule, RotationSchedule]);
export type ProgramSchedule = z.infer<typeof ProgramSchedule>;

export const programShape = {
  name: Name.min(1),
  /** The built-in template it was created from, or null for a custom program. */
  templateId: ProgramTemplate.nullable(),
  /** The routines in schedule order; a routine may appear more than once. */
  routineIds: z.array(Uuid).max(PROGRAM_ROUTINES_MAX),
  schedule: ProgramSchedule,
  startDay: Day,
  deloadEveryWeeks: z.int().min(1).max(52).nullable(),
  active: z.boolean(),
  endedDay: Day.nullable(),
  /** Loose per-template state, such as 5/3/1 training maxes or GZCLP stages. */
  schemeState: z.looseObject({}),
};

export const ProgramFields = z.looseObject(programShape);
export type ProgramFields = z.infer<typeof ProgramFields>;

export const Program = withEnvelope(programShape);
export type Program = z.infer<typeof Program>;

export const programs = defineTable({
  name: 'programs',
  version: 1,
  fields: ProgramFields,
  record: Program,
  fieldNames: Object.keys(programShape),
  writeGroups: {},
  logicalKey: null,
  defaults: {
    templateId: null,
    routineIds: [],
    schedule: { type: 'rotation' },
    deloadEveryWeeks: null,
    active: false,
    endedDay: null,
    schemeState: {},
  },
});
