import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { addDays } from '../schema/common.ts';
import { cmToIn, inToCm, kgToLb, lbToKg } from '../units/units.ts';
import {
  adaptiveTdee,
  ageInYears,
  bmr,
  clampWeeklyChange,
  continuousDeficitStart,
  customSplitMinimumKcal,
  dayCompleteness,
  decideCheckIn,
  energyGoal,
  exerciseBudget,
  formulaTdee,
  kcalToKj,
  kjToKcal,
  isCheckInDue,
  lowIntakeCheckIn,
  MACRO_RULE,
  macroTargets,
  maintenanceBreakDue,
  micronutrientReferences,
  movementKcal,
  netMetKcal,
  proposeCheckIn,
  tissueEnergyDensity,
  trainingDayMacros,
  trainingDayShift,
  validateManualEnergy,
  waterTargetMl,
  CALC_VERSION,
  CUSTOM_MACRO_LIMITS,
  DGA_2025_ADDED_SUGAR_MAX_PER_MEAL_G,
  type CheckInInput,
  type CheckInInvalid,
  type CheckInInvalidReason,
  type CheckInProposal,
  type IntakeDay,
} from './index.ts';

function present<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('Expected a value');
  return value;
}

const profile = { ageYears: 30, heightCm: 180, weightKg: 90, equationSex: 'male' } as const;
const start = '2026-01-01';
const day = (number: number) => addDays(start, number - 1);
const weights = [
  90,
  90.3,
  89.7,
  89.9,
  89.2,
  90,
  null,
  89.4,
  89.9,
  89.1,
  89.5,
  88.8,
  89.3,
  null,
  null,
  89,
  89.3,
  88.5,
  88.8,
  null,
  88.8,
];
const kcals = [
  2250,
  2180,
  2320,
  2100,
  2400,
  null,
  2050,
  2280,
  2200,
  950,
  2350,
  2150,
  null,
  null,
  2300,
  2120,
  2260,
  2400,
  2180,
  2210,
  2290,
];
const weighIns = weights.flatMap((weightKg, i) =>
  weightKg === null ? [] : [{ day: day(i + 1), weightKg }],
);
const intake = kcals.map((energyKcal, i) => ({
  day: day(i + 1),
  energyKcal,
  entryCount: energyKcal === null ? 0 : 1,
  complete: i === 9 ? false : null,
}));
const adaptiveInput = {
  today: day(21),
  profile,
  trendWeightKg: 90,
  bmrKcal: 1880,
  pal: 1.55,
  weighIns,
  intake,
};
const goalInput = {
  goal: 'lose',
  lifeStage: 'none',
  ageYears: 30,
  trendWeightKg: 90,
  heightCm: 180,
  equationSex: 'male',
  bmrKcal: 1880,
  tdeeKcal: 2725,
  densityKcalPerKg: 6965,
} as const;
const macroInput = {
  energyKcal: 2277,
  weightKg: 90,
  heightCm: 180,
  deficit: true,
  preset: 'balanced',
} as const;

describe('Nutrition target calculations', () => {
  it('[TG-1] reproduces the metric, imperial and neither BMR examples', () => {
    const female = bmr({ ageYears: 35, weightKg: 68, heightCm: 165, equationSex: 'female' });
    expect(Math.round(present(female).kcal)).toBe(1375);
    expect(Math.round(present(formulaTdee(present(female).kcal, 1.55)).estimateKcal)).toBe(2132);
    const imperial = {
      ageYears: 28,
      weightKg: lbToKg(185),
      heightCm: inToCm(70),
      equationSex: 'male',
    } as const;
    expect(Math.round(present(bmr(imperial)).kcal)).toBe(1815);
    expect(Math.round(present(bmr({ ...imperial, bodyFatPct: 18 })).kcal)).toBe(1856);
    expect(present(bmr({ ...imperial, equationSex: 'neither' })).kcal).toBeCloseTo(
      present(bmr(imperial)).kcal - 83,
    );
    expect(present(bmr({ ...imperial, heightCm: 231 })).needsConfirmation).toBe(true);
    expect(bmr({ ...imperial, bodyFatPct: 101 })).toBeNull();
    expect(bmr({ ...imperial, ageYears: 17 })).toBeNull();
    expect(bmr({ ...imperial, ageYears: 1e308 })).toBeNull();
    expect(formulaTdee(1880, 3)).toBeNull();
  });

  it('[WB-3] derives age from birth month and the supplied calendar date', () => {
    expect(ageInYears('2008-12', '2026-11-30')).toBe(17);
    expect(ageInYears('2008-12', '2026-12-01')).toBe(18);
    expect(ageInYears('2008-02', '2026-02-30')).toBeNull();
    expect(ageInYears('2030-02', '2026-02-10')).toBeNull();
  });

  it('[TG-2] reproduces the 7, 14 and 21 day estimates and population energy density', () => {
    expect(tissueEnergyDensity(21.63)).toBeCloseTo(6965, -1);
    expect([10, 20, 30, 50].map((kg) => Math.round(present(tissueEnergyDensity(kg))))).toEqual([
      5554, 6832, 7478, 8128,
    ]);
    expect(tissueEnergyDensity(-1)).toBeNull();
    const warmup = adaptiveTdee({ ...adaptiveInput, today: day(7) });
    expect(warmup).toMatchObject({
      status: 'hold',
      source: 'formula',
      confidence: 'initial',
      estimateKcal: 2914,
      daysNeeded: 7,
    });
    const middle = adaptiveTdee({ ...adaptiveInput, today: day(14) });
    expect(middle).toMatchObject({
      status: 'estimated',
      coverage: { days: 14, weighInDays: 12, completeDays: 10 },
    });
    expect(Math.round(present(middle).estimateKcal)).toBe(2806);
    expect(Math.round(present(middle).sdKcal)).toBe(223);
    const final = adaptiveTdee(adaptiveInput);
    expect(final).toMatchObject({
      status: 'estimated',
      source: 'adaptive',
      coverage: { days: 21, weighInDays: 17, completeDays: 17 },
    });
    expect(Math.round(present(final).estimateKcal)).toBe(2725);
    expect(Math.round(present(final).sdKcal)).toBe(124);
  });

  it('[TG-2] holds with missing intake, reuses independent windows, and flags bounds', () => {
    const previous = { estimateKcal: 2700, sdKcal: 120, source: 'adaptive' } as const;
    expect(adaptiveTdee({ ...adaptiveInput, intake: [], previous })).toMatchObject({
      status: 'hold',
      confidence: 'held',
      estimateKcal: 2700,
    });
    const longIntake = Array.from({ length: 84 }, (_, i) => ({
      day: day(i + 1),
      entryCount: 1,
      energyKcal: i < 56 ? 2200 : 2300,
    }));
    const longWeights = longIntake.map(({ day }) => ({ day, weightKg: 90 }));
    const long = adaptiveTdee({
      ...adaptiveInput,
      today: day(84),
      intake: longIntake,
      weighIns: longWeights,
    });
    expect(long?.estimateKcal).toBeLessThan(2400);
    if (long?.status !== 'estimated') throw new Error('Expected an adaptive estimate');
    expect(long.inputs.observationWeight).toBeTypeOf('number');
    expect(long.inputs.priorEstimateKcal).toBeTypeOf('number');
    expect(
      adaptiveTdee({
        ...adaptiveInput,
        today: day(84),
        intake: longIntake.slice(-28),
        weighIns: longWeights,
      })?.estimateKcal,
    ).toBeGreaterThan(present(long).estimateKcal);
    expect(
      adaptiveTdee({
        ...adaptiveInput,
        today: day(84),
        intake: longIntake.map((entry) => ({ ...entry, energyKcal: 100 })),
        weighIns: longWeights,
      }),
    ).toMatchObject({ estimateKcal: 1880, confidence: 'bounded' });
    expect(adaptiveTdee({ ...adaptiveInput, trendWeightKg: 0 })).toBeNull();
  });

  it('[TG-5] derives goal deltas, caps and floor rules from the goal', () => {
    expect(energyGoal(goalInput)).toMatchObject({
      status: 'ok',
      energyKcal: 2277,
      rateKgPerWeek: -0.45,
      floorApplied: false,
    });
    expect(energyGoal({ ...goalInput, tdeeKcal: 1700, ratePctPerWeek: -40 })).toMatchObject({
      status: 'ok',
      energyKcal: 1500,
      rateKgPerWeek: -0.9,
      floorApplied: true,
      belowBmr: true,
    });
    expect(energyGoal({ ...goalInput, trendWeightKg: 180, ratePctPerWeek: 1 })).toMatchObject({
      rateKgPerWeek: -1,
    });
    expect(energyGoal({ ...goalInput, goal: 'gain', ratePctPerWeek: 1 })).toMatchObject({
      rateKgPerWeek: 0.45,
    });
    expect(energyGoal({ ...goalInput, goal: 'track' }).status).toBe('tracking');
    expect(energyGoal({ ...goalInput, goalWeightKg: 50 }).status).toBe('lowBmi');
    expect(energyGoal({ ...goalInput, trendWeightKg: 50 }).status).toBe('lowBmi');
    expect(energyGoal({ ...goalInput, lifeStage: 'lactation0to6' }).status).toBe('lifeStage');
    expect(energyGoal({ ...goalInput, ageYears: 17 }).status).toBe('adultTargetsOnly');
    expect(energyGoal({ ...goalInput, ratePctPerWeek: Infinity }).status).toBe('invalid');
    expect(validateManualEnergy(1200, 1500, false)).toBe('ackRequired');
    expect(validateManualEnergy(1200, 1500, true)).toBe('ok');
    expect(validateManualEnergy(1200, 1500, true, 2200)).toBe('invalid');
  });

  it('[TG-1] computes all presets and rounds after allocating energy', () => {
    const balanced = macroTargets(macroInput);
    expect(balanced?.targets).toEqual({
      energyKcal: 2276,
      proteinG: 180,
      fatG: 76,
      carbsG: 218,
      fiberG: 32,
    });
    expect(macroTargets({ ...macroInput, preset: 'highProtein' })?.targets.proteinG).toBe(216);
    expect(macroTargets({ ...macroInput, preset: 'lowCarb' })?.targets.carbsG).toBe(114);
    expect(macroTargets({ ...macroInput, preset: 'keto' })?.targets.carbsG).toBe(25);
    expect(
      macroTargets({ ...macroInput, bodyFatPct: 20, leanMassMode: true })?.targets.proteinG,
    ).toBe(187);
    expect(macroTargets({ ...macroInput, weightKg: 110 })?.proteinBasisKg).toBeCloseTo(81);
    expect('lowFat' in present(balanced)).toBe(false);
    // At 110 kg / 180 cm (BMI 33.95 >= 30), proteinBasisKg = 81 kg; 0.8 * 81 = 64.8 g,
    // floored to ceil(0.8 * 110) = 88 g (352 kcal); fat = 2400 * 30% / 9 = 80 g (720 kcal).
    const flooredCustom = macroTargets({
      ...macroInput,
      energyKcal: 2400,
      weightKg: 110,
      preset: 'custom',
      custom: { proteinGPerKg: 0.8, fatPct: 30 },
    });
    expect(flooredCustom).toMatchObject({
      proteinRate: 0.8,
      proteinFloorG: 88,
      targets: { proteinG: 88, fatG: 80 },
    });
    expect(macroTargets({ ...macroInput, preset: 'custom' })).toBeNull();
    expect(macroTargets({ ...macroInput, energyKcal: 10 })).toBeNull();
    expect(macroTargets({ ...macroInput, heightCm: 0 })).toBeNull();
    expect(macroTargets({ ...macroInput, bodyFatPct: 102 })).toBeNull();
    expect(macroTargets({ ...macroInput, energyKcal: NaN })).toBeNull();
  });

  it('[TG-1] computes custom protein g/kg and fat % splits across basis modes, bounds, and check-ins', () => {
    const limitsCheck: {
      readonly proteinGPerKg: { readonly min: 0.8; readonly max: 4 };
      readonly fatPct: { readonly min: 20; readonly max: 80 };
    } = CUSTOM_MACRO_LIMITS;
    expect(limitsCheck).toEqual({
      proteinGPerKg: { min: 0.8, max: 4 },
      fatPct: { min: 20, max: 80 },
    });
    expect(Object.isFrozen(CUSTOM_MACRO_LIMITS)).toBe(true);
    expect(Object.isFrozen(CUSTOM_MACRO_LIMITS.proteinGPerKg)).toBe(true);
    expect(Object.isFrozen(CUSTOM_MACRO_LIMITS.fatPct)).toBe(true);
    expect('fatWarning' in MACRO_RULE).toBe(false);

    // 4a. 2,277 kcal, 90 kg, 180 cm (BMI 27.78 < 30 -> basis 90 kg), deficit, custom { 2, 30 }:
    // protein = 2 * 90 = 180 g (720 kcal); fat = 2277 * 30 / 100 / 9 = 75.9 -> 76 g (684 kcal);
    // carbs = (2277 - 720 - 683.1) / 4 = 218.475 -> 218 g (872 kcal); fiber = round(2277 * 0.014) = 32 g;
    // published energyKcal = 720 + 684 + 872 = 2,276 kcal (identical to balanced in science.md §4).
    const worked = present(
      macroTargets({
        ...macroInput,
        preset: 'custom',
        custom: { proteinGPerKg: 2, fatPct: 30 },
      }),
    );
    expect(worked).toEqual({
      targets: { energyKcal: 2276, proteinG: 180, fatG: 76, carbsG: 218, fiberG: 32 },
      proteinBasisKg: 90,
      proteinRate: 2,
      proteinFloorG: 72,
      fatFloorG: 51,
      lowCarbs: false,
    });
    expect('lowFat' in worked).toBe(false);

    // 4b. leanMassMode with 20% body fat at 90 kg -> leanMassKg = 90 * (1 - 0.20) = 72 kg:
    // custom { 2.5, 25 } at 2,500 kcal -> protein = 2.5 * 72 = 180 g (720 kcal);
    // fat = 2500 * 25 / 100 / 9 = 69.444... -> 69 g (621 kcal);
    // carbs = (2500 - 720 - 625) / 4 = 288.75 -> 289 g (1,156 kcal); fiber = round(2500 * 0.014) = 35 g;
    // published energyKcal = 720 + 621 + 1156 = 2,497 kcal.
    expect(
      macroTargets({
        energyKcal: 2500,
        weightKg: 90,
        heightCm: 180,
        bodyFatPct: 20,
        deficit: false,
        leanMassMode: true,
        preset: 'custom',
        custom: { proteinGPerKg: 2.5, fatPct: 25 },
      }),
    ).toMatchObject({
      proteinBasisKg: 72,
      proteinRate: 2.5,
      targets: { energyKcal: 2497, proteinG: 180, fatG: 69, carbsG: 289, fiberG: 35 },
    });

    // 4c. 110 kg, 180 cm, no body fat -> BMI = 110 / 3.24 = 33.95 >= 30 -> referenceKg = 25 * 3.24 = 81 kg:
    // custom { 2, 30 } at 2,400 kcal -> protein = 2 * 81 = 162 g (648 kcal, >= ceil(0.8 * 110) = 88 g);
    // fat = 2400 * 30 / 100 / 9 = 80 g (720 kcal); carbs = (2400 - 648 - 720) / 4 = 258 g (1,032 kcal);
    // fiber = round(2400 * 0.014) = 34 g; published energyKcal = 648 + 720 + 1032 = 2,400 kcal.
    const bmiRef = present(
      macroTargets({
        energyKcal: 2400,
        weightKg: 110,
        heightCm: 180,
        deficit: true,
        preset: 'custom',
        custom: { proteinGPerKg: 2, fatPct: 30 },
      }),
    );
    expect(bmiRef.proteinBasisKg).toBeCloseTo(81);
    expect(bmiRef.proteinRate).toBe(2);
    expect(bmiRef.targets).toEqual({
      energyKcal: 2400,
      proteinG: 162,
      fatG: 80,
      carbsG: 258,
      fiberG: 34,
    });

    // 4d. Inclusive boundaries at 3,000 kcal, 80 kg, 180 cm (BMI 24.69 < 30 -> basis 80 kg, floor 64 g, fatFloor 67 g):
    // • { 0.8, 20 }: protein = 0.8 * 80 = 64 g (256 kcal); fat = 3000 * 20 / 100 / 9 = 66.67 -> 67 g (603 kcal);
    //   carbs = (3000 - 256 - 600) / 4 = 536 g (2,144 kcal); energy = 3,003 kcal; fiber = 42 g.
    // • { 4, 20 }: protein = 4 * 80 = 320 g (1,280 kcal); fat = 67 g (603 kcal);
    //   carbs = (3000 - 1280 - 600) / 4 = 280 g (1,120 kcal); energy = 3,003 kcal.
    // • { 0.8, 80 }: protein = 64 g (256 kcal); fat = 3000 * 80 / 100 / 9 = 266.67 -> 267 g (2,403 kcal);
    //   carbs = (3000 - 256 - 2400) / 4 = 86 g (344 kcal, < 130 g -> lowCarbs: true); energy = 3,003 kcal.
    const boundaryBase = {
      energyKcal: 3000,
      weightKg: 80,
      heightCm: 180,
      deficit: false,
      preset: 'custom' as const,
    };
    expect(
      macroTargets({ ...boundaryBase, custom: { proteinGPerKg: 0.8, fatPct: 20 } }),
    ).toMatchObject({
      proteinRate: 0.8,
      lowCarbs: false,
      targets: { energyKcal: 3003, proteinG: 64, fatG: 67, carbsG: 536, fiberG: 42 },
    });
    expect(
      macroTargets({ ...boundaryBase, custom: { proteinGPerKg: 4, fatPct: 20 } }),
    ).toMatchObject({
      proteinRate: 4,
      lowCarbs: false,
      targets: { energyKcal: 3003, proteinG: 320, fatG: 67, carbsG: 280, fiberG: 42 },
    });
    expect(
      macroTargets({ ...boundaryBase, custom: { proteinGPerKg: 0.8, fatPct: 80 } }),
    ).toMatchObject({
      proteinRate: 0.8,
      lowCarbs: true,
      targets: { energyKcal: 3003, proteinG: 64, fatG: 267, carbsG: 86, fiberG: 42 },
    });
    expect(macroTargets(boundaryBase)).toBeNull();
    expect(macroTargets({ ...boundaryBase, custom: null })).toBeNull();
    for (const badProtein of [0.79, 4.01, NaN, Infinity, -Infinity]) {
      expect(
        macroTargets({ ...boundaryBase, custom: { proteinGPerKg: badProtein, fatPct: 30 } }),
      ).toBeNull();
    }
    for (const badFat of [19.9, 80.1, NaN, Infinity, -Infinity]) {
      expect(
        macroTargets({ ...boundaryBase, custom: { proteinGPerKg: 2, fatPct: badFat } }),
      ).toBeNull();
    }

    // 4e. { 4, 80 } at 1,500 kcal, 100 kg, 190 cm (BMI 27.70 -> basis 100 kg):
    // protein = 4 * 100 = 400 g (1,600 kcal), fat = round(1500 * 80 / 100 / 9) = 133 g (1,197 kcal);
    // nonCarbKcal = 2,797 > 1,504.5 kcal -> null.
    expect(
      macroTargets({
        energyKcal: 1500,
        weightKg: 100,
        heightCm: 190,
        deficit: true,
        preset: 'custom',
        custom: { proteinGPerKg: 4, fatPct: 80 },
      }),
    ).toBeNull();

    // 4f. Same custom split { 1.8, 25 } at 90 kg, 180 cm across 2,000 and 2,600 kcal:
    // protein = 1.8 * 90 = 162 g (648 kcal) in both cases.
    // • 2,000 kcal: fat = 2000 * 25 / 100 / 9 = 55.56 -> 56 g; carbs = (2000 - 648 - 500) / 4 = 213 g.
    // • 2,600 kcal: fat = 2600 * 25 / 100 / 9 = 72.22 -> 72 g; carbs = (2600 - 648 - 650) / 4 = 325.5 -> 326 g.
    const split = { proteinGPerKg: 1.8, fatPct: 25 } as const;
    const at2000 = present(
      macroTargets({ ...macroInput, energyKcal: 2000, preset: 'custom', custom: split }),
    );
    const at2600 = present(
      macroTargets({ ...macroInput, energyKcal: 2600, preset: 'custom', custom: split }),
    );
    expect(at2000.targets).toMatchObject({ proteinG: 162, fatG: 56, carbsG: 213 });
    expect(at2600.targets).toMatchObject({ proteinG: 162, fatG: 72, carbsG: 326 });
    expect(at2000.targets.proteinG).toBe(at2600.targets.proteinG);

    const checkInProposal = proposeCheckIn({
      ...adaptiveInput,
      mode: 'adaptive',
      goal: 'lose',
      lifeStage: 'none',
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      macros: { preset: 'custom', custom: split, leanMassMode: false },
    });
    if (checkInProposal.status !== 'ok') throw new Error('Expected custom check-in proposal');
    expect(checkInProposal.inputs.macroInput?.custom).toEqual(split);
    // trendWeightKg = 90 -> proteinG = 1.8 * 90 = 162 g.
    expect(checkInProposal.targets.proteinG).toBe(162);

    // 4g. fast-check property: whenever non-null, proteinG = max(proteinFloorG, round(proteinGPerKg * proteinBasisKg))
    // and carbsG >= 0.
    let nonNullRuns = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 1200, max: 5000 }),
        fc.double({ min: 40, max: 200, noNaN: true }),
        fc.double({ min: 130, max: 220, noNaN: true }),
        fc.option(fc.double({ min: 5, max: 55, noNaN: true }), { nil: null }),
        fc.boolean(),
        fc.boolean(),
        fc.double({
          min: CUSTOM_MACRO_LIMITS.proteinGPerKg.min,
          max: CUSTOM_MACRO_LIMITS.proteinGPerKg.max,
          noNaN: true,
        }),
        fc.double({
          min: CUSTOM_MACRO_LIMITS.fatPct.min,
          max: CUSTOM_MACRO_LIMITS.fatPct.max,
          noNaN: true,
        }),
        (
          energyKcal,
          weightKg,
          heightCm,
          bodyFatPct,
          deficit,
          leanMassMode,
          proteinGPerKg,
          fatPct,
        ) => {
          const out = macroTargets({
            energyKcal,
            weightKg,
            heightCm,
            bodyFatPct,
            deficit,
            leanMassMode,
            preset: 'custom',
            custom: { proteinGPerKg, fatPct },
          });
          if (out === null) return;
          nonNullRuns++;
          const bmiVal = weightKg / (heightCm / 100) ** 2;
          const expectedBasisKg =
            bodyFatPct !== null
              ? leanMassMode
                ? weightKg * (1 - bodyFatPct / 100)
                : weightKg
              : bmiVal >= 30
                ? 25 * (heightCm / 100) ** 2
                : weightKg;
          const expectedFloorG = Math.ceil(0.8 * weightKg);
          expect(out.proteinBasisKg).toBeCloseTo(expectedBasisKg, 10);
          expect(out.proteinRate).toBe(proteinGPerKg);
          expect(out.targets.proteinG).toBe(
            Math.max(expectedFloorG, Math.round(proteinGPerKg * expectedBasisKg)),
          );
          expect(out.targets.carbsG).toBeGreaterThanOrEqual(0);
          expect('lowFat' in out).toBe(false);
        },
      ),
    );
    expect(nonNullRuns).toBeGreaterThan(0);
  });

  it('[TG-1] finds the exact minimum whole-kcal energy for a custom macro split', () => {
    // Review issue 3 vector: 100 kg, 180 cm, no body fat -> BMI = 100 / 3.24 = 30.86 >= 30,
    // so proteinBasisKg = 25 * 1.8^2 = 81 kg; proteinG = max(ceil(0.8 * 100), round(3 * 81)) = 243 g (972 kcal).
    // With fatPct = 50, fat(e) = e / 18 and nonCarbKcal(e) = 972 + 9 * round(e / 18), accepted iff <= e + 4.
    // • At e = 1,800: fatG = 100 g (900 kcal) -> 1,872 > 1,804 -> null.
    // • At e = 1,934: round(1934 / 18) = 107 g (963 kcal) -> 1,935 <= 1,938 -> non-null,
    //   but at e = 1,935..1,939, 1935 / 18 = 107.5 rounds to 108 g (972 kcal) -> 1,944 > e + 4 -> null!
    // • At e = 1,940: fatG = 108 g (972 kcal) -> 1,944 <= 1,944 -> non-null, and at the next .5 jump
    //   (e = 1,953, fatG = 109 g = 981 kcal), 972 + 981 = 1,953 <= 1,957 -> non-null for all e >= 1,940.
    const reviewCase = {
      weightKg: 100,
      heightCm: 180,
      deficit: true,
      preset: 'custom' as const,
      custom: { proteinGPerKg: 3, fatPct: 50 },
    };
    expect(customSplitMinimumKcal(reviewCase)).toBe(1940);
    expect(macroTargets({ ...reviewCase, energyKcal: 1800 })).toBeNull();
    expect(macroTargets({ ...reviewCase, energyKcal: 1934 })).not.toBeNull();
    expect(macroTargets({ ...reviewCase, energyKcal: 1939 })).toBeNull();
    expect(macroTargets({ ...reviewCase, energyKcal: 1940 })).not.toBeNull();

    // 90 kg, 180 cm (BMI 27.78 -> basis 90 kg), custom { 2, 30 }:
    // proteinG = 180 g (720 kcal), fat(e) = e / 30.
    // • At e = 1,021: round(1021 / 30) = 34 g (306 kcal) -> 720 + 306 = 1,026 > 1,025 -> null.
    // • At e = 1,022..1,034: fatG = 34 g -> 1,026 <= e + 4 -> non-null; at e = 1,035 (34.5 -> 35 g = 315 kcal),
    //   720 + 315 = 1,035 <= 1,039 -> non-null for every e >= 1,022.
    expect(
      customSplitMinimumKcal({
        weightKg: 90,
        heightCm: 180,
        deficit: true,
        preset: 'custom',
        custom: { proteinGPerKg: 2, fatPct: 30 },
      }),
    ).toBe(1022);

    // Invalid presets, splits, and body inputs return null.
    expect(
      customSplitMinimumKcal({
        weightKg: 90,
        heightCm: 180,
        deficit: true,
        preset: 'balanced',
        custom: { proteinGPerKg: 2, fatPct: 30 },
      }),
    ).toBeNull();
    expect(
      customSplitMinimumKcal({ weightKg: 90, heightCm: 180, deficit: true, preset: 'custom' }),
    ).toBeNull();
    expect(
      customSplitMinimumKcal({
        weightKg: 90,
        heightCm: 180,
        deficit: true,
        preset: 'custom',
        custom: null,
      }),
    ).toBeNull();
    for (const custom of [
      { proteinGPerKg: 0.79, fatPct: 30 },
      { proteinGPerKg: 4.01, fatPct: 30 },
      { proteinGPerKg: 2, fatPct: 19.9 },
      { proteinGPerKg: 2, fatPct: 80.1 },
      { proteinGPerKg: NaN, fatPct: 30 },
      { proteinGPerKg: 2, fatPct: Infinity },
    ]) {
      expect(
        customSplitMinimumKcal({
          weightKg: 90,
          heightCm: 180,
          deficit: true,
          preset: 'custom',
          custom,
        }),
      ).toBeNull();
    }
    expect(
      customSplitMinimumKcal({
        weightKg: 0,
        heightCm: 180,
        deficit: true,
        preset: 'custom',
        custom: { proteinGPerKg: 2, fatPct: 30 },
      }),
    ).toBeNull();
    expect(
      customSplitMinimumKcal({
        weightKg: 90,
        heightCm: 180,
        bodyFatPct: 105,
        deficit: true,
        preset: 'custom',
        custom: { proteinGPerKg: 2, fatPct: 30 },
      }),
    ).toBeNull();
    expect(
      customSplitMinimumKcal({
        weightKg: 1e16,
        heightCm: 180,
        deficit: true,
        preset: 'custom',
        custom: { proteinGPerKg: 4, fatPct: 80 },
      }),
    ).toBeNull();

    // Very large body exceeding 20,000 kcal: 300 kg, 180 cm, bodyFatPct 10, leanMassMode false ->
    // proteinBasisKg = 300 kg; proteinG = 4 * 300 = 1,200 g (4,800 kcal); fat(e) = 4e / 45.
    // • At e = 23,992: round(4 * 23992 / 45) = round(2132.62) = 2,133 g (19,197 kcal) -> 23,997 > 23,996 -> null.
    // • At e = 23,993: fatG = 2,133 g -> 23,997 <= 23,997 -> non-null, and at e = 24,002 (2,134 g = 19,206 kcal),
    //   4,800 + 19,206 = 24,006 <= 24,006 -> non-null for every integer e >= 23,993.
    const largeBody = {
      weightKg: 300,
      heightCm: 180,
      bodyFatPct: 10,
      leanMassMode: false,
      deficit: false,
      preset: 'custom' as const,
      custom: { proteinGPerKg: 4, fatPct: 80 },
    };
    expect(customSplitMinimumKcal(largeBody)).toBe(23_993);
    expect(macroTargets({ ...largeBody, energyKcal: 23_992 })).toBeNull();
    expect(macroTargets({ ...largeBody, energyKcal: 23_993 })).not.toBeNull();

    // Brute-force property against every integer e from 20,000 (extended to 60,000 when 20,000 is rejected) down to 1.
    fc.assert(
      fc.property(
        fc.double({ min: 40, max: 320, noNaN: true }),
        fc.double({ min: 130, max: 220, noNaN: true }),
        fc.option(fc.double({ min: 5, max: 55, noNaN: true }), { nil: null }),
        fc.boolean(),
        fc.boolean(),
        fc.double({
          min: CUSTOM_MACRO_LIMITS.proteinGPerKg.min,
          max: CUSTOM_MACRO_LIMITS.proteinGPerKg.max,
          noNaN: true,
        }),
        fc.double({
          min: CUSTOM_MACRO_LIMITS.fatPct.min,
          max: CUSTOM_MACRO_LIMITS.fatPct.max,
          noNaN: true,
        }),
        (weightKg, heightCm, bodyFatPct, deficit, leanMassMode, proteinGPerKg, fatPct) => {
          const input = {
            weightKg,
            heightCm,
            bodyFatPct,
            deficit,
            leanMassMode,
            preset: 'custom' as const,
            custom: { proteinGPerKg, fatPct },
          };
          const minKcal = customSplitMinimumKcal(input);
          const scanTop = macroTargets({ ...input, energyKcal: 20_000 }) === null ? 60_000 : 20_000;
          let bruteForce = scanTop;
          for (let e = scanTop; e >= 1; e--) {
            if (macroTargets({ ...input, energyKcal: e }) === null) break;
            bruteForce = e;
          }
          expect(minKcal).toBe(bruteForce);
          expect(macroTargets({ ...input, energyKcal: bruteForce })).not.toBeNull();
          if (bruteForce > 1) {
            expect(macroTargets({ ...input, energyKcal: bruteForce - 1 })).toBeNull();
          }
        },
      ),
    );
  }, 45_000);

  it('[TG-6] preserves weekly energy and respects floors when moving calories and carbs', () => {
    const schedule = [true, false, true, false, true, false, false];
    const shifted = trainingDayShift(2000, schedule, 1500);
    expect(shifted).toEqual([2467, 1650, 2467, 1650, 2466, 1650, 1650]);
    expect(trainingDayShift(1500, schedule, 1500)).toEqual(schedule.map(() => 1500));
    expect(
      trainingDayShift(
        2200,
        schedule.map(() => true),
        1500,
      ),
    ).toEqual(schedule.map(() => 2200));
    expect(trainingDayShift(2200, [], 1500)).toBeNull();
    const base = present(macroTargets(macroInput)).targets;
    const days = present(trainingDayMacros(base, schedule, 1500));
    expect(days[0]?.carbsG).toBeGreaterThan(base.carbsG);
    expect(days.reduce((total, d) => total + d.energyKcal, 0)).toBe(base.energyKcal * 7);
    expect(days.reduce((total, d) => total + d.carbsG, 0)).toBe(base.carbsG * 7);
    expect(trainingDayMacros({ ...base, carbsG: 0 }, schedule, 1500)).toEqual(
      schedule.map(() => ({ ...base, carbsG: 0 })),
    );
    expect(trainingDayMacros({ ...base, carbsG: -1 }, schedule, 1500)).toBeNull();
  });

  it('[TG-4] estimates MET and walking energy and only allows static add-back with low PAL', () => {
    expect(Math.round(present(netMetKcal(1880, 1)))).toBe(196);
    expect(Math.round(present(movementKcal({ weightKg: 80, heightCm: 178, steps: 10_000 })))).toBe(
      295,
    );
    expect(
      movementKcal({ weightKg: 80, distanceKm: 7, heightCm: 178, steps: 10_000, running: true }),
    ).toBe(560);
    expect(movementKcal({ weightKg: 80 })).toBeNull();
    expect(netMetKcal(1880, -1)).toBeNull();
    expect(exerciseBudget('adaptive', 'addBack50', 1.7, 196)).toEqual({ pal: 1.7, addBackKcal: 0 });
    expect(exerciseBudget('static', 'addBack50', 1.7, 196)).toEqual({ pal: 1.4, addBackKcal: 98 });
    expect(exerciseBudget('static', 'addBack50', 1.7, NaN)).toBeNull();
    expect(exerciseBudget('static', 'palIncludesExercise', 1.7, 196)).toEqual({
      pal: 1.7,
      addBackKcal: 0,
    });
  });

  it('[TG-1] returns population references, life-stage additions and beverage targets', () => {
    expect(waterTargetMl({ equationSex: 'male', trainingHours: 1 })).toBe(3500);
    expect(waterTargetMl({ equationSex: 'neither' })).toBe(2600);
    expect(waterTargetMl({ equationSex: 'female', lifeStage: 'pregnancyT1' })).toBe(2400);
    expect(waterTargetMl({ equationSex: 'female', lifeStage: 'lactation0to6' })).toBe(3040);
    expect(waterTargetMl({ equationSex: 'female', overrideMl: null })).toBeNull();
    expect(waterTargetMl({ equationSex: 'female', overrideMl: 1000 })).toBe(1000);
    expect(waterTargetMl({ equationSex: 'female', trainingHours: -1 })).toBeNull();
    expect(formulaTdee(1880, 1.55, 'pregnancyT3')?.estimateKcal).toBe(3366);
    const senior = present(
      micronutrientReferences({
        ageYears: 71,
        equationSex: 'female',
        energyKcal: 2000,
        smoker: true,
      }),
    );
    expect(senior.calciumMg).toEqual({ goal: 1200, upper: 2000 });
    expect(senior.vitaminCMg.goal).toBe(110);
    expect(senior.vitaminDMcg.goal).toBe(20);
    expect(senior.addedSugarsG.upper).toBe(50);
    expect(
      micronutrientReferences({ ageYears: 20, equationSex: 'neither' })?.potassiumMg.goal,
    ).toBeNull();
    expect(
      micronutrientReferences({ ageYears: 32, equationSex: 'female', lifeStage: 'pregnancyT2' })
        ?.potassiumMg.goal,
    ).toBe(2900);
    expect(
      micronutrientReferences({ ageYears: 19, equationSex: 'female', lifeStage: 'lactation0to6' })
        ?.ironMg.goal,
    ).toBe(9);
    expect(micronutrientReferences({ ageYears: 17, equationSex: 'female' })).toBeNull();
    expect(DGA_2025_ADDED_SUGAR_MAX_PER_MEAL_G).toBe(10);
  });

  it('[TG-2] flags unusually small days using past logged days and honors manual completion', () => {
    const history: IntakeDay[] = Array.from({ length: 8 }, (_, i) => ({
      day: day(i + 1),
      entryCount: 1,
      energyKcal: 2000,
    }));
    const current = { day: day(9), entryCount: 1, energyKcal: 999 };
    expect(dayCompleteness(current, history)).toBe('incomplete');
    expect(dayCompleteness({ ...current, complete: true }, history)).toBe('complete');
    expect(dayCompleteness({ ...current, complete: false }, [])).toBe('incomplete');
    expect(dayCompleteness({ ...current, entryCount: 0, complete: true }, history)).toBe(
      'unlogged',
    );
    expect(dayCompleteness({ ...current, energyKcal: 1000 }, history)).toBe('complete');
    expect(dayCompleteness(current, history.slice(0, 6))).toBe('complete');
  });

  it('[TG-3] proposes versioned targets, holds established targets and publishes with a cadence and clamp', () => {
    const previousTdee = { estimateKcal: 2914, sdKcal: 437, source: 'formula' } as const;
    const input = {
      ...adaptiveInput,
      mode: 'adaptive',
      goal: 'lose',
      lifeStage: 'none',
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      macros: { preset: 'balanced' },
      previousTdee,
    } as const;
    const result = proposeCheckIn(input);
    expect(result).toMatchObject({
      status: 'ok',
      effectiveFrom: day(21),
      kind: 'adaptive',
      tdee: { estimateKcal: 2768.3 },
      inputs: { ruleVersion: CALC_VERSION },
    });
    if (result.status !== 'ok') throw new Error('Expected a proposal');
    expect(result.inputs.averageIntakeKcal).toBeCloseTo(2251.43);
    expect(decideCheckIn(result, 'accept')).toMatchObject({
      targets: result.targets,
      tdee: result.tdee,
    });
    expect(decideCheckIn(result, 'keepCurrent')).toBeNull();
    const baseline = present(macroTargets(macroInput)).targets;
    const revised = proposeCheckIn({
      ...input,
      previousTargets: baseline,
      previousTrendWeightKg: 91,
    });
    if (revised.status !== 'ok') throw new Error('Expected a proposed revision');
    expect(revised.inputs.trendChangeKg).toBe(-1);
    expect(Math.abs(revised.targets.energyKcal - baseline.energyKcal)).toBeLessThanOrEqual(
      baseline.energyKcal * 0.05,
    );
    expect(decideCheckIn(revised, 'keepCurrent')).toMatchObject({
      targets: baseline,
      tdee: previousTdee,
    });
    expect(proposeCheckIn({ ...input, goalChange: true, goal: 'maintain' })).toMatchObject({
      kind: 'goalChange',
    });
    expect(
      proposeCheckIn({
        ...input,
        intake: [],
        previousTargets: baseline,
        previousTdee: { ...previousTdee, source: 'adaptive' },
      }).status,
    ).toBe('hold');
    expect(proposeCheckIn({ ...input, intake: [] }).status).toBe('ok');
    expect(proposeCheckIn({ ...input, mode: 'off' }).status).toBe('tracking');
    expect(proposeCheckIn({ ...input, profile: { ...profile, ageYears: 16 } }).status).toBe(
      'adultTargetsOnly',
    );
    expect(proposeCheckIn({ ...input, mode: 'static', activityPal: 0 })).toEqual({
      status: 'invalid',
      reason: 'inputs',
    });
    const manual = { ...baseline, energyKcal: 1400 };
    expect(proposeCheckIn({ ...input, mode: 'manual', manual }).status).toBe('ackRequired');
    expect(proposeCheckIn({ ...input, mode: 'manual', manual, belowFloorAck: true })).toMatchObject(
      { status: 'ok', kind: 'manual', targets: manual },
    );
    expect(proposeCheckIn({ ...input, mode: 'manual', manual: null })).toEqual({
      status: 'invalid',
      reason: 'manualTargets',
    });
    expect(
      proposeCheckIn({ ...input, mode: 'manual', manual: { ...baseline, energyKcal: 0 } }),
    ).toEqual({
      status: 'invalid',
      reason: 'manualTargets',
    });
    expect(isCheckInDue({ today: day(1), weekday: 4, targetsStartDay: day(1) })).toBe(false);
    expect(
      isCheckInDue({ today: day(9), weekday: 4, targetsStartDay: day(1), lastDecisionDay: day(1) }),
    ).toBe(true);
    expect(
      isCheckInDue({ today: day(9), weekday: 4, targetsStartDay: day(1), lastDecisionDay: day(8) }),
    ).toBe(false);
    expect(isCheckInDue({ today: day(9), weekday: 7, targetsStartDay: day(1) })).toBe(false);
    expect(clampWeeklyChange(1200, 1500)).toBe(1300);
    expect(clampWeeklyChange(2000, NaN)).toBeNull();
  });

  it('[TG-7] [WB-5] flags maintenance breaks and 14 consecutive complete below-floor averages', () => {
    expect(maintenanceBreakDue(day(84), start)).toBe(false);
    expect(maintenanceBreakDue(day(85), start)).toBe(true);
    expect(maintenanceBreakDue(day(43), start, 6)).toBe(true);
    expect(maintenanceBreakDue(day(85), null)).toBe(false);
    expect(maintenanceBreakDue(day(85), start, 5)).toBe(false);
    const deficit = {
      effectiveFrom: start,
      targets: { energyKcal: 2000 },
      tdee: { estimateKcal: 2400 },
    };
    expect(continuousDeficitStart(day(85), [deficit, { ...deficit, effectiveFrom: day(70) }])).toBe(
      start,
    );
    expect(
      continuousDeficitStart(day(85), [
        deficit,
        { ...deficit, effectiveFrom: day(70), targets: { energyKcal: 2400 } },
      ]),
    ).toBeNull();
    const streak = Array.from({ length: 20 }, (_, i) => ({
      day: day(i + 1),
      entryCount: 1,
      energyKcal: 1400,
    }));
    expect(lowIntakeCheckIn(day(20), streak, 1500)).toBe(true);
    expect(lowIntakeCheckIn(day(20), streak.slice(4), 1500)).toBe(false);
    expect(lowIntakeCheckIn(day(20), streak, 1400)).toBe(false);
    expect(lowIntakeCheckIn(day(20), streak, NaN)).toBe(false);
  });

  it('keeps realistic scalar outputs finite and round-trips units', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 30, max: 300, noNaN: true }),
        fc.double({ min: 120, max: 230, noNaN: true }),
        (kg, cm) => {
          expect(lbToKg(kgToLb(kg))).toBeCloseTo(kg, 10);
          expect(inToCm(cmToIn(cm))).toBeCloseTo(cm, 10);
          expect(kjToKcal(kcalToKj(kg))).toBeCloseTo(kg, 10);
          expect(Number.isFinite(bmr({ ...profile, weightKg: kg, heightCm: cm })?.kcal)).toBe(true);
        },
      ),
    );
  });

  it('[TG-3] waits a week before the first scheduled weekday and catches up after it', () => {
    const monday = { weekday: 1, targetsStartDay: '2026-01-05', lastDecisionDay: null };
    expect(isCheckInDue({ ...monday, today: '2026-01-05' })).toBe(false);
    expect(isCheckInDue({ ...monday, today: '2026-01-11' })).toBe(false);
    expect(isCheckInDue({ ...monday, today: '2026-01-12' })).toBe(true);
    expect(isCheckInDue({ ...monday, today: '2026-01-13' })).toBe(true);
    const tuesday = { ...monday, targetsStartDay: '2026-01-06' };
    expect(isCheckInDue({ ...tuesday, today: '2026-01-12' })).toBe(false);
    expect(isCheckInDue({ ...tuesday, today: '2026-01-18' })).toBe(false);
    expect(isCheckInDue({ ...tuesday, today: '2026-01-19' })).toBe(true);
  });

  it('[TG-2] [WB-4] suspends gestational and postpartum adaptation and keeps the formula minimum', () => {
    const profile = { weightKg: 65, heightCm: 165, ageYears: 30, equationSex: 'female' } as const;
    const input = {
      today: day(28),
      mode: 'adaptive',
      profile,
      trendWeightKg: 66.8,
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      weighIns: Array.from({ length: 28 }, (_, i) => ({
        day: day(i + 1),
        weightKg: 65 + 0.065 * i,
      })),
      intake: Array.from({ length: 28 }, (_, i) => ({
        day: day(i + 1),
        energyKcal: 2400,
        entryCount: 4,
      })),
      macros: { preset: 'balanced' },
      goal: 'maintain',
      lifeStage: 'pregnancyT2',
    } as const;
    const previousTdee = { estimateKcal: 2000, sdKcal: 100, source: 'adaptive' } as const;
    const pregnancy = proposeCheckIn({ ...input, previousTdee });
    expect(pregnancy).toMatchObject({
      status: 'ok',
      adaptiveSuspended: 'lifeStage',
      targets: { energyKcal: 2466 },
      tdee: { source: 'formula' },
    });
    const lactation = proposeCheckIn({ ...input, lifeStage: 'lactation0to6' });
    expect(lactation).toMatchObject({
      status: 'ok',
      adaptiveSuspended: 'lifeStage',
      tdee: { source: 'formula' },
    });
    if (lactation.status === 'ok')
      expect(lactation.targets.energyKcal).toBeGreaterThanOrEqual(
        lactation.inputs.formula.estimateKcal,
      );
    expect(
      adaptiveTdee({ ...adaptiveInput, profile, lifeStage: 'pregnancyT2', previous: previousTdee }),
    ).toMatchObject({
      status: 'suspended',
      source: 'formula',
      adaptiveSuspended: 'lifeStage',
    });
  });

  it('[TG-3] [TG-5] refuses unsafe keep-current decisions and keeps TDEE smoothing on goal changes', () => {
    const profile = { weightKg: 65, heightCm: 165, ageYears: 30, equationSex: 'female' } as const;
    const prev = { energyKcal: 1300, proteinG: 120, fatG: 40, carbsG: 113, fiberG: 25 };
    const input = {
      today: day(28),
      mode: 'adaptive',
      profile,
      trendWeightKg: 66.8,
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      weighIns: Array.from({ length: 28 }, (_, i) => ({ day: day(i + 1), weightKg: 65 })),
      intake: Array.from({ length: 28 }, (_, i) => ({
        day: day(i + 1),
        energyKcal: 2600,
        entryCount: 4,
      })),
      macros: { preset: 'balanced' },
      goal: 'maintain',
      lifeStage: 'none',
      goalChange: true,
      previousTdee: { estimateKcal: 2000, sdKcal: 100, source: 'adaptive' },
      previousTargets: prev,
    } as const;
    expect(
      decideCheckIn(proposeCheckIn({ ...input, lifeStage: 'pregnancyT2' }), 'keepCurrent'),
    ).toMatchObject({
      status: 'unsafe',
      reasons: ['belowMinimum', 'lifeStage'],
    });
    expect(
      decideCheckIn(
        proposeCheckIn({ ...input, previousTargets: { ...prev, energyKcal: 900 } }),
        'keepCurrent',
      ),
    ).toMatchObject({
      status: 'unsafe',
      reasons: ['belowMinimum'],
    });
    expect(
      decideCheckIn(
        proposeCheckIn({ ...input, profile: { ...profile, ageYears: 17 } }),
        'keepCurrent',
      ),
    ).toMatchObject({
      status: 'adultTargetsOnly',
    });
    const proposal = proposeCheckIn(input);
    expect(proposal).toMatchObject({
      status: 'ok',
      kind: 'goalChange',
      tdee: { estimateKcal: 2100, source: 'adaptive' },
    });
    expect(decideCheckIn(proposal, 'keepCurrent')).toMatchObject({
      status: 'ok',
      kind: 'adaptive',
      inputs: { decision: 'keepCurrent' },
    });
  });

  it('[TG-4] publishes the unclamped formula on static and manual switches', () => {
    const profile = { weightKg: 65, heightCm: 165, ageYears: 30, equationSex: 'female' } as const;
    const base = {
      ...adaptiveInput,
      profile,
      trendWeightKg: 66.8,
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      goal: 'maintain',
      goalChange: true,
      lifeStage: 'none',
      previousTdee: { estimateKcal: 1700, sdKcal: 100, source: 'adaptive' },
      macros: { preset: 'balanced' },
    } as const;
    const result = proposeCheckIn({ ...base, mode: 'static' });
    if (result.status !== 'ok') throw new Error('Expected a static proposal');
    expect(result.tdee.source).toBe('formula');
    expect(result.tdee.estimateKcal).toBeCloseTo(2123.9, 1);
    expect(result.inputs.goalResult.energyKcal).toBe(2124);
    expect(result.targets.energyKcal).toBe(2127); // Whole-gram macros determine the published energy.
    const manual = proposeCheckIn({ ...base, mode: 'manual', manual: result.targets });
    expect(manual).toMatchObject({ status: 'ok', tdee: result.tdee });
  });

  it('[TG-3] records the goal on accept and keep, and preserves deficit history without a prior TDEE', () => {
    const previousTargets = { energyKcal: 1700, proteinG: 100, carbsG: 145, fatG: 80, fiberG: 24 };
    const input = {
      ...adaptiveInput,
      mode: 'adaptive',
      lifeStage: 'none',
      goal: 'lose',
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      macros: { preset: 'balanced' },
      previousTargets,
    } as const;
    const proposal = proposeCheckIn(input);
    if (proposal.status !== 'ok') throw new Error('Expected a check-in proposal');
    expect(decideCheckIn(proposal, 'accept')).toMatchObject({
      status: 'ok',
      goal: 'lose',
      targets: proposal.targets,
    });
    const kept = decideCheckIn(proposal, 'keepCurrent');
    if (kept?.status !== 'ok') throw new Error('Expected a keep-current record');
    expect(kept).toMatchObject({ goal: 'lose', targets: previousTargets, tdee: proposal.tdee });
    const earlier = { effectiveFrom: start, targets: previousTargets, tdee: proposal.tdee };
    expect(continuousDeficitStart(input.today, [earlier, kept])).toBe(start);
    const tracking = proposeCheckIn({ ...input, mode: 'off' });
    expect(decideCheckIn(tracking, 'accept')).toBe(tracking);
    expect(decideCheckIn(tracking, 'keepCurrent')).toEqual({ status: 'tracking' });
  });

  it('[TG-5] validates manual targets with typed macro warnings and independent hard energy rules', () => {
    const input = {
      ...adaptiveInput,
      mode: 'manual',
      goal: 'maintain',
      lifeStage: 'none',
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      macros: { preset: 'balanced' },
      manual: { energyKcal: 1600, proteinG: 0, fatG: 0, carbsG: 0, fiberG: 0 },
    } as const;
    expect(proposeCheckIn(input)).toMatchObject({
      status: 'ok',
      warnings: ['macroEnergyMismatch', 'proteinBelowMinimum', 'fatBelowMinimum'],
    });
    expect(
      proposeCheckIn({ ...input, lifeStage: 'lactation7to12', belowFloorAck: true }).status,
    ).toBe('lifeStage');
    expect(
      proposeCheckIn({
        ...input,
        manual: { ...input.manual, proteinG: 500, fatG: 200, carbsG: 500 },
      }),
    ).toMatchObject({ status: 'ok', warnings: ['macroEnergyMismatch'] });
  });

  it('[WB-4] returns the formula minimum for a pregnancy manual target below it', () => {
    const input = {
      ...adaptiveInput,
      mode: 'manual',
      profile: { weightKg: 65, heightCm: 165, ageYears: 30, equationSex: 'female' },
      trendWeightKg: 66.8,
      goal: 'maintain',
      lifeStage: 'pregnancyT2',
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      macros: { preset: 'balanced' },
      belowFloorAck: true,
      manual: { energyKcal: 1700, proteinG: 100, carbsG: 200, fatG: 55, fiberG: 24 },
    } as const;
    const result = proposeCheckIn(input);
    if (result.status !== 'lifeStage' || !('minimumKcal' in result))
      throw new Error('Expected a life-stage minimum');
    expect(result.minimumKcal).toBeCloseTo(2463.9, 1);
  });

  it('[WB-5] detects a sudden logged drop and tolerates a missing log each week', () => {
    const intake = Array.from({ length: 60 }, (_, i) => ({
      day: day(i + 1),
      energyKcal: i < 28 ? 2000 : 900,
      entryCount: 3,
    }));
    const first =
      present(intake.findIndex((entry) => lowIntakeCheckIn(entry.day, intake, 1200))) + 1;
    expect(first).toBeGreaterThanOrEqual(42);
    expect(first).toBeLessThanOrEqual(48);
    const gaps = intake
      .filter((_, i) => i % 7 !== 3)
      .map((entry) => ({ ...entry, energyKcal: 900 }));
    expect(lowIntakeCheckIn(day(21), gaps, 1200)).toBe(true);
    expect(
      lowIntakeCheckIn(
        day(21),
        gaps.map((entry) => ({ ...entry, complete: false })),
        1200,
      ),
    ).toBe(false);
  });

  it('[NU-6] only considers a zero-energy logged day complete when manually confirmed', () => {
    const zero = { day: start, energyKcal: 0, entryCount: 1 };
    expect(dayCompleteness(zero, [])).toBe('incomplete');
    expect(dayCompleteness({ ...zero, complete: true }, [])).toBe('complete');
  });

  it('[TG-6] conserves weekly energy and macros after rounding across schedules', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 7, maxLength: 7 }),
        fc.integer({ min: 1500, max: 4000 }),
        fc.integer({ min: 0, max: 100 }),
        (schedule, energy, pct) => {
          const shifted = present(trainingDayShift(energy, schedule, 1500, pct));
          expect(shifted.reduce((sum, kcal) => sum + kcal, 0)).toBe(energy * 7);
          const macros = present(macroTargets({ ...macroInput, energyKcal: energy }, 1500)).targets;
          const days = present(trainingDayMacros(macros, schedule, 1500, pct));
          expect(days.reduce((sum, item) => sum + item.energyKcal, 0)).toBe(macros.energyKcal * 7);
          expect(days.reduce((sum, item) => sum + item.carbsG, 0)).toBe(macros.carbsG * 7);
        },
      ),
    );
  });

  it('[TG-3] allows custom splits within the 4.5 kcal cap tolerance, reports customSplit minimum on shortfall, and preserves non-custom presets', () => {
    type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
    const invalidShapeMatches: Same<
      Extract<CheckInProposal, { status: 'invalid' }>,
      CheckInInvalid
    > = true;
    const reasonUnionMatches: Same<CheckInInvalid['reason'], CheckInInvalidReason> = true;
    expect(invalidShapeMatches).toBe(true);
    expect(reasonUnionMatches).toBe(true);

    // Review vector: 100 kg, 180 cm, no body fat, custom { proteinGPerKg: 3, fatPct: 50 } -> minimum 1,940 kcal.
    // With goal 'maintain' and previousTdee = 2,500 kcal (adaptive), goal energy is >= 2,400 kcal, so
    // previousTargets.energyKcal = cap - 100 clamps E to cap (since cap - 100 < 2,000 => range = 100).
    const baseCustom: CheckInInput = {
      today: day(28),
      mode: 'adaptive',
      profile: { ageYears: 30, heightCm: 180, weightKg: 100, equationSex: 'male' },
      trendWeightKg: 100,
      lifeStage: 'none',
      activityPal: 1.55,
      staticExercise: 'palIncludesExercise',
      weighIns: Array.from({ length: 28 }, (_, i) => ({ day: day(i + 1), weightKg: 100 })),
      intake: Array.from({ length: 28 }, (_, i) => ({
        day: day(i + 1),
        energyKcal: 2500,
        entryCount: 3,
      })),
      goal: 'maintain',
      previousTdee: { estimateKcal: 2500, sdKcal: 100, source: 'adaptive' },
      macros: { preset: 'custom', custom: { proteinGPerKg: 3, fatPct: 50 }, leanMassMode: false },
    };

    for (const clampedCap of [1940, 1941, 1942]) {
      const proposal = proposeCheckIn({
        ...baseCustom,
        previousTargets: {
          energyKcal: clampedCap - 100,
          proteinG: 200,
          fatG: 80,
          carbsG: 80,
          fiberG: 26,
        },
      });
      expect(proposal).toMatchObject({
        status: 'ok',
        targets: { energyKcal: 1944, proteinG: 243, fatG: 108, carbsG: 0 },
        inputs: { maximumKcal: clampedCap },
      });
      if (proposal.status === 'ok') {
        expect(proposal.targets.energyKcal).toBeGreaterThanOrEqual(proposal.inputs.minimumKcal);
        expect(proposal.targets.energyKcal).toBeLessThanOrEqual(clampedCap + 4.5);
      }
    }

    // Clamping E to 1,939 (< 1,940) returns typed customSplit invalid with energyKcal and minimumKcal.
    const shortfall = proposeCheckIn({
      ...baseCustom,
      previousTargets: { energyKcal: 1839, proteinG: 200, fatG: 80, carbsG: 80, fiberG: 26 },
    });
    expect(shortfall).toEqual({
      status: 'invalid',
      reason: 'customSplit',
      energyKcal: 1939,
      minimumKcal: 1940,
    });
    expect(decideCheckIn(shortfall, 'accept')).toBe(shortfall);

    // Fractional weekly cap (previousTargets.energyKcal = 2004 -> range = 100.2 -> cap = 2104.2) also succeeds.
    const fractionalCap = proposeCheckIn({
      ...baseCustom,
      previousTargets: { energyKcal: 2004, proteinG: 243, fatG: 108, carbsG: 15, fiberG: 28 },
    });
    expect(fractionalCap.status).toBe('ok');

    // Out-of-bounds custom object -> reason 'inputs'; extreme preset protein overflow -> reason 'macroOverflow'.
    expect(
      proposeCheckIn({
        ...baseCustom,
        macros: { preset: 'custom', custom: { proteinGPerKg: 0.5, fatPct: 30 } },
      }),
    ).toEqual({ status: 'invalid', reason: 'inputs' });
    expect(
      proposeCheckIn({
        ...baseCustom,
        profile: {
          ageYears: 30,
          heightCm: 180,
          weightKg: 260,
          bodyFatPct: 12,
          equationSex: 'male',
        },
        trendWeightKg: 260,
        previousTargets: { energyKcal: 1500, proteinG: 150, fatG: 50, carbsG: 112, fiberG: 21 },
        macros: { preset: 'highProtein' },
      }),
    ).toEqual({ status: 'invalid', reason: 'macroOverflow' });

    // Property: for all non-custom presets (including balanced and keto), every non-invalid proposal
    // matches the exact unrelaxed macroTargets(macroInput, minimumKcal, maximumKcal) calculation.
    fc.assert(
      fc.property(
        fc.constantFrom('balanced', 'highProtein', 'lowCarb', 'keto'),
        fc.constantFrom('adaptive', 'static'),
        fc.constantFrom('lose', 'maintain', 'gain'),
        fc.double({ min: 50, max: 140, noNaN: true }),
        fc.double({ min: 150, max: 205, noNaN: true }),
        fc.boolean(),
        fc.option(fc.integer({ min: 1550, max: 3200 }), { nil: null }),
        (preset, mode, goal, weightKg, heightCm, goalChange, prevKcal) => {
          const checkInput: CheckInInput = {
            ...baseCustom,
            mode,
            goal,
            goalChange,
            profile: { ageYears: 30, heightCm, weightKg, equationSex: 'male' },
            trendWeightKg: weightKg,
            previousTargets:
              prevKcal === null
                ? null
                : { energyKcal: prevKcal, proteinG: 150, fatG: 60, carbsG: 150, fiberG: 25 },
            macros: { preset },
          };
          const out = proposeCheckIn(checkInput);
          if (out.status === 'invalid') {
            expect(['inputs', 'macroOverflow']).toContain(out.reason);
            return;
          }
          if (out.status !== 'ok') return;
          const {
            minimumKcal,
            maximumKcal,
            goalResult,
            macroInput: recordedMacroInput,
          } = out.inputs;
          const expectedEnergy = Math.max(
            minimumKcal,
            Math.min(maximumKcal ?? goalResult.energyKcal, goalResult.energyKcal),
          );
          expect(recordedMacroInput?.energyKcal).toBe(expectedEnergy);
          const legacyMacros = present(
            macroTargets(
              present(recordedMacroInput),
              minimumKcal,
              maximumKcal === null ? undefined : maximumKcal,
            ),
          );
          expect(out.targets).toEqual(legacyMacros.targets);
          expect(out.inputs.macroDetails).toEqual(legacyMacros);
          if (maximumKcal !== null) {
            expect(out.targets.energyKcal).toBeLessThanOrEqual(maximumKcal);
          }
          expect(out.targets.energyKcal).toBeGreaterThanOrEqual(minimumKcal);
        },
      ),
    );
  });
});
