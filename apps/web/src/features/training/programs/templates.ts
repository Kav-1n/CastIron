/**
 * Five evidence-based starter program templates (PRD PG-2, PG-8, ON-3; B6b-1 deliverable 3).
 *
 * Binding invariant:
 * - Every exercise ID across the 5 templates is in B1d's `TEMPLATE_EXERCISE_IDS` (22 IDs),
 *   and every ID in `TEMPLATE_EXERCISE_IDS` is used by at least one template.
 * - `fullBody3` passes the ≥ 50% (rounded up) per-routine coverage rule at the `bodyweight` preset.
 * - `531` and `gzclp` require `BARBELL_PROGRAM_REQUIREMENT` (barbell, rack, bench).
 */
import type {
  ExerciseId,
  PlannedSet,
  ProgramSchedule,
  ProgramTemplate,
  ProgressionRule,
} from '@castiron/core/schema';

export interface TemplateSlotSpec {
  readonly exerciseId: ExerciseId;
  readonly sets: number;
  readonly repMin: number;
  readonly repMax: number;
  readonly rir: number | null;
  readonly rule: ProgressionRule;
  readonly notes?: string;
}

export interface TemplateRoutineSpec {
  readonly name: string;
  readonly notes: string;
  readonly slots: readonly TemplateSlotSpec[];
}

export interface ProgramTemplateSpec {
  readonly id: ProgramTemplate;
  readonly name: string;
  readonly shortName: string;
  readonly daysPerWeek: 3 | 4 | 6;
  readonly summary: string;
  readonly progressionSummary: string;
  readonly defaultSchedule: ProgramSchedule;
  readonly defaultDeloadEveryWeeks: number | null;
  readonly requiresBarbellKit: boolean;
  readonly neverDisabled: boolean;
  readonly routines: readonly TemplateRoutineSpec[];
}

export function buildPlannedSets(spec: TemplateSlotSpec): PlannedSet[] {
  return Array.from({ length: spec.sets }, () => ({
    kind: 'working' as const,
    reps: { min: spec.repMin, max: spec.repMax },
    load: null,
    rir: spec.rir,
    durationSec: null,
    distance: null,
  }));
}

export const PROGRAM_TEMPLATE_SPECS: Readonly<Record<ProgramTemplate, ProgramTemplateSpec>> = {
  fullBody3: {
    id: 'fullBody3',
    name: 'Full Body 3-day',
    shortName: 'Full Body',
    daysPerWeek: 3,
    summary: '3 full-body sessions hitting every major muscle group at least twice a week.',
    progressionSummary: 'Linear on compounds, double progression on accessories',
    defaultSchedule: { type: 'weekdays', days: [1, 3, 5] },
    defaultDeloadEveryWeeks: 6,
    requiresBarbellKit: false,
    neverDisabled: true,
    routines: [
      {
        name: 'Full Body A',
        notes: 'Squat, bench and posterior-chain focus.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Squat',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'linear',
          },
          {
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'linear',
          },
          {
            exerciseId: 'fx:Bent_Over_Barbell_Row',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Romanian_Deadlift',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Face_Pull',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Hanging_Leg_Raise',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Full Body B',
        notes: 'Hinge, overhead press and arms focus.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Deadlift',
            sets: 3,
            repMin: 5,
            repMax: 5,
            rir: 2,
            rule: 'linear',
          },
          {
            exerciseId: 'fx:Barbell_Shoulder_Press',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'linear',
          },
          {
            exerciseId: 'fx:Close-Grip_Front_Lat_Pulldown',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Leg_Press',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:EZ-Bar_Skullcrusher',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Calf_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Full Body C',
        notes: 'Front squat, incline press and unilateral balance.',
        slots: [
          {
            exerciseId: 'fx:Front_Barbell_Squat',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Incline_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Cable_Rows',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Lying_Leg_Curls',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Side_Lateral_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Hanging_Leg_Raise',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
    ],
  },

  upperLower4: {
    id: 'upperLower4',
    name: 'Upper/Lower 4-day',
    shortName: 'Upper/Lower',
    daysPerWeek: 4,
    summary: 'Balanced 4-day split training upper and lower body twice a week.',
    progressionSummary: 'Double progression (8–12 / 6–8 reps)',
    defaultSchedule: { type: 'weekdays', days: [1, 2, 4, 5] },
    defaultDeloadEveryWeeks: 5,
    requiresBarbellKit: false,
    neverDisabled: false,
    routines: [
      {
        name: 'Upper A',
        notes: 'Horizontal press and row lead.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Bent_Over_Barbell_Row',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Dumbbell_Shoulder_Press',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Close-Grip_Front_Lat_Pulldown',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Curl',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Lower A',
        notes: 'Back squat and Romanian deadlift lead.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Squat',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Romanian_Deadlift',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Leg_Press',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Lying_Leg_Curls',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Calf_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Upper B',
        notes: 'Incline press, vertical pull and arm accessories.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Incline_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Pullups',
            sets: 3,
            repMin: 6,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Dumbbell_Bench_Press',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Cable_Rows',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Side_Lateral_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:EZ-Bar_Skullcrusher',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Lower B',
        notes: 'Deadlift, front squat and core.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Deadlift',
            sets: 3,
            repMin: 5,
            repMax: 6,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Front_Barbell_Squat',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Leg_Extensions',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Lying_Leg_Curls',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Hanging_Leg_Raise',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
    ],
  },

  ppl6: {
    id: 'ppl6',
    name: 'Push / Pull / Legs 6-day',
    shortName: 'PPL 6-day',
    daysPerWeek: 6,
    summary: 'High-volume 6-day hypertrophy split hitting every pattern twice weekly.',
    progressionSummary: 'Double progression',
    defaultSchedule: { type: 'weekdays', days: [1, 2, 3, 4, 5, 6] },
    defaultDeloadEveryWeeks: 5,
    requiresBarbellKit: false,
    neverDisabled: false,
    routines: [
      {
        name: 'Push A',
        notes: 'Barbell bench and overhead press focus.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Shoulder_Press',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Incline_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Side_Lateral_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:EZ-Bar_Skullcrusher',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Pull A',
        notes: 'Deadlift, vertical pull and rear delts.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Deadlift',
            sets: 3,
            repMin: 5,
            repMax: 6,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Pullups',
            sets: 3,
            repMin: 6,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Cable_Rows',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Face_Pull',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Curl',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Legs A',
        notes: 'Back squat and posterior chain.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Squat',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Romanian_Deadlift',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Leg_Extensions',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Lying_Leg_Curls',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Calf_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Push B',
        notes: 'Dumbbell pressing and shoulder hypertrophy.',
        slots: [
          {
            exerciseId: 'fx:Dumbbell_Bench_Press',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Dumbbell_Shoulder_Press',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Incline_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Side_Lateral_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:EZ-Bar_Skullcrusher',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Pull B',
        notes: 'Barbell row and lat pulldown focus.',
        slots: [
          {
            exerciseId: 'fx:Bent_Over_Barbell_Row',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Close-Grip_Front_Lat_Pulldown',
            sets: 3,
            repMin: 8,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Cable_Rows',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Face_Pull',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Curl',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: 'Legs B',
        notes: 'Front squat, leg press and core.',
        slots: [
          {
            exerciseId: 'fx:Front_Barbell_Squat',
            sets: 3,
            repMin: 6,
            repMax: 8,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Romanian_Deadlift',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Leg_Press',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Lying_Leg_Curls',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Hanging_Leg_Raise',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
    ],
  },

  '531': {
    id: '531',
    name: '5/3/1 4-day',
    shortName: '5/3/1',
    daysPerWeek: 4,
    summary: '4-week submaximal wave progression around Squat, Bench, Deadlift and OHP.',
    progressionSummary: '4-week Training Max waves with Week 4 deload',
    defaultSchedule: { type: 'weekdays', days: [1, 2, 4, 5] },
    defaultDeloadEveryWeeks: 4,
    requiresBarbellKit: true,
    neverDisabled: false,
    routines: [
      {
        name: '5/3/1 Squat',
        notes: 'Main squat wave plus lower-body assistance.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Squat',
            sets: 3,
            repMin: 5,
            repMax: 5,
            rir: 2,
            rule: 'none',
            notes: '5/3/1 main lift — load set from your Training Max.',
          },
          {
            exerciseId: 'fx:Leg_Press',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Lying_Leg_Curls',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Hanging_Leg_Raise',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: '5/3/1 Bench',
        notes: 'Main bench wave plus upper-body assistance.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 5,
            repMax: 5,
            rir: 2,
            rule: 'none',
            notes: '5/3/1 main lift — load set from your Training Max.',
          },
          {
            exerciseId: 'fx:Dumbbell_Bench_Press',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Bent_Over_Barbell_Row',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Face_Pull',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: '5/3/1 Deadlift',
        notes: 'Main deadlift wave plus posterior-chain assistance.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Deadlift',
            sets: 3,
            repMin: 5,
            repMax: 5,
            rir: 2,
            rule: 'none',
            notes: '5/3/1 main lift — load set from your Training Max.',
          },
          {
            exerciseId: 'fx:Romanian_Deadlift',
            sets: 3,
            repMin: 8,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Leg_Extensions',
            sets: 3,
            repMin: 10,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Seated_Calf_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
        ],
      },
      {
        name: '5/3/1 OHP',
        notes: 'Main overhead press wave plus back and arm assistance.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Shoulder_Press',
            sets: 3,
            repMin: 5,
            repMax: 5,
            rir: 2,
            rule: 'none',
            notes: '5/3/1 main lift — load set from your Training Max.',
          },
          {
            exerciseId: 'fx:Pullups',
            sets: 3,
            repMin: 6,
            repMax: 10,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Side_Lateral_Raise',
            sets: 3,
            repMin: 12,
            repMax: 15,
            rir: 2,
            rule: 'double',
          },
          {
            exerciseId: 'fx:Barbell_Curl',
            sets: 3,
            repMin: 10,
            repMax: 12,
            rir: 2,
            rule: 'double',
          },
        ],
      },
    ],
  },

  gzclp: {
    id: 'gzclp',
    name: 'GZCLP 4-day',
    shortName: 'GZCLP',
    daysPerWeek: 4,
    summary: 'Structured T1/T2/T3 linear progression ideal for building barbell strength.',
    progressionSummary: 'T1 5×3+ → 6×2+ → 10×1+, T2 3×10 → 3×8 → 3×6, T3 3×15',
    defaultSchedule: { type: 'weekdays', days: [1, 2, 4, 5] },
    defaultDeloadEveryWeeks: null,
    requiresBarbellKit: true,
    neverDisabled: false,
    routines: [
      {
        name: 'GZCLP Day 1',
        notes: 'T1 Squat · T2 Bench · T3 Lat Pulldown.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Squat',
            sets: 5,
            repMin: 3,
            repMax: 3,
            rir: 1,
            rule: 'none',
            notes: 'T1 main lift.',
          },
          {
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 10,
            repMax: 10,
            rir: 2,
            rule: 'none',
            notes: 'T2 compound lift.',
          },
          {
            exerciseId: 'fx:Close-Grip_Front_Lat_Pulldown',
            sets: 3,
            repMin: 15,
            repMax: 15,
            rir: 2,
            rule: 'double',
            notes: 'T3 accessory.',
          },
        ],
      },
      {
        name: 'GZCLP Day 2',
        notes: 'T1 OHP · T2 Deadlift · T3 Cable Row.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Shoulder_Press',
            sets: 5,
            repMin: 3,
            repMax: 3,
            rir: 1,
            rule: 'none',
            notes: 'T1 main lift.',
          },
          {
            exerciseId: 'fx:Barbell_Deadlift',
            sets: 3,
            repMin: 10,
            repMax: 10,
            rir: 2,
            rule: 'none',
            notes: 'T2 compound lift.',
          },
          {
            exerciseId: 'fx:Seated_Cable_Rows',
            sets: 3,
            repMin: 15,
            repMax: 15,
            rir: 2,
            rule: 'double',
            notes: 'T3 accessory.',
          },
        ],
      },
      {
        name: 'GZCLP Day 3',
        notes: 'T1 Bench · T2 Squat · T3 Lat Pulldown.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            sets: 5,
            repMin: 3,
            repMax: 3,
            rir: 1,
            rule: 'none',
            notes: 'T1 main lift.',
          },
          {
            exerciseId: 'fx:Barbell_Squat',
            sets: 3,
            repMin: 10,
            repMax: 10,
            rir: 2,
            rule: 'none',
            notes: 'T2 compound lift.',
          },
          {
            exerciseId: 'fx:Close-Grip_Front_Lat_Pulldown',
            sets: 3,
            repMin: 15,
            repMax: 15,
            rir: 2,
            rule: 'double',
            notes: 'T3 accessory.',
          },
        ],
      },
      {
        name: 'GZCLP Day 4',
        notes: 'T1 Deadlift · T2 OHP · T3 Cable Row.',
        slots: [
          {
            exerciseId: 'fx:Barbell_Deadlift',
            sets: 5,
            repMin: 3,
            repMax: 3,
            rir: 1,
            rule: 'none',
            notes: 'T1 main lift.',
          },
          {
            exerciseId: 'fx:Barbell_Shoulder_Press',
            sets: 3,
            repMin: 10,
            repMax: 10,
            rir: 2,
            rule: 'none',
            notes: 'T2 compound lift.',
          },
          {
            exerciseId: 'fx:Seated_Cable_Rows',
            sets: 3,
            repMin: 15,
            repMax: 15,
            rir: 2,
            rule: 'double',
            notes: 'T3 accessory.',
          },
        ],
      },
    ],
  },
};

export const ORDERED_PROGRAM_TEMPLATES: readonly ProgramTemplateSpec[] = [
  PROGRAM_TEMPLATE_SPECS.fullBody3,
  PROGRAM_TEMPLATE_SPECS.upperLower4,
  PROGRAM_TEMPLATE_SPECS.ppl6,
  PROGRAM_TEMPLATE_SPECS.gzclp,
  PROGRAM_TEMPLATE_SPECS['531'],
];

/** Returns all unique catalog exercise IDs referenced across all 5 starter templates. */
export function collectTemplateExerciseIds(): Set<string> {
  const ids = new Set<string>();
  for (const template of ORDERED_PROGRAM_TEMPLATES) {
    for (const routine of template.routines) {
      for (const slot of routine.slots) {
        ids.add(slot.exerciseId);
      }
    }
  }
  return ids;
}
