/**
 * Pure unit tests for B6b-1:
 * - Routine K17 worst-case size guard (using B6a's `worstCaseWorkoutBytes`)
 * - Five starter templates (`TEMPLATE_EXERCISE_IDS` exact set equality + fixture catalog resolution)
 * - 5/3/1 wave & cycle math (+10% cap, deload no-advance) and GZCLP T1/T2 stage transitions
 * - Weekday & rotation schedule math, Skip day, DST week, future startDay, 100,000 clamp, 90-day prune
 * - Progression reason copy (all 9 codes + unknown + null, kg/lb/de-DE, `{rpe}` never NaN)
 * - Per-hand dumbbell progression, `rpeBackoff`, completed-only exposures
 * - PG-8 `programs/adapt.ts`: slot rules, coverage across all 4 presets, 531/GZCLP barbell guard,
 *   all 9 recommendation cells + both fallback branches, fit-line copy
 * - Zod-free route search parsers (`parseRoutinesSearch`, `parseProgramDetailSearch`)
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GYM_ID,
  MAX_RECORD_BYTES,
  PLANNED_SETS_MAX,
  PROGRAM_DAY_INDEX_MAX,
  PROGRAM_TEMPLATES,
  ROUTINE_EXERCISES_MAX,
  SETTINGS_DEFAULTS,
  SLOT_NOTE_MAX,
  type CatalogExercise,
  type GymProfile,
  type PlannedSet,
  type RoutineExercise,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import {
  GYM_PRESET_IDS,
  TEMPLATE_EXERCISE_IDS,
  gymFromPreset,
  type SubstitutionCandidate,
} from '@castiron/core/training';
import { formatSuggestionReason, PG8_PROGRAM_COPY, ROUTINE_COPY } from '../progression/copy';
import {
  buildExerciseExposures,
  computeRpeBackoffLoad,
  computeWorkoutSlotTarget,
} from '../progression/engine';
import {
  advance531Cycle,
  advance531OnWorkoutComplete,
  advanceGzclpLift,
  advanceGzclpOnWorkoutComplete,
  default531TrainingMaxes,
  defaultGzclpState,
  prescribe531Sets,
  prescribeGzclpSets,
  week531ForDayIndex,
  type SchemeState531,
} from '../progression/schemes';
import { prefillExerciseSlot } from '../logger/prefill';
import {
  parseProgramDetailSearch,
  parseRoutinesSearch,
  ROUTE_PROGRAM_TEMPLATES,
  SEARCH_PARAM_MAX,
} from '../routes';
import { validateRoutineSizeGuard } from '../routines/sizeGuard';
import { worstCaseWorkoutBytes } from '../sizeGuards';
import {
  adaptRoutineSlotsToGym,
  baseRecommendedTemplate,
  evaluateTemplateForGym,
  recommendTemplateForGym,
  type AdaptCandidate,
  type ExperienceLevel,
  type TemplateGymEvaluation,
  type TrainingDaysChoice,
} from './adapt';
import {
  buildRotationAdvanceSchemeState,
  buildSkippedSchemeState,
  pruneSkippedDays,
  readSkippedDays,
  resolveUpNext,
  weekdayProgramDayIndex,
} from './schedule';
import { collectTemplateExerciseIds, PROGRAM_TEMPLATE_SPECS } from './templates';
import { catalogRowToExercise } from '../data';
import { makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';

// Load real fixture catalog (tools/data/fixtures/exercises.json) relative to this file so tests pass from repo root or apps/web.
const fixtureCatalogPath = resolve(
  import.meta.dirname,
  '../../../../../../tools/data/fixtures/exercises.json',
);
const fixtureCatalog = JSON.parse(readFileSync(fixtureCatalogPath, 'utf8')) as {
  readonly exercises: readonly CatalogExercise[];
};
const fixtureLookup = new Map<string, SubstitutionCandidate>(
  fixtureCatalog.exercises.map((ex) => [ex.id, ex]),
);

function makePlannedSet(overrides: Partial<PlannedSet> = {}): PlannedSet {
  return {
    kind: 'working',
    reps: { min: 8, max: 12 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
    ...overrides,
  };
}

function makeRoutineSlot(idx: number, setCount: number, noteLen = 0): RoutineExercise {
  return {
    key: makeUuid(1000 + idx),
    exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
    supersetGroup: null,
    restSec: 90,
    notes: 'x'.repeat(noteLen),
    sets: Array.from({ length: setCount }, () => makePlannedSet()),
    progression: { rule: 'double', increment: null },
  };
}

describe('B6b-1 routine K17 worst-case size guard', () => {
  it('[PG-1] enforces 31-slot cap, 21-set cap, 30×2 pass, and exact n / n+1 40 KB boundary using worstCaseWorkoutBytes', () => {
    // 31 slots blocked
    const slots31 = Array.from({ length: ROUTINE_EXERCISES_MAX + 1 }, (_, i) =>
      makeRoutineSlot(i, 1, 0),
    );
    const res31 = validateRoutineSizeGuard({
      name: 'Too many',
      folder: '',
      notes: '',
      archived: false,
      exercises: slots31,
    });
    expect(res31.ok).toBe(false);
    if (!res31.ok) {
      expect(res31.code).toBe('maxExercises');
      expect(res31.reason).toBe(ROUTINE_COPY.maxExercises);
    }

    // 21 planned sets blocked
    const sets21 = [makeRoutineSlot(0, PLANNED_SETS_MAX + 1, 0)];
    const res21 = validateRoutineSizeGuard({
      name: 'Too many sets',
      folder: '',
      notes: '',
      archived: false,
      exercises: sets21,
    });
    expect(res21.ok).toBe(false);
    if (!res21.ok) {
      expect(res21.code).toBe('maxPlannedSets');
      expect(res21.reason).toBe(ROUTINE_COPY.maxPlannedSets);
    }

    // 30 slots × 2 sets with 500-char slot notes MUST pass (K17)
    const slots30x2 = Array.from({ length: ROUTINE_EXERCISES_MAX }, (_, i) =>
      makeRoutineSlot(i, 2, SLOT_NOTE_MAX),
    );
    const res30x2 = validateRoutineSizeGuard({
      name: 'Heavy routine',
      folder: 'Split',
      notes: '',
      archived: false,
      exercises: slots30x2,
    });
    expect(res30x2.ok).toBe(true);

    // Find largest n (sets per slot) that passes for 30 slots with 500-char slot notes
    let maxPassingN = 0;
    for (let n = 1; n <= PLANNED_SETS_MAX; n += 1) {
      const candidate = {
        name: 'Boundary routine',
        folder: '',
        notes: '',
        archived: false,
        exercises: Array.from({ length: ROUTINE_EXERCISES_MAX }, (_, i) =>
          makeRoutineSlot(i, n, SLOT_NOTE_MAX),
        ),
      };
      const check = validateRoutineSizeGuard(candidate);
      if (check.ok) {
        maxPassingN = n;
        expect(check.worstCaseWorkoutBytes).toBe(worstCaseWorkoutBytes(candidate));
        expect(check.worstCaseWorkoutBytes).toBeLessThanOrEqual(MAX_RECORD_BYTES);
      } else {
        break;
      }
    }
    expect(maxPassingN).toBeGreaterThanOrEqual(2);
    expect(maxPassingN).toBeLessThan(PLANNED_SETS_MAX);

    // n + 1 MUST fail with the exact 40 KB copy
    const overCandidate = {
      name: 'Boundary routine',
      folder: '',
      notes: '',
      archived: false,
      exercises: Array.from({ length: ROUTINE_EXERCISES_MAX }, (_, i) =>
        makeRoutineSlot(i, maxPassingN + 1, SLOT_NOTE_MAX),
      ),
    };
    const overRes = validateRoutineSizeGuard(overCandidate);
    expect(overRes.ok).toBe(false);
    if (!overRes.ok) {
      expect(overRes.code).toBe('maxBytes');
      expect(overRes.reason).toBe(ROUTINE_COPY.maxBytes);
    }
  });
});

describe('B6b-1 starter program templates', () => {
  it('[PG-2] uses the exact 22 TEMPLATE_EXERCISE_IDS set and every ID resolves in fixture catalog', () => {
    const used = collectTemplateExerciseIds();
    const expected = new Set(TEMPLATE_EXERCISE_IDS);
    expect(used).toEqual(expected);
    for (const id of used) {
      expect(fixtureLookup.has(id)).toBe(true);
    }
  });

  it('[PG-2] default weekdays match spec for ppl6, upperLower4, and fullBody3', () => {
    expect(PROGRAM_TEMPLATE_SPECS.ppl6.defaultSchedule).toEqual({
      type: 'weekdays',
      days: [1, 2, 3, 4, 5, 6],
    });
    expect(PROGRAM_TEMPLATE_SPECS.upperLower4.defaultSchedule).toEqual({
      type: 'weekdays',
      days: [1, 2, 4, 5],
    });
    expect(PROGRAM_TEMPLATE_SPECS.fullBody3.defaultSchedule).toEqual({
      type: 'weekdays',
      days: [1, 3, 5],
    });
    expect(PROGRAM_TEMPLATE_SPECS['531'].defaultDeloadEveryWeeks).toBe(4);
  });
});

describe('B6b-1 5/3/1 wave & cycle math and GZCLP stage transitions', () => {
  it('[PG-2] [PG-4] prescribes 5/3/1 Weeks 1–4 rounded with roundLoadDownOnTie and caps cycle TM gain at +10%', () => {
    const tm = { value: 100, unit: 'kg' as const };
    const w1 = prescribe531Sets(tm, 1);
    const w2 = prescribe531Sets(tm, 2);
    const w3 = prescribe531Sets(tm, 3);
    const w4 = prescribe531Sets(tm, 4);

    expect(w1?.sets.map((s) => [s.load?.value, s.reps?.min])).toEqual([
      [65, 5],
      [75, 5],
      [85, 5],
    ]);
    expect(w1?.suggestion.reason).toBe('wave531');

    expect(w2?.sets.map((s) => [s.load?.value, s.reps?.min])).toEqual([
      [70, 3],
      [80, 3],
      [90, 3],
    ]);
    expect(w3?.sets.map((s) => [s.load?.value, s.reps?.min])).toEqual([
      [75, 5],
      [85, 3],
      [95, 1],
    ]);
    expect(w4?.sets.map((s) => [s.load?.value, s.reps?.min])).toEqual([
      [40, 5],
      [50, 5],
      [60, 5],
    ]);
    expect(w4?.isDeloadWeek).toBe(true);
    expect(w4?.suggestion.reason).toBe('deload');

    // Cycle advance: +2.5 kg upper, +5 kg lower, capped at +10% (30 kg lower gains at most 3 kg -> 33 kg)
    const state: SchemeState531 = {
      kind: '531',
      cycle: 1,
      trainingMaxes: {
        squat: { value: 30, unit: 'kg' },
        bench: { value: 60, unit: 'kg' },
        deadlift: { value: 120, unit: 'kg' },
        ohp: { value: 20, unit: 'kg' },
      },
      completedWeek3Lifts: [],
    };
    const next = advance531Cycle(state);
    expect(next.cycle).toBe(2);
    expect(next.trainingMaxes.squat.value).toBe(33); // 30 + min(5, 3)
    expect(next.trainingMaxes.bench.value).toBe(62.5); // 60 + 2.5
    expect(next.trainingMaxes.deadlift.value).toBe(125); // 120 + 5
    expect(next.trainingMaxes.ohp.value).toBe(22); // 20 + min(2.5, 2)

    // Deload sessions never advance 5/3/1
    const deloadRes = advance531OnWorkoutComplete(state, {
      isDeload: true,
      programDayIndex: 8,
      routinesPerWeek: 4,
      completedExerciseIds: ['fx:Barbell_Squat'],
    });
    expect(deloadRes.changed).toBe(false);
    expect(deloadRes.next.cycle).toBe(1);

    // Week 4 (index 12..15) never advances 5/3/1
    expect(week531ForDayIndex(12, 4)).toBe(4);
    const w4Res = advance531OnWorkoutComplete(state, {
      isDeload: false,
      programDayIndex: 12,
      routinesPerWeek: 4,
      completedExerciseIds: ['fx:Barbell_Squat'],
    });
    expect(w4Res.changed).toBe(false);

    // Completing all 4 main lifts in Week 3 advances the cycle
    let cur = state;
    for (const [idx, exId] of [
      'fx:Barbell_Squat',
      'fx:Barbell_Bench_Press_-_Medium_Grip',
      'fx:Barbell_Deadlift',
      'fx:Barbell_Shoulder_Press',
    ].entries()) {
      const r = advance531OnWorkoutComplete(cur, {
        isDeload: false,
        programDayIndex: 8 + idx,
        routinesPerWeek: 4,
        completedExerciseIds: [exId],
      });
      expect(r.changed).toBe(true);
      cur = r.next;
    }
    expect(cur.cycle).toBe(2);
    expect(cur.trainingMaxes.deadlift.value).toBe(125);
  });

  it('[PG-2] [PG-4] transitions GZCLP T1 (5×3+ → 6×2+ → 10×1+ → 85% reset) and T2 (3×10 → 3×8 → 3×6 → reset + inc), ignoring deloads', () => {
    const start = defaultGzclpState('kg');
    const t1 = start.t1.squat; // 60 kg, stage 0
    expect(prescribeGzclpSets('t1', t1)?.sets).toHaveLength(5);
    expect(prescribeGzclpSets('t1', t1)?.suggestion.reason).toBe('gzclpStage');

    // T1 success -> +5 kg (capped at 10% = 6 kg -> 65 kg), stays stage 0
    const t1Win = advanceGzclpLift('t1', 'squat', t1, true);
    expect(t1Win).toEqual({ load: { value: 65, unit: 'kg' }, stage: 0 });

    // T1 fail progression: stage 0 -> 1 -> 2 -> 85% reset to stage 0
    const s1 = advanceGzclpLift(
      't1',
      'squat',
      { load: { value: 100, unit: 'kg' }, stage: 0 },
      false,
    );
    expect(s1.stage).toBe(1);
    expect(prescribeGzclpSets('t1', s1)?.sets).toHaveLength(6);
    expect(prescribeGzclpSets('t1', s1)?.sets[0]?.reps?.min).toBe(2);

    const s2 = advanceGzclpLift('t1', 'squat', s1, false);
    expect(s2.stage).toBe(2);
    expect(prescribeGzclpSets('t1', s2)?.sets).toHaveLength(10);
    expect(prescribeGzclpSets('t1', s2)?.sets[0]?.reps?.min).toBe(1);

    const sReset = advanceGzclpLift('t1', 'squat', s2, false);
    expect(sReset.stage).toBe(0);
    expect(sReset.load.value).toBe(85);

    // T2 progression: 3×10 -> 3×8 -> 3×6 -> reset to stage 0 at baseLoad + inc
    const t2Base = {
      load: { value: 50, unit: 'kg' as const },
      stage: 0 as const,
      baseLoad: { value: 50, unit: 'kg' as const },
    };
    const t2s1 = advanceGzclpLift('t2', 'bench', t2Base, false);
    expect(t2s1.stage).toBe(1);
    expect(prescribeGzclpSets('t2', t2s1)?.sets[0]?.reps?.min).toBe(8);
    const t2s2 = advanceGzclpLift('t2', 'bench', t2s1, false);
    expect(t2s2.stage).toBe(2);
    expect(prescribeGzclpSets('t2', t2s2)?.sets[0]?.reps?.min).toBe(6);
    const t2Reset = advanceGzclpLift('t2', 'bench', t2s2, false);
    expect(t2Reset.stage).toBe(0);
    expect(t2Reset.load.value).toBe(52.5); // baseLoad 50 + 2.5 upper inc

    // Deload workout never advances GZCLP
    const deload = advanceGzclpOnWorkoutComplete(start, {
      isDeload: true,
      slots: [
        {
          tier: 't1',
          lift: 'squat',
          workingSets: Array.from({ length: 5 }, () => ({
            load: { value: 60, unit: 'kg' },
            reps: 3,
          })),
        },
      ],
    });
    expect(deload.changed).toBe(false);
    expect(deload.next).toEqual(start);
  });

  it('[PG-2] defaults 5/3/1 Training Maxes cleanly in lb as well as kg', () => {
    const lb = default531TrainingMaxes('lb');
    expect(lb.squat.unit).toBe('lb');
    expect(lb.squat.value).toBeGreaterThan(0);
  });
});

describe('B6b-1 schedule, Up next, Skip day, DST & clamp', () => {
  const makeProgram = (
    overrides: Partial<TableRecord<'programs'>> = {},
  ): TableRecord<'programs'> => ({
    id: makeUuid(1),
    v: 1,
    hlc: '0000000000000-0000-0000000000000001',
    fieldHlc: {},
    deleted: false,
    updatedAt: 1,
    name: 'Upper/Lower',
    templateId: 'upperLower4',
    routineIds: [makeUuid(10), makeUuid(11), makeUuid(12), makeUuid(13)],
    schedule: { type: 'weekdays', days: [1, 2, 4, 5] }, // Mon Tue Thu Fri
    startDay: '2026-03-01', // Sunday (non-scheduled start day!)
    deloadEveryWeeks: 5,
    active: true,
    endedDay: null,
    schemeState: {},
    ...overrides,
  });

  it('[PG-3] handles start on non-scheduled day, rest day Up next · Thu, skipped day, DST week, future startDay, and 100,000 clamp', () => {
    const prog = makeProgram();

    // Start on Sunday 2026-03-01 (non-scheduled). First scheduled day Mon 2026-03-02 -> index 0
    expect(weekdayProgramDayIndex('2026-03-01', [1, 2, 4, 5], '2026-03-02')).toBe(0);
    // Tue 2026-03-03 -> index 1
    expect(weekdayProgramDayIndex('2026-03-01', [1, 2, 4, 5], '2026-03-03')).toBe(1);
    // Wed 2026-03-04 (rest day!) -> Up next shows Thu 2026-03-05 with index 2
    const wedUpNext = resolveUpNext(prog, '2026-03-04', 'en-US');
    expect(wedUpNext?.badgeLabel).toBe('Up next · Thu');
    expect(wedUpNext?.isScheduledToday).toBe(false);
    expect(wedUpNext?.programDayIndex).toBe(2);
    expect(wedUpNext?.routineId).toBe(prog.routineIds[2]);

    // Skipping today (Thu 2026-03-05) keeps Thursday's index and moves Up next to Fri (index 3)
    const skippedState = buildSkippedSchemeState(prog, '2026-03-05', '2026-03-05');
    const progSkipped = makeProgram({ schemeState: skippedState });
    const afterSkip = resolveUpNext(progSkipped, '2026-03-05', 'en-US');
    expect(afterSkip?.badgeLabel).toBe('Up next · Fri');
    expect(afterSkip?.programDayIndex).toBe(3);
    expect(afterSkip?.skippedToday).toBe(true);

    // DST spring-forward week (US 2026-03-08): Mon 2026-03-09 is index 4
    expect(weekdayProgramDayIndex('2026-03-01', [1, 2, 4, 5], '2026-03-09')).toBe(4);

    // Future startDay shows "Starts <date>"
    const future = makeProgram({ startDay: '2026-12-20' });
    const futureRes = resolveUpNext(future, '2026-12-07', 'en-US');
    expect(futureRes?.isFutureStart).toBe(true);
    expect(futureRes?.badgeLabel).toMatch(/^Starts /);
    expect(futureRes?.programDayIndex).toBe(0);

    // 100,000 clamp on distant dates
    expect(weekdayProgramDayIndex('2026-01-01', [0, 1, 2, 3, 4, 5, 6], '2900-01-01')).toBe(
      PROGRAM_DAY_INDEX_MAX,
    );

    // Prune skippedDays older than 90 days
    const pruned = pruneSkippedDays(['2026-01-01', '2026-10-01', '2026-12-06'], '2026-12-07');
    expect(pruned).toEqual(['2026-10-01', '2026-12-06']);
  });

  it('[PG-3] advances rotationCursor on Skip day and on workout completion, pruning stale skippedDays', () => {
    const rot = makeProgram({
      schedule: { type: 'rotation' },
      schemeState: { rotationCursor: 1, skippedDays: ['2025-01-01'] },
    });
    const up = resolveUpNext(rot, '2026-12-07', 'en-US');
    expect(up?.programDayIndex).toBe(1);
    expect(up?.routineId).toBe(rot.routineIds[1]);

    const skipped = buildSkippedSchemeState(rot, '2026-12-07', '2026-12-07');
    expect(skipped['rotationCursor']).toBe(2);
    expect(readSkippedDays(skipped)).toEqual([]); // stale 2025-01-01 pruned

    const completed = buildRotationAdvanceSchemeState(rot, '2026-12-07');
    expect(completed?.['rotationCursor']).toBe(2);
  });
});

describe('B6b-1 progression reason copy, per-hand dumbbells & RPE backoff', () => {
  const workingPlanned = [makePlannedSet({ rir: 2 })];

  it('[PG-4] renders all 9 binding reason codes, unknown fallback, null fallback, and de-DE / lb formatting', () => {
    const load825 = { value: 82.5, unit: 'kg' as const };
    const load80 = { value: 80, unit: 'kg' as const };

    expect(
      formatSuggestionReason({
        suggestion: { load: load825, reps: 8, reason: 'increaseLoad' },
        lastTopLoad: load80,
        plannedSets: workingPlanned,
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('All sets hit target — +2.5 kg, aim for 8');

    expect(
      formatSuggestionReason({
        suggestion: { load: load825, reps: 8, reason: 'increaseLoad' },
        lastTopLoad: load80,
        plannedSets: workingPlanned,
        massUnit: 'kg',
        locale: 'de-DE',
      }),
    ).toBe('All sets hit target — +2,5 kg, aim for 8');

    expect(
      formatSuggestionReason({
        suggestion: { load: { value: 185, unit: 'lb' }, reps: 8, reason: 'increaseLoad' },
        lastTopLoad: { value: 180, unit: 'lb' },
        plannedSets: workingPlanned,
        massUnit: 'lb',
        locale: 'en-US',
      }),
    ).toBe('All sets hit target — +5 lb, aim for 8');

    expect(
      formatSuggestionReason({
        suggestion: { load: load80, reps: 9, reason: 'increaseReps' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Keep 80 kg and aim for +1 rep per set');

    expect(
      formatSuggestionReason({
        suggestion: { load: load80, reps: 8, reason: 'repeat' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Stay at 80 kg × 8 until all sets hit target');

    expect(
      formatSuggestionReason({
        suggestion: { load: load80, reps: 10, reason: 'capped' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Next jump exceeds the +10% safety cap — build reps at 80 kg first');

    expect(
      formatSuggestionReason({
        suggestion: { load: load80, reps: 8, reason: 'targetRpe' },
        plannedSets: [makePlannedSet({ rir: 2 })],
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Matched to target RPE 8 from recent e1RM (80 kg × 8)');

    // targetRpe with rir: null NEVER renders "RPE NaN"
    const noRirLine = formatSuggestionReason({
      suggestion: { load: load80, reps: 8, reason: 'targetRpe' },
      plannedSets: [makePlannedSet({ rir: null })],
      massUnit: 'kg',
      locale: 'en-US',
    });
    expect(noRirLine).not.toContain('NaN');
    expect(noRirLine).toBe('Suggested target: 80 kg × 8');

    expect(
      formatSuggestionReason({
        suggestion: { load: { value: 72.5, unit: 'kg' }, reps: 8, reason: 'reset' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Recent stall — reset −10% to 72.5 kg × 8 to rebuild momentum');

    expect(
      formatSuggestionReason({
        suggestion: { load: { value: 72.5, unit: 'kg' }, reps: 8, reason: 'deload' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Deload week — lighter target to recover: 72.5 kg × 8');

    expect(
      formatSuggestionReason({
        suggestion: { load: { value: 85, unit: 'kg' }, reps: 5, reason: 'wave531' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('5/3/1 set from your training max: 85 kg × 5');

    expect(
      formatSuggestionReason({
        suggestion: { load: { value: 60, unit: 'kg' }, reps: 3, reason: 'gzclpStage' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('GZCLP stage target: 60 kg × 3');

    // Unknown code and null fallback
    expect(
      formatSuggestionReason({
        suggestion: { load: load80, reps: 10, reason: 'futureHeuristicV2' },
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Suggested target: 80 kg × 10');

    expect(
      formatSuggestionReason({
        suggestion: null,
        massUnit: 'kg',
        locale: 'en-US',
      }),
    ).toBe('Suggested from your training history');
  });

  it('[PG-4] steps per-hand dumbbell loads cleanly without doubling and applies rpeBackoff only on rpe slots', () => {
    const dbCatalog = fixtureCatalog.exercises.find((e) => e.id === 'fx:Dumbbell_Bench_Press');
    expect(dbCatalog).toBeDefined();
    const dbEx = catalogRowToExercise(dbCatalog as CatalogExercise);

    const wId = makeUuid(50);
    const slotKey = makeUuid(51);
    const completedWorkout: TableRecord<'workouts'> = {
      ...makeWorkoutInput({ id: wId, status: 'completed', startedAt: 1000, endedAt: 2000 }),
      v: 1,
      hlc: '0000000000000-0000-0000000000000001',
      fieldHlc: {},
      deleted: false,
      updatedAt: 2000,
    };
    const discardedWorkout: TableRecord<'workouts'> = {
      ...makeWorkoutInput({
        id: makeUuid(52),
        status: 'discarded',
        startedAt: 3000,
        endedAt: 4000,
      }),
      v: 1,
      hlc: '0000000000000-0000-0000000000000002',
      fieldHlc: {},
      deleted: false,
      updatedAt: 4000,
    };

    const sets: TableRecord<'sets'>[] = [
      ...[0, 1, 2].map((i) => ({
        ...makeSetInput(wId, slotKey, dbEx.id, {
          id: makeUuid(60 + i),
          order: (i + 1) * 1000,
          weight: { value: 22.5, unit: 'kg' },
          reps: 12,
          rir: 2,
          completedAt: 1500 + i,
        }),
        v: 1,
        hlc: '0000000000000-0000-0000000000000001',
        fieldHlc: {},
        deleted: false,
        updatedAt: 1500 + i,
      })),
      // Discarded workout with huge weight MUST be ignored
      {
        ...makeSetInput(discardedWorkout.id, makeUuid(53), dbEx.id, {
          id: makeUuid(70),
          order: 1000,
          weight: { value: 100, unit: 'kg' },
          reps: 12,
          completedAt: 3500,
        }),
        v: 1,
        hlc: '0000000000000-0000-0000000000000002',
        fieldHlc: {},
        deleted: false,
        updatedAt: 3500,
      },
    ];

    const exposures = buildExerciseExposures({
      exercise: dbEx,
      completedWorkouts: [completedWorkout, discardedWorkout],
      setsForExercise: sets,
      bodyweightKgOn: () => 80,
    });
    expect(exposures).toHaveLength(1);
    expect(exposures[0]?.loadKg).toBe(22.5); // per-hand, NOT 45 kg!

    const settingsWithDumbbells = {
      ...SETTINGS_DEFAULTS,
      equipment: {
        ...SETTINGS_DEFAULTS.equipment,
        dumbbells: [
          { value: 20, unit: 'kg' as const },
          { value: 22.5, unit: 'kg' as const },
          { value: 24, unit: 'kg' as const },
          { value: 26, unit: 'kg' as const },
        ],
      },
    };

    const slot: RoutineExercise = {
      key: makeUuid(80),
      exerciseId: dbEx.id,
      supersetGroup: null,
      restSec: null,
      notes: '',
      sets: [makePlannedSet(), makePlannedSet(), makePlannedSet()],
      progression: { rule: 'double', increment: null },
    };

    const target = computeWorkoutSlotTarget({
      slot,
      slotIndex: 0,
      exercise: dbEx,
      pref: null,
      settings: settingsWithDumbbells,
      exposures,
      currentBodyweightKg: 80,
    });
    expect(target.suggestion?.reason).toBe('increaseLoad');
    expect(target.suggestion?.load).toEqual({ value: 24, unit: 'kg' }); // next available per-hand dumbbell

    // rpe rule with rir: null passes targetRpe: null -> core returns null
    const rpeNullSlot: RoutineExercise = {
      ...slot,
      sets: [makePlannedSet({ rir: null })],
      progression: { rule: 'rpe', increment: null },
    };
    const rpeNullTarget = computeWorkoutSlotTarget({
      slot: rpeNullSlot,
      slotIndex: 0,
      exercise: dbEx,
      pref: null,
      settings: settingsWithDumbbells,
      exposures,
      currentBodyweightKg: 80,
    });
    expect(rpeNullTarget.suggestion).toBeNull();

    // rpeBackoff adjusts load down when loggedRpe (9.5) > targetRpe (8), and returns null for non-rpe rules
    const wSlot: WorkoutExercise = {
      key: slot.key,
      exerciseId: dbEx.id,
      supersetGroup: null,
      restSec: null,
      notes: '',
      target: { sets: [makePlannedSet({ rir: 2 }), makePlannedSet({ rir: 2 })], suggestion: null },
    };
    expect(
      computeRpeBackoffLoad({
        slot: wSlot,
        rule: 'double',
        topLoad: { value: 24, unit: 'kg' },
        loggedRpe: 9.5,
        exercise: dbEx,
        pref: null,
        settings: settingsWithDumbbells,
      }),
    ).toBeNull();

    const backed = computeRpeBackoffLoad({
      slot: wSlot,
      rule: 'rpe',
      topLoad: { value: 24, unit: 'kg' },
      loggedRpe: 9.5,
      exercise: dbEx,
      pref: null,
      settings: settingsWithDumbbells,
    });
    expect(backed).toEqual({ value: 22.5, unit: 'kg' });

    // prefillExerciseSlot applies rpeBackoffLoad only to remaining working rows (index >= 1)
    const prefilled = prefillExerciseSlot({
      slot: {
        ...wSlot,
        target: {
          sets: [
            makePlannedSet({ rir: 2 }),
            makePlannedSet({ rir: 2 }),
            makePlannedSet({ rir: 2 }),
          ],
          suggestion: { load: { value: 24, unit: 'kg' }, reps: 8, reason: 'targetRpe' },
        },
      },
      trackingMode: 'weightReps',
      lastSessionSets: [],
      rpeBackoffLoad: backed,
    });
    expect(prefilled[0]?.weight).toEqual({ value: 24, unit: 'kg' });
    expect(prefilled[1]?.weight).toEqual({ value: 22.5, unit: 'kg' });
    expect(prefilled[2]?.weight).toEqual({ value: 22.5, unit: 'kg' });
  });
});

describe('B6b-1 PG-8 gym adaptation, coverage, recommendation & fit-line copy', () => {
  const presetGyms: Record<(typeof GYM_PRESET_IDS)[number], GymProfile> = {
    fullGym: gymFromPreset('fullGym', { id: DEFAULT_GYM_ID, name: 'Full gym' }),
    homeGym: gymFromPreset('homeGym', { id: makeUuid(201), name: 'Home gym' }),
    dumbbellsBench: gymFromPreset('dumbbellsBench', {
      id: makeUuid(202),
      name: 'Dumbbells & bench',
    }),
    bodyweight: gymFromPreset('bodyweight', { id: makeUuid(203), name: 'Bodyweight' }),
  };

  it('[PG-8] enforces adaptRoutineSlotsToGym slot rules including bodyweightRepTarget and time-tracked rejection', () => {
    const bwGym = presetGyms.bodyweight;
    const benchSlot: RoutineExercise = {
      key: makeUuid(301),
      exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      supersetGroup: 'A',
      restSec: 120,
      notes: 'Pause on chest',
      sets: [
        makePlannedSet({ reps: { min: 5, max: 5 }, load: { value: 80, unit: 'kg' }, rir: 2 }),
        makePlannedSet({ reps: { min: 5, max: 5 }, load: { value: 80, unit: 'kg' }, rir: 2 }),
      ],
      progression: { rule: 'linear', increment: { value: 2.5, unit: 'kg' } },
    };
    const rowSlot: RoutineExercise = {
      key: makeUuid(302),
      exerciseId: 'fx:Bent_Over_Barbell_Row',
      supersetGroup: null,
      restSec: 90,
      notes: 'Keep back flat',
      sets: [makePlannedSet()],
      progression: { rule: 'double', increment: null },
    };

    const adapted = adaptRoutineSlotsToGym([benchSlot, rowSlot], bwGym, fixtureLookup);
    // Bench swaps to Pushups (reps-only bodyweight); Row has no bodyweight substitute -> left out.
    expect(adapted.slots).toHaveLength(1);
    expect(adapted.leftOut).toHaveLength(1);
    expect(adapted.leftOutKeys).toEqual([rowSlot.key]);
    expect(adapted.swappedKeys).toEqual([benchSlot.key]);

    const swapped = adapted.slots[0];
    expect(swapped?.exerciseId).toBe('fx:Pushups');
    expect(swapped?.key).toBe(benchSlot.key);
    expect(swapped?.supersetGroup).toBe('A');
    expect(swapped?.notes).toBe('Pause on chest');
    expect(swapped?.restSec).toBeNull();
    expect(swapped?.progression).toEqual({ rule: 'double', increment: null });
    expect(swapped?.sets[0]?.load).toBeNull();
    expect(swapped?.sets[0]?.reps).toEqual({ min: 8, max: 15 }); // bodyweightRepTarget(5) -> 8..15

    // Time-tracked substitute cannot hold a weightReps slot -> counted as unfit
    const syntheticLookup = new Map<string, AdaptCandidate>([
      [
        'fx:Custom_Weighted_Press',
        {
          id: 'fx:Custom_Weighted_Press',
          name: 'Weighted Press',
          equipment: 'barbell',
          loadType: 'barbell',
          trackingMode: 'weightReps',
          movementPattern: 'horizontalPush',
          primaryMuscles: ['chest'],
          secondaryMuscles: [],
          unilateral: false,
          needs: [],
        },
      ],
      [
        'fx:Timed_Hold',
        {
          id: 'fx:Timed_Hold',
          name: 'Timed Hold',
          equipment: 'bodyweight',
          loadType: 'none',
          trackingMode: 'time',
          movementPattern: 'horizontalPush',
          primaryMuscles: ['chest'],
          secondaryMuscles: [],
          unilateral: false,
          needs: [],
        },
      ],
    ]);
    const timedRes = adaptRoutineSlotsToGym(
      [{ ...benchSlot, exerciseId: 'fx:Custom_Weighted_Press' }],
      bwGym,
      syntheticLookup,
    );
    expect(timedRes.slots).toHaveLength(0);
    expect(timedRes.leftOut).toHaveLength(1);
  });

  it('[PG-8] checks template coverage across all 4 presets, 531/GZCLP barbell requirement, and assistance-only changes', () => {
    // Full gym: every template fits with 0 swaps, 0 left out
    for (const id of PROGRAM_TEMPLATES) {
      const ev = evaluateTemplateForGym(id, presetGyms.fullGym, fixtureLookup);
      expect(ev.offered).toBe(true);
      expect(ev.totalSwaps).toBe(0);
      expect(ev.totalLeftOut).toBe(0);
      expect(ev.fitLine).toBe('Fits Full gym');
    }

    // Bodyweight: fullBody3 passes coverage & is offered; 531/gzclp disabled with Needs line
    const bwFullBody = evaluateTemplateForGym('fullBody3', presetGyms.bodyweight, fixtureLookup);
    expect(bwFullBody.offered).toBe(true);
    expect(bwFullBody.routines.every((r) => r.passesCoverage)).toBe(true);
    expect(bwFullBody.totalSwaps).toBeGreaterThan(0);
    expect(bwFullBody.totalLeftOut).toBeGreaterThan(0);

    const bw531 = evaluateTemplateForGym('531', presetGyms.bodyweight, fixtureLookup);
    expect(bw531.offered).toBe(false);
    expect(bw531.disabledReason).toBe('Needs a barbell, a rack and a bench');

    const dbGzclp = evaluateTemplateForGym('gzclp', presetGyms.dumbbellsBench, fixtureLookup);
    expect(dbGzclp.offered).toBe(false);
    expect(dbGzclp.disabledReason).toBe('Needs a barbell and a rack');

    // Home gym (has barbell + rack + bench): 531 & gzclp offered, main lifts unchanged, only assistance changes
    const home531 = evaluateTemplateForGym('531', presetGyms.homeGym, fixtureLookup);
    expect(home531.offered).toBe(true);
    expect(
      home531.routines.every(
        (r) =>
          r.adapted.slots[0]?.exerciseId ===
          PROGRAM_TEMPLATE_SPECS['531'].routines.find((s) => s.name === r.name)?.slots[0]
            ?.exerciseId,
      ),
    ).toBe(true);
    expect(home531.totalSwaps).toBeGreaterThan(0);

    const homeGzclp = evaluateTemplateForGym('gzclp', presetGyms.homeGym, fixtureLookup);
    expect(homeGzclp.offered).toBe(true);
    expect(
      homeGzclp.routines.every((r) => {
        const spec = PROGRAM_TEMPLATE_SPECS.gzclp.routines.find((s) => s.name === r.name);
        return (
          r.adapted.slots[0]?.exerciseId === spec?.slots[0]?.exerciseId &&
          r.adapted.slots[1]?.exerciseId === spec?.slots[1]?.exerciseId
        );
      }),
    ).toBe(true);
  });

  it('[PG-8] [ON-3] verifies all 9 recommendation cells, both fallback branches, and fit-line copy', () => {
    const levels: readonly ExperienceLevel[] = ['beginner', 'intermediate', 'experienced'];
    const days: readonly TrainingDaysChoice[] = [3, 4, 6];
    const expected: Record<string, string> = {
      'beginner:3': 'fullBody3',
      'intermediate:3': 'fullBody3',
      'experienced:3': 'fullBody3',
      'beginner:4': 'gzclp',
      'intermediate:4': 'upperLower4',
      'experienced:4': '531',
      'beginner:6': 'ppl6',
      'intermediate:6': 'ppl6',
      'experienced:6': 'ppl6',
    };
    for (const lvl of levels) {
      for (const d of days) {
        expect(baseRecommendedTemplate(lvl, d)).toBe(expected[`${lvl}:${String(d)}`]);
      }
    }

    const evalAll = (
      gym: GymProfile,
    ): Record<(typeof PROGRAM_TEMPLATES)[number], TemplateGymEvaluation> => ({
      fullBody3: evaluateTemplateForGym('fullBody3', gym, fixtureLookup),
      upperLower4: evaluateTemplateForGym('upperLower4', gym, fixtureLookup),
      ppl6: evaluateTemplateForGym('ppl6', gym, fixtureLookup),
      '531': evaluateTemplateForGym('531', gym, fixtureLookup),
      gzclp: evaluateTemplateForGym('gzclp', gym, fixtureLookup),
    });

    // Fallback branch 1: dumbbellsBench disables gzclp & 531 -> falls back to upperLower4
    const dbEvals = evalAll(presetGyms.dumbbellsBench);
    expect(recommendTemplateForGym('beginner', 4, dbEvals)).toBe('upperLower4');
    expect(recommendTemplateForGym('experienced', 4, dbEvals)).toBe('upperLower4');

    // Fallback branch 2: bodyweight disables upperLower4 & ppl6 -> falls back to fullBody3
    const bwEvals = evalAll(presetGyms.bodyweight);
    expect(bwEvals.upperLower4.offered).toBe(false);
    expect(recommendTemplateForGym('intermediate', 4, bwEvals)).toBe('fullBody3');
    expect(recommendTemplateForGym('experienced', 6, bwEvals)).toBe('fullBody3');

    // Fit-line copy variants
    expect(PG8_PROGRAM_COPY.fitLine('Home gym', 0, 0, 'en-US')).toBe('Fits Home gym');
    expect(PG8_PROGRAM_COPY.fitLine('Home gym', 1, 0, 'en-US')).toBe('1 swap for Home gym');
    expect(PG8_PROGRAM_COPY.fitLine('Home gym', 4, 0, 'en-US')).toBe('4 swaps for Home gym');
    expect(PG8_PROGRAM_COPY.fitLine('Bodyweight', 6, 2, 'en-US')).toBe(
      '6 swaps for Bodyweight · 2 left out',
    );
    expect(PG8_PROGRAM_COPY.fitLine('Bodyweight', 0, 2, 'en-US')).toBe('2 left out for Bodyweight');
  });
});

describe('B6b-1 Zod-free route search parsers', () => {
  it('[PG-1] [PG-2] returns every owned key, caps strings at 200, accepts numbers, and drops unknown template', () => {
    expect([...ROUTE_PROGRAM_TEMPLATES]).toEqual([...PROGRAM_TEMPLATES]);

    const overLong = 'a'.repeat(300);
    const parsedRoutines = parseRoutinesSearch({
      folder: overLong,
      q: 1234,
      archived: 1,
      selected: 'abc',
      extra: 'ignored',
    });
    expect(parsedRoutines).toEqual({
      folder: 'a'.repeat(SEARCH_PARAM_MAX),
      q: '1234',
      archived: true,
      selected: 'abc',
    });

    expect(parseRoutinesSearch({ archived: 'maybe' })).toEqual({
      folder: undefined,
      q: undefined,
      archived: undefined,
      selected: undefined,
    });

    expect(parseProgramDetailSearch({ template: '531' })).toEqual({ template: '531' });
    expect(parseProgramDetailSearch({ template: 531 })).toEqual({ template: '531' });
    expect(parseProgramDetailSearch({ template: 'bogus' })).toEqual({ template: undefined });
  });
});

describe('B6b-1 fix round 1 unit checks (done today, cursor from dayIndex, non-positional tiers, locale delta)', () => {
  it('[PG-3] resolveUpNext moves weekdays program to next day when today is completed, while rotation keeps cursor', () => {
    const routineIds = [makeUuid(901), makeUuid(902), makeUuid(903), makeUuid(904)];
    const weekdayProgram: TableRecord<'programs'> = {
      id: makeUuid(910),
      v: 1,
      hlc: '0',
      fieldHlc: {},
      updatedAt: 1,
      deleted: false,
      name: 'Upper/Lower',
      templateId: 'upperLower4',
      routineIds,
      schedule: { type: 'weekdays', days: [1, 2, 4, 5] }, // Mon, Tue, Thu, Fri
      startDay: '2026-12-07', // Monday
      endedDay: null,
      active: true,
      deloadEveryWeeks: null,
      schemeState: {},
    };
    const completedToday = [
      {
        programId: weekdayProgram.id,
        day: '2026-12-07' as const,
        status: 'completed' as const,
        deleted: false,
      },
    ];

    const res = resolveUpNext(weekdayProgram, '2026-12-07', 'en-US', completedToday);
    expect(res?.completedToday).toBe(true);
    expect(res?.isScheduledToday).toBe(false);
    expect(res?.scheduledDay).toBe('2026-12-08'); // Tuesday
    expect(res?.programDayIndex).toBe(1);
    expect(res?.routineId).toBe(routineIds[1]);
    expect(res?.badgeLabel).toBe('Up next · Tue');

    // Rotation keeps its cursor behaviour even when a workout was completed today.
    const rotProgram: TableRecord<'programs'> = {
      ...weekdayProgram,
      schedule: { type: 'rotation' },
      schemeState: { rotationCursor: 2 },
    };
    const rotRes = resolveUpNext(rotProgram, '2026-12-07', 'en-US', completedToday);
    expect(rotRes?.isScheduledToday).toBe(true);
    expect(rotRes?.programDayIndex).toBe(2);
    expect(rotRes?.routineId).toBe(routineIds[2]);
    expect(rotRes?.badgeLabel).toBe('Up next');
  });

  it('[PG-3] buildRotationAdvanceSchemeState sets rotationCursor to completedDayIndex + 1, not cursor + 1', () => {
    const program = {
      schedule: { type: 'rotation' as const },
      schemeState: { rotationCursor: 3 },
    };
    const next = buildRotationAdvanceSchemeState(program, '2026-12-07', 0);
    expect(next?.['rotationCursor']).toBe(1);
  });

  it('[PG-2] [PG-4] [PG-8] matches GZCLP T1/T2 and 5/3/1 main lift by exercise rather than slot position', () => {
    const squatCat = fixtureCatalog.exercises.find((e) => e.id === 'fx:Barbell_Squat');
    const benchCat = fixtureCatalog.exercises.find(
      (e) => e.id === 'fx:Barbell_Bench_Press_-_Medium_Grip',
    );
    const pulldownCat = fixtureCatalog.exercises.find(
      (e) => e.id === 'fx:Close-Grip_Front_Lat_Pulldown',
    );
    const squatEx = catalogRowToExercise(squatCat as CatalogExercise);
    const benchEx = catalogRowToExercise(benchCat as CatalogExercise);
    const pulldownEx = catalogRowToExercise(pulldownCat as CatalogExercise);

    const gzProgram: TableRecord<'programs'> = {
      id: makeUuid(920),
      v: 1,
      hlc: '0',
      fieldHlc: {},
      updatedAt: 1,
      deleted: false,
      name: 'GZCLP',
      templateId: 'gzclp',
      routineIds: [makeUuid(921), makeUuid(922), makeUuid(923), makeUuid(924)],
      schedule: { type: 'weekdays', days: [1, 2, 4, 5] },
      startDay: '2026-12-07',
      endedDay: null,
      active: true,
      deloadEveryWeeks: null,
      schemeState: { ...defaultGzclpState('kg') },
    };

    const mkSlot = (exerciseId: RoutineExercise['exerciseId']): RoutineExercise => ({
      key: makeUuid(930),
      exerciseId,
      supersetGroup: null,
      restSec: null,
      notes: '',
      sets: [makePlannedSet()],
      progression: { rule: 'none', increment: null },
    });

    // Day 0 reordered: [Lat Pulldown (idx 0), Bench T2 (idx 1), Squat T1 (idx 2)]
    const t3Target = computeWorkoutSlotTarget({
      slot: mkSlot('fx:Close-Grip_Front_Lat_Pulldown'),
      slotIndex: 0,
      exercise: pulldownEx,
      pref: null,
      settings: SETTINGS_DEFAULTS,
      exposures: [],
      currentBodyweightKg: 80,
      program: gzProgram,
      programDayIndex: 0,
    });
    expect(t3Target.suggestion).toBeNull();

    const t1Reordered = computeWorkoutSlotTarget({
      slot: mkSlot('fx:Barbell_Squat'),
      slotIndex: 2,
      exercise: squatEx,
      pref: null,
      settings: SETTINGS_DEFAULTS,
      exposures: [],
      currentBodyweightKg: 80,
      program: gzProgram,
      programDayIndex: 0,
    });
    expect(t1Reordered.suggestion?.reason).toBe('gzclpStage');
    expect(t1Reordered.sets).toHaveLength(5); // T1 5×3+

    // Adapt-for-gym Day 0 without T1 Squat: Bench T2 at slot index 0 MUST still get T2 (3×10), NOT T1!
    const t2AtZero = computeWorkoutSlotTarget({
      slot: mkSlot('fx:Barbell_Bench_Press_-_Medium_Grip'),
      slotIndex: 0,
      exercise: benchEx,
      pref: null,
      settings: SETTINGS_DEFAULTS,
      exposures: [],
      currentBodyweightKg: 80,
      program: gzProgram,
      programDayIndex: 0,
    });
    expect(t2AtZero.suggestion?.reason).toBe('gzclpStage');
    expect(t2AtZero.sets).toHaveLength(3); // T2 3×10 (not T1 5×3+)
    expect(t2AtZero.suggestion?.reps).toBe(10);
  });

  it('[PG-4] formats increaseLoad delta with locale decimal separator via lib/format', () => {
    const text = formatSuggestionReason({
      suggestion: { load: { value: 82.5, unit: 'kg' }, reps: 8, reason: 'increaseLoad' },
      lastTopLoad: { value: 80, unit: 'kg' },
      plannedSets: [makePlannedSet()],
      massUnit: 'kg',
      locale: 'de-DE',
    });
    expect(text).toBe('All sets hit target — +2,5 kg, aim for 8');
  });
});
