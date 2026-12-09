import type { EquationSex, LifeStage } from './energy.ts';
import { KCAL_PER_GRAM } from './macros.ts';

/** Verified per-meal guidance (DGA 2025–2030, pp. 4–5; accessed 2026-12-08): https://www.realfood.gov/documents/DGA.pdf */
export const DGA_2025_ADDED_SUGAR_MAX_PER_MEAL_G = 10;
/** Daily population reference fractions (science.md §5). */
export const DAILY_REFERENCE_FRACTION = { addedSugars: 0.1, saturatedFat: 0.1 } as const;

interface Reference {
  goal: number | null;
  upper: number | null;
  upperKind?: 'supplemental' | 'synthetic' | 'preformed' | 'cdrr' | 'guideline';
}

const ref = (goal: number | null, upper: number | null = null): Reference => ({ goal, upper });

/** Population references for adults. Key suffixes specify units (McgRae/McgDfe where applicable). */
export function micronutrientReferences(input: {
  ageYears: number;
  equationSex: EquationSex;
  lifeStage?: LifeStage;
  smoker?: boolean;
  energyKcal?: number;
}) {
  const { ageYears, equationSex, lifeStage = 'none', smoker, energyKcal } = input;
  if (
    !Number.isFinite(ageYears) ||
    ageYears < 18 ||
    (energyKcal !== undefined && (!Number.isFinite(energyKcal) || energyKcal < 0))
  )
    return null;
  const pregnancy = lifeStage.startsWith('pregnancy');
  const lactation = lifeStage.startsWith('lactation');
  const select = (male: number, female: number) =>
    equationSex === 'male' ? male : equationSex === 'female' ? female : null;
  const stage = (adult: number | null, pregnant: number, nursing: number) =>
    pregnancy ? pregnant : lactation ? nursing : adult;
  const old = ageYears >= 51;
  const young = ageYears <= 30;
  // NASEM cohorts put 18-year-old adults in the 14–18 DRI band.
  const age18 = ageYears < 19;
  const vitaminC = stage(
    age18 ? select(75, 65) : select(90, 75),
    age18 ? 80 : 85,
    age18 ? 115 : 120,
  );
  return {
    calciumMg: ref(
      age18 ? 1300 : stage(ageYears >= 71 ? 1200 : old ? select(1000, 1200) : 1000, 1000, 1000),
      age18 ? 3000 : old ? 2000 : 2500,
    ),
    ironMg: ref(stage(old ? 8 : age18 ? select(11, 15) : select(8, 18), 27, age18 ? 10 : 9), 45),
    vitaminDMcg: ref(ageYears >= 71 ? 20 : 15, 100),
    magnesiumMg: {
      ...ref(
        stage(
          age18 ? select(410, 360) : young ? select(400, 310) : select(420, 320),
          age18 ? 400 : young ? 350 : 360,
          age18 ? 360 : young ? 310 : 320,
        ),
        350,
      ),
      upperKind: 'supplemental' as const,
    },
    zincMg: ref(
      stage(select(11, age18 ? 9 : 8), age18 ? 12 : 11, age18 ? 13 : 12),
      age18 ? 34 : 40,
    ),
    potassiumMg: ref(
      stage(
        age18 ? select(3000, 2300) : select(3400, 2600),
        age18 ? 2600 : 2900,
        age18 ? 2500 : 2800,
      ),
    ),
    sodiumMg: { ...ref(1500, 2300), upperKind: 'cdrr' as const },
    vitaminAMcgRae: {
      ...ref(stage(select(900, 700), age18 ? 750 : 770, age18 ? 1200 : 1300), age18 ? 2800 : 3000),
      upperKind: 'preformed' as const,
    },
    vitaminCMg: ref(vitaminC === null ? null : vitaminC + (smoker ? 35 : 0), age18 ? 1800 : 2000),
    folateMcgDfe: {
      ...ref(stage(400, 600, 500), age18 ? 800 : 1000),
      upperKind: 'synthetic' as const,
    },
    vitaminB12Mcg: ref(stage(2.4, 2.6, 2.8)),
    vitaminB6Mg: ref(
      stage(old ? select(1.7, 1.5) : age18 ? select(1.3, 1.2) : 1.3, 1.9, 2),
      age18 ? 80 : 100,
    ),
    vitaminEMg: {
      ...ref(lactation ? 19 : 15, age18 ? 800 : 1000),
      upperKind: 'supplemental' as const,
    },
    vitaminKMcg: ref(age18 ? 75 : stage(select(120, 90), 90, 90)),
    cholineMg: ref(stage(select(550, age18 ? 400 : 425), 450, 550), age18 ? 3000 : 3500),
    addedSugarsG: {
      ...ref(
        null,
        energyKcal === undefined
          ? null
          : (energyKcal * DAILY_REFERENCE_FRACTION.addedSugars) / KCAL_PER_GRAM.carbsG,
      ),
      upperKind: 'guideline' as const,
    },
    satFatG: {
      ...ref(
        null,
        energyKcal === undefined
          ? null
          : (energyKcal * DAILY_REFERENCE_FRACTION.saturatedFat) / KCAL_PER_GRAM.fatG,
      ),
      upperKind: 'guideline' as const,
    },
    cholesterolMg: ref(null),
    transFatG: ref(null),
    sugarsG: ref(null),
  } satisfies Record<string, Reference>;
}
