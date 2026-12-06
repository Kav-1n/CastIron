import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { addDays } from '../schema/common.ts';
import { lbToKg } from '../units/units.ts';
import {
  anchorScore,
  compareStrengthScores,
  PLATE_SEARCH,
  STANDARD_PLATES,
  ANCHOR_VARIATIONS,
  bodyweightLoadKg,
  deloadPrescription,
  deloadSignals,
  defaultIncrementKg,
  dotsPolynomial,
  dotsScore,
  e1rm,
  effortLoadFraction,
  exerciseStalled,
  exerciseStats,
  muscleFreshness,
  plateLoad,
  progression,
  repsInReserve,
  restSeconds,
  roundLoadDownOnTie,
  rpeBackoff,
  strengthDecay,
  strengthLevel,
  strengthScore,
  warmupSets,
  weeklyVolume,
  workoutStats,
  workoutPrs,
  type MuscleSet,
  type PlateStock,
  type ProgressionInput,
  type ScoredSet,
} from './index.ts';

function present<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('Expected a value');
  return value;
}

const today = '2026-04-01';
const bench: ScoredSet = { day: today, loadKg: 105, reps: 1, mapping: { anchor: 'bench', kx: 1 } };
const squat: ScoredSet = { day: today, loadKg: 150, reps: 1, mapping: { anchor: 'squat', kx: 1 } };
const scoreInput = { today, bodyweightKg: 90, equationSex: 'male' } as const;
const hours = (n: number) => n * 3_600_000;

describe('Training calculations', () => {
  it('[PR-2] reproduces the Epley and verified RTS vectors and handles singles and assistance', () => {
    expect(e1rm({ loadKg: 100, reps: 5 })).toBeCloseTo(116.7, 1);
    expect(e1rm({ loadKg: 100, reps: 5, rpe: 8 })).toBeCloseTo(123.3, 1);
    expect(e1rm({ loadKg: 100, reps: 5, rir: 2 })).toBeCloseTo(123.3, 1);
    expect(e1rm({ loadKg: 100, reps: 5, rpe: 6 })).toBe(e1rm({ loadKg: 100, reps: 5, rpe: 6.5 }));
    expect(e1rm({ loadKg: 100, reps: 1, rir: 0 })).toBe(100);
    expect(e1rm({ loadKg: 100, reps: 13 })).toBeNull();
    expect(e1rm({ loadKg: 100, reps: 3, kind: 'warmup' })).toBeNull();
    expect(e1rm({ loadKg: 0, reps: 3 })).toBeNull();
    expect(e1rm({ loadKg: Infinity, reps: 3 })).toBeNull();
    expect(e1rm({ loadKg: null, reps: null })).toBeNull();
    expect(bodyweightLoadKg(80, 1, -10)).toBe(70);
    expect(bodyweightLoadKg(80, 1, -90)).toBeNull();
    expect(repsInReserve({ rpe: 8 })).toBe(2);
    expect(repsInReserve({ rir: 3, rpe: 8 })).toBe(3);
    expect(repsInReserve({ rpe: 12 })).toBeNull();
    expect(effortLoadFraction(5, 8)).toBeCloseTo(0.811);
    expect(effortLoadFraction(5, 8.25)).toBeCloseTo(0.8175);
    expect(effortLoadFraction(12, 6.5)).toBeCloseTo(0.586);
    expect(effortLoadFraction(1, 10)).toBe(1);
    expect(effortLoadFraction(5, 2)).toBeNull();
  });

  it('[PR-2] is monotone on the supported rep range and emits finite estimates', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 2000, noNaN: true }),
        fc.integer({ min: 1, max: 11 }),
        (loadKg, reps) => {
          const first = present(e1rm({ loadKg, reps }));
          const next = present(e1rm({ loadKg, reps: reps + 1 }));
          expect(first).toBeLessThan(next);
          expect(Number.isFinite(next)).toBe(true);
        },
      ),
    );
  });

  it('[PR-2] [TR-9] reports work volume, PRs and duration from completed sets', () => {
    const set = { exerciseId: 'bench', loadKg: 100, reps: 5, completedAt: 20 };
    const sets = [
      set,
      { ...set, reps: 7, loadKg: 90, completedAt: 40 },
      { ...set, exerciseId: 'row' },
      { ...set, reps: 15, kind: 'warmup' as const },
      { ...set, reps: 1, loadKg: 110, completedAt: NaN },
    ];
    expect(exerciseStats(sets, 'bench')).toMatchObject({
      maxLoadKg: 100,
      maxSetVolumeKg: 630,
      lastCompletedAt: 40,
      repsAtLoad: [
        { loadKg: 90, reps: 7 },
        { loadKg: 100, reps: 5 },
      ],
    });
    expect(exerciseStats([], 'bench').maxE1rmKg).toBeNull();
    expect(workoutStats({ startedAt: 0, endedAt: 1000, sets })).toEqual({
      durationSec: 1,
      setCount: 4,
      workingSetCount: 3,
      volumeKg: 1630,
    });
    expect(workoutStats({ startedAt: 1000, endedAt: 0, sets })).toBeNull();
    expect(workoutPrs(sets, [set])).toContainEqual({
      exerciseId: 'bench',
      loadAtReps: [{ loadKg: 90, reps: 7 }],
      e1rmKg: null,
      volumeKg: 630,
    });
  });

  it('[PR-1] reproduces DOTS and Strength Score examples and coverage weighting', () => {
    expect(dotsPolynomial(60, 'male')).toBeCloseTo(592.387, 3);
    expect(dotsPolynomial(80, 'male')).toBeCloseTo(725.114, 3);
    expect(dotsPolynomial(100, 'male')).toBeCloseTo(812.327, 3);
    expect(dotsPolynomial(60, 'female')).toBeCloseTo(451.041, 3);
    expect(dotsPolynomial(30, 'female')).toBe(dotsPolynomial(40, 'female'));
    expect(dotsScore(600, 80, 'male')).toBeCloseTo(413.73, 2);
    expect(dotsScore(600, 0, 'male')).toBeNull();
    expect(Math.round(present(anchorScore('bench', 105, 90, 'male')))).toBe(333);
    expect(Math.round(present(anchorScore('squat', 150, 90, 'male')))).toBe(352);
    expect(anchorScore('squat', 0, 90, 'male')).toBe(0);
    expect(anchorScore('squat', 999, 90, 'male')).toBe(600);
    expect(anchorScore('squat', -1, 90, 'male')).toBeNull();
    const result = present(strengthScore({ ...scoreInput, sets: [bench, squat] }));
    expect(result.coverage).toEqual({ scored: 2, total: 5 });
    expect(result.level).toBeNull();
    expect(result.complete).toBe(false);
    expect(result.overall).toBeCloseTo(
      present(result.anchors.squat) * 0.4 + present(result.anchors.bench) * 0.15,
    );
    expect(strengthLevel(Infinity)).toBeNull();
    expect(strengthScore({ ...scoreInput, equationSex: 'neither', sets: [bench] })).toBeNull();
  });

  it('[PR-1] uses the rolling maximum across swaps, including front squat and DB bench', () => {
    const first = strengthScore({ ...scoreInput, sets: [bench] });
    const variant = { ...bench, loadKg: 85, mapping: ANCHOR_VARIATIONS.dumbbellBench };
    expect(strengthScore({ ...scoreInput, sets: [bench, variant] })).toEqual(first);
    const stronger = { ...bench, loadKg: 145, mapping: ANCHOR_VARIATIONS.dumbbellBench };
    expect(
      present(strengthScore({ ...scoreInput, sets: [bench, stronger] })).overall,
    ).toBeGreaterThan(present(present(first).overall));
    const front = { ...squat, loadKg: 200, mapping: ANCHOR_VARIATIONS.frontSquat };
    expect(present(strengthScore({ ...scoreInput, sets: [front, squat] })).groups.legs).toBeCloseTo(
      present(anchorScore('squat', 160, 90, 'male')),
    );
    const excluded = [
      { ...bench, day: addDays(today, -180) },
      { ...bench, day: addDays(today, 1) },
      { ...bench, mapping: null },
      { ...bench, reps: 13 },
    ];
    expect(strengthScore({ ...scoreInput, sets: excluded })).toMatchObject({
      overall: 0,
      coverage: { scored: 0, total: 5 },
    });
    expect([21, 35, 63, 120, 179].map(strengthDecay)).toEqual([
      1,
      0.9801,
      0.99 ** 6,
      0.99 ** (99 / 7),
      0.85,
    ]);
  });

  it('[PR-3] counts hard sets and matches the four-day freshness vector', () => {
    const quad: MuscleSet = {
      day: today,
      completedAt: 0,
      primary: ['quadriceps'],
      secondary: ['glutes', 'quadriceps'],
      rir: 0,
    };
    const sets = Array.from({ length: 10 }, () => quad);
    expect(
      weeklyVolume(
        [
          ...sets,
          { ...quad, kind: 'warmup' },
          { ...quad, rir: 5 },
          { ...quad, day: addDays(today, -1) },
          { ...quad, completedAt: 1 },
        ],
        today,
        0,
      ),
    ).toEqual({ quadriceps: 10, glutes: 5 });
    expect(
      [0, 24, 48, 72].map((h) =>
        Math.round(
          present(
            muscleFreshness(sets, { muscle: 'quadriceps', nowMs: hours(h), trainingAgeWeeks: 9 }),
          ),
        ),
      ),
    ).toEqual([0, 49, 74, 86]);
    expect(
      muscleFreshness(sets, { muscle: 'quadriceps', nowMs: hours(24), trainingAgeWeeks: 0 }),
    ).toBeLessThan(49);
    expect(
      muscleFreshness(sets, {
        muscle: 'quadriceps',
        nowMs: hours(24),
        trainingAgeWeeks: 0,
        resetAtMs: 0,
      }),
    ).toBe(100);
    expect(
      muscleFreshness(
        [
          { ...quad, rir: 2, primary: ['chest'] },
          { ...quad, rir: 4, primary: ['chest'] },
        ],
        { muscle: 'chest', nowMs: 0, trainingAgeWeeks: 9 },
      ),
    ).toBeCloseTo(85.5);
    expect(muscleFreshness(sets, { muscle: 'biceps', nowMs: NaN, trainingAgeWeeks: 1 })).toBeNull();
    expect(muscleFreshness(sets, { muscle: 'biceps', nowMs: hours(24), trainingAgeWeeks: 1 })).toBe(
      100,
    );
    expect(weeklyVolume(sets, today, NaN)).toBeNull();
  });

  it('[TR-4] applies rest defaults and override precedence', () => {
    expect(restSeconds({ restClass: 'heavyCompound' })).toBe(180);
    expect(restSeconds({ restClass: 'compound', defaults: { compound: 100 } })).toBe(100);
    expect(
      restSeconds({ restClass: 'isolation', exerciseOverrideSec: 45, preferenceSec: 60 }),
    ).toBe(45);
    expect(restSeconds({ restClass: 'highRep', setOverrideSec: 0, exerciseOverrideSec: 45 })).toBe(
      0,
    );
  });

  it('[TR-6] reproduces the published warm-ups and handles midpoint ties', () => {
    const heavy = {
      loadKg: 140,
      barKg: 20,
      incrementKg: 2.5,
      kind: 'barbell',
      workingReps: 5,
    } as const;
    expect(warmupSets(heavy)).toEqual([
      { loadKg: 20, reps: 10 },
      { loadKg: 55, reps: 5 },
      { loadKg: 85, reps: 3 },
      { loadKg: 112.5, reps: 2 },
    ]);
    expect(warmupSets({ ...heavy, workingReps: 3 })?.at(-1)).toEqual({ loadKg: 125, reps: 1 });
    expect(warmupSets({ ...heavy, loadKg: 25 })).toEqual([{ loadKg: 20, reps: 8 }]);
    expect(warmupSets({ ...heavy, loadKg: 20 })).toEqual([]);
    expect(warmupSets({ ...heavy, kind: 'dumbbell', loadKg: 12.5 })).toEqual([
      { loadKg: 5, reps: 10 },
    ]);
    expect(warmupSets({ ...heavy, kind: 'machine', loadKg: 2 })).toEqual([]);
    expect(warmupSets({ ...heavy, incrementKg: 0 })).toBeNull();
    expect(roundLoadDownOnTie(6.25, 2.5)).toBe(5);
  });

  it('[TR-6] reproduces plate examples, uses collars and handles unreachable targets', () => {
    const metric = [25, 20, 15, 10, 5, 2.5, 1.25].map((value) => ({
      weight: { value, unit: 'kg' as const },
      pairs: 5,
    }));
    const imperial = [45, 35, 25, 10, 5, 2.5].map((value) => ({
      weight: { value, unit: 'lb' as const },
      pairs: 3,
    }));
    const kg = (value: number) => ({ value, unit: 'kg' as const });
    const lb = (value: number) => ({ value, unit: 'lb' as const });
    expect(
      plateLoad(kg(140), kg(20), metric)?.perSide.map((p) => [p.weight.value, p.count]),
    ).toEqual([
      [25, 2],
      [10, 1],
    ]);
    expect(plateLoad(kg(112.5), kg(20), metric)?.perSide.map((p) => p.weight.value)).toEqual([
      25, 20, 1.25,
    ]);
    expect(plateLoad(lb(315), lb(45), imperial)?.perSide).toEqual([{ weight: lb(45), count: 3 }]);
    expect(plateLoad(lb(185), lb(45), imperial)?.perSide.map((p) => p.weight.value)).toEqual([
      45, 25,
    ]);
    expect(
      plateLoad(kg(100), kg(20), [
        { weight: kg(25), pairs: 1 },
        { weight: kg(20), pairs: 2 },
      ])?.perSide,
    ).toEqual([{ weight: kg(20), count: 2 }]);
    expect(plateLoad(kg(105), kg(20), [{ weight: kg(20), pairs: 2 }], kg(2.5))).toMatchObject({
      exact: true,
      load: kg(105),
    });
    expect(plateLoad(kg(25), kg(20), [{ weight: kg(5), pairs: 1 }])).toMatchObject({
      exact: false,
      load: kg(20),
      above: 30,
      below: 20,
    });
    expect(plateLoad(kg(10), kg(20), metric)).toMatchObject({
      load: kg(20),
      below: null,
      above: 20,
    });
    expect(plateLoad(kg(200), kg(20), [])).toMatchObject({ load: kg(20), above: null });
    expect(plateLoad(lb(135), kg(lbToKg(45)), imperial)).toMatchObject({ exact: true });
    expect(plateLoad(kg(lbToKg(135)), lb(45), imperial)).toMatchObject({ exact: true });
    expect(plateLoad(kg(50), kg(20), [{ weight: kg(5), pairs: -1 }])).toBeNull();
    expect(plateLoad(kg(NaN), kg(20), metric)).toBeNull();
  });

  it('[TR-6] finds the nearest feasible load without exceeding the inventory', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 30 }), { maxLength: 5 }),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 400 }),
        (weights, pairs, target) => {
          const stock: PlateStock[] = weights.map((value) => ({
            weight: { value, unit: 'kg' },
            pairs,
          }));
          const loaded = present(
            plateLoad({ value: target, unit: 'kg' }, { value: 20, unit: 'kg' }, stock),
          );
          const allLoads = weights.reduce(
            (prior, value) =>
              prior.flatMap((load) =>
                Array.from({ length: pairs + 1 }, (_, count) => load + 2 * value * count),
              ),
            [20],
          );
          const closest = allLoads.sort(
            (a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b,
          )[0];
          const computed = loaded.perSide.reduce(
            (total, pick) => total + 2 * pick.count * pick.weight.value,
            20,
          );
          expect(loaded.load.value).toBe(closest);
          expect(computed).toBe(closest);
          expect(loaded.perSide.every((pick) => pick.count <= pairs)).toBe(true);
        },
      ),
    );
  });

  const exposure = (reps: number, loadKg = 100, rir = 2) => ({
    loadKg,
    sets: [{ loadKg, reps, rir }],
  });
  const base: ProgressionInput = {
    rule: 'double',
    repMin: 8,
    repMax: 12,
    incrementKg: 2.5,
    history: [],
  };

  it('[PG-4] handles double and linear progression, capped physical jumps and paused lifts', () => {
    expect(progression({ ...base, history: [exposure(12)], targetRir: 2 })).toEqual({
      loadKg: 102.5,
      reps: [8],
      reason: 'increaseLoad',
    });
    expect(progression({ ...base, history: [exposure(11)] })).toMatchObject({
      reps: [12],
      reason: 'increaseReps',
    });
    expect(progression({ ...base, history: [exposure(7)] })).toMatchObject({
      loadKg: 100,
      reason: 'repeat',
    });
    expect(progression({ ...base, history: [exposure(7), exposure(7)] })).toMatchObject({
      loadKg: 90,
      reason: 'reset',
    });
    expect(progression({ ...base, history: [exposure(12, 10)] })).toMatchObject({
      loadKg: 10,
      reason: 'capped',
      blockedLoadKg: 12.5,
      blockedJumpPct: 25,
    });
    expect(
      progression({ ...base, history: [exposure(12, 20)], availableLoadsKg: [10, 20, 22, 30] }),
    ).toMatchObject({ loadKg: 22 });
    expect(
      progression({ ...base, history: [exposure(12, 20)], availableLoadsKg: [10, 20, 25] }),
    ).toMatchObject({ loadKg: 20, reason: 'capped', blockedLoadKg: 25, blockedJumpPct: 25 });
    expect(
      progression({ ...base, rule: 'linear', repMin: 5, repMax: 5, history: [exposure(5)] }),
    ).toMatchObject({ loadKg: 102.5 });
    const miss = exposure(4);
    expect(
      progression({ ...base, rule: 'linear', repMin: 5, repMax: 5, history: [miss, miss] }),
    ).toMatchObject({ reason: 'repeat' });
    expect(
      progression({ ...base, rule: 'linear', repMin: 5, repMax: 5, history: [miss, miss, miss] }),
    ).toMatchObject({ reason: 'reset' });
    expect(progression({ ...base, paused: true, history: [exposure(12)] })).toBeNull();
    expect(progression(base)).toBeNull();
    expect(defaultIncrementKg('barbell', 'lb')).toBeCloseTo(2.26796);
    expect(defaultIncrementKg('cable', 'kg')).toBe(2.5);
  });

  it('[PG-4] handles RPE prescriptions, EWMA and capped back-offs', () => {
    const rpe = {
      ...base,
      rule: 'rpe',
      repMin: 5,
      repMax: 5,
      targetRpe: 8,
      history: [exposure(5, 95), exposure(5, 100)],
    } as const;
    expect(progression(rpe)).toMatchObject({ loadKg: 97.5, reps: [5], reason: 'targetRpe' });
    expect(progression({ ...rpe, targetRpe: null })).toBeNull();
    expect(rpeBackoff(rpe, 100, 8.5, 8)).toBe(97.5);
    expect(rpeBackoff(rpe, 100, 4, 8)).toBe(110);
    expect(rpeBackoff(rpe, 100, 11, 8)).toBeNull();
  });

  it('[PG-4] restarts stalls after a load increase across double and linear schemes', () => {
    const session = (reps: number, loadKg: number, rir?: number) => ({
      loadKg,
      sets: Array.from({ length: 3 }, () => ({
        reps,
        loadKg,
        ...(rir === undefined ? {} : { rir }),
      })),
    });
    for (const rir of [undefined, 1]) {
      expect(
        progression({
          ...base,
          history: [session(12, 100, rir), session(8, 102.5, rir), session(9, 102.5, rir)],
        }),
      ).toMatchObject({ reason: 'increaseReps', loadKg: 102.5, reps: [10, 10, 10] });
    }
    expect(
      progression({
        ...base,
        repMin: 6,
        repMax: 10,
        history: [session(10, 60), session(6, 62.5), session(7, 62.5)],
      }),
    ).toMatchObject({ reason: 'increaseReps', loadKg: 62.5 });
    expect(
      progression({
        ...base,
        rule: 'linear',
        repMin: 5,
        repMax: 5,
        history: [session(5, 100), session(5, 102.5), session(5, 105)],
      }),
    ).toMatchObject({ reason: 'increaseLoad', loadKg: 107.5 });
  });

  it('[PG-4] never resets a steady rep climb at the new load', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 25, max: 250 }),
        fc.integer({ min: 4, max: 8 }),
        fc.integer({ min: 3, max: 5 }),
        (load, repMin, count) => {
          const repMax = repMin + count;
          const history = [
            exposure(repMax, load),
            ...Array.from({ length: count }, (_, index) => exposure(repMin + index, load + 2.5)),
          ];
          for (let length = 2; length <= history.length; length++) {
            expect(
              progression({ ...base, repMin, repMax, history: history.slice(0, length) })?.reason,
            ).toBe('increaseReps');
          }
        },
      ),
    );
  });

  it('[PR-2] stays monotone in logged RIR including beyond the RTS range', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.double({ min: 1, max: 500, noNaN: true }),
        fc.double({ min: 0, max: 8, noNaN: true }),
        fc.double({ min: 0, max: 8, noNaN: true }),
        (reps, loadKg, rir, change) => {
          expect(e1rm({ reps, loadKg, rir: rir + change })).toBeGreaterThanOrEqual(
            present(e1rm({ reps, loadKg, rir })),
          );
        },
      ),
    );
  });

  it('[PR-1] never lowers scores when adding or swapping catalog exercises and names new groups', () => {
    const mapping = fc.constantFrom(
      ...Object.values(ANCHOR_VARIATIONS),
      ...(['squat', 'bench', 'deadlift', 'ohp', 'pullup', 'row', 'curl'] as const).map(
        (anchor) => ({ anchor, kx: 1 }),
      ),
    );
    const set = fc.record({
      day: fc.constant(today),
      loadKg: fc.integer({ min: 1, max: 400 }),
      reps: fc.integer({ min: 1, max: 12 }),
      mapping,
    });
    fc.assert(
      fc.property(fc.array(set, { maxLength: 10 }), set, set, (history, last, swap) => {
        const before = present(strengthScore({ ...scoreInput, sets: history }));
        const after = present(strengthScore({ ...scoreInput, sets: [...history, last] }));
        for (const updated of [
          after,
          present(strengthScore({ ...scoreInput, sets: [...history, swap] })),
        ]) {
          expect(updated.overall).toBeGreaterThanOrEqual(before.overall);
          for (const [group, score] of Object.entries(before.groups)) {
            expect(updated.groups[group as keyof typeof before.groups]).toBeGreaterThanOrEqual(
              score,
            );
          }
        }
      }),
    );
    const before = strengthScore({ ...scoreInput, sets: [squat] });
    const after = strengthScore({
      ...scoreInput,
      sets: [squat, { ...bench, loadKg: 25, mapping: { anchor: 'curl', kx: 1 } }],
    });
    expect(compareStrengthScores(before, after)).toMatchObject({ newGroups: ['arms'] });
    expect(compareStrengthScores(before, after)?.overallDelta).toBeGreaterThan(0);
  });

  it('[TR-6] bounds mixed-unit plate states and completes a 500 kg search', () => {
    const stock: PlateStock[] = [
      ...STANDARD_PLATES.kg.map((value) => ({ weight: { value, unit: 'kg' as const }, pairs: 10 })),
      ...STANDARD_PLATES.lb.map((value) => ({ weight: { value, unit: 'lb' as const }, pairs: 10 })),
    ];
    const start = Date.now();
    const result = present(plateLoad({ value: 500, unit: 'kg' }, { value: 20, unit: 'kg' }, stock));
    // The state cap below is the real bound on work. The wall-clock ceiling only catches a pathological regression;
    // it is loose because CI machines run many test workers at once (a 250 ms ceiling flaked under load).
    expect(Date.now() - start).toBeLessThan(2000);
    expect(result.stateCount).toBeLessThanOrEqual(PLATE_SEARCH.maxStates);
    expect(result).toMatchObject({ exact: true, searchCapped: false, load: { value: 500 } });
    const capped = present(
      plateLoad({ value: 2000, unit: 'kg' }, { value: 20, unit: 'kg' }, [
        { weight: { value: 0.05, unit: 'kg' }, pairs: 20000 },
      ]),
    );
    expect(capped).toMatchObject({ searchCapped: true, stateCount: PLATE_SEARCH.maxStates });
  });

  it('[PR-3] recovers abductors and adductors at the medium rate', () => {
    for (const muscle of ['abductors', 'adductors'] as const) {
      const set: MuscleSet = {
        day: today,
        completedAt: 0,
        primary: [muscle],
        secondary: [],
        rir: 0,
      };
      expect(muscleFreshness([set], { muscle, nowMs: hours(30), trainingAgeWeeks: 9 })).toBeCloseTo(
        100 - 10 / Math.E,
      );
    }
  });

  it('[PG-5] detects stalls and global fatigue and produces a one-week deload', () => {
    expect(exerciseStalled([exposure(5), exposure(5), exposure(5)])).toBe(true);
    expect(exerciseStalled([exposure(5), exposure(5, 102.5), exposure(5)])).toBe(false);
    expect(exerciseStalled([exposure(5)])).toBe(false);
    const lifts = (e1rmKg: number, rpe: number) =>
      ['squat', 'bench'].map((id) => ({ id, loadKg: 100, e1rmKg, rpe }));
    const sessions = [
      { daysAgo: 13, readiness: 2, lifts: lifts(130, 7) },
      { daysAgo: 7, readiness: 2, lifts: lifts(125, 8) },
      { daysAgo: 0, readiness: 1, lifts: lifts(120, 9) },
    ];
    expect(deloadSignals(sessions, 3)).toMatchObject({
      suggest: true,
      signalCount: 3,
      decliningLifts: 2,
      avgMatchedRpeChange: 2,
    });
    expect(deloadSignals([], 4, 4)).toMatchObject({ suggest: true, scheduled: true });
    expect(deloadSignals([], 4)).toMatchObject({ suggest: false, scheduled: false });
    expect(deloadPrescription(4, 100, 2.5, 2)).toEqual({
      sets: 2,
      loadKg: 90,
      alternativeRir: 5,
      weeks: 1,
    });
    expect(deloadPrescription(0, 100, 2.5)).toBeNull();
    expect(deloadPrescription(4, 100, 0)).toBeNull();
  });
});
