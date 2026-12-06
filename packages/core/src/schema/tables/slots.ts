/**
 * The set and slot vocabulary shared by `routines` (planned sets), `workouts` (the planned-prescription snapshot)
 * and `sets` (performed sets) (ARCHITECTURE §4.9 Training). One module, so the table modules import it and not
 * each other.
 */
import { z } from '../zod.ts';
import { DISTANCE_UNITS, MASS_UNITS, measure } from '../common.ts';

export const SET_KINDS = ['warmup', 'working', 'drop', 'failure'] as const;
export const SetKind = z.enum(SET_KINDS);
export type SetKind = z.infer<typeof SetKind>;

/** Most reps one set records. */
export const SET_REPS_MAX = 1000;
/** Longest timed set, in seconds (24 h). */
export const SET_DURATION_SEC_MAX = 86_400;

/** Reps in reserve, 0–10 (halves allowed). */
export const Rir = z.number().min(0).max(10);
/** Rate of perceived exertion, 1–10 (halves allowed). */
export const Rpe = z.number().min(1).max(10);

/** A load: negative means assistance (§4.9 `sets.weight`). */
export const Load = measure(MASS_UNITS);
export type Load = z.infer<typeof Load>;

/** Longest superset label, such as "A". */
export const SUPERSET_GROUP_MAX = 40;
/** Longest rest between sets, in seconds. */
export const SLOT_REST_SEC_MAX = 3600;
/**
 * Most planned sets per slot (routines and workouts). Being within this and the slot maximum does not guarantee a
 * record fits: the write path throws `RecordTooLargeError` when the stamped record is over `MAX_RECORD_BYTES`.
 */
export const PLANNED_SETS_MAX = 20;
/**
 * Longest note on one exercise slot (routines and workouts), shorter than a whole-record note (`NOTE_MAX`) so that
 * 40 slots of notes can't fill a record on their own (A1v §7).
 */
export const SLOT_NOTE_MAX = 500;

/** A note on one exercise slot. */
export const SlotNote = z.string().max(SLOT_NOTE_MAX);

/** A superset label shared by the slots done back to back, or null. */
export const SupersetGroup = z.string().min(1).max(SUPERSET_GROUP_MAX).nullable();

/** A rest override in seconds, or null for the default. */
export const SlotRestSec = z.int().min(0).max(SLOT_REST_SEC_MAX).nullable();

/** A rep target or range; `min` ≤ `max`. */
export const RepRange = z
  .looseObject({
    min: z.int().min(0).max(SET_REPS_MAX),
    max: z.int().min(0).max(SET_REPS_MAX),
  })
  .superRefine((range, ctx) => {
    if (range.min > range.max) {
      ctx.addIssue({ code: 'custom', path: ['max'], message: 'max must be at least min' });
    }
  });
export type RepRange = z.infer<typeof RepRange>;

/** One planned set: what a routine prescribes, and what a workout snapshotted when it started. */
export const PlannedSet = z.looseObject({
  kind: SetKind,
  reps: RepRange.nullable(),
  load: Load.nullable(),
  rir: Rir.nullable(),
  durationSec: z.number().min(0).max(SET_DURATION_SEC_MAX).nullable(),
  /** Target distance for carries and cardio, or null. */
  distance: measure(DISTANCE_UNITS, { gt: 0 }).nullable(),
});
export type PlannedSet = z.infer<typeof PlannedSet>;
