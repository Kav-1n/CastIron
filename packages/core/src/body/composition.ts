export function bmi(weightKg: number, heightCm: number): number | null {
  const result = weightKg / (heightCm / 100) ** 2;
  return weightKg > 0 && heightCm > 0 && Number.isFinite(result) && result > 0 ? result : null;
}

export function bodyComposition(weightKg: number, bodyFatPct: number) {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !(bodyFatPct >= 0 && bodyFatPct <= 100))
    return null;
  const fatMassKg = weightKg * (bodyFatPct / 100);
  return { leanMassKg: weightKg - fatMassKg, fatMassKg };
}

/** Deurenberg population estimate and product bounds (science.md §2). */
export const BODY_FAT_ESTIMATE = {
  bmi: 1.2,
  age: 0.23,
  sex: 10.8,
  intercept: -5.4,
  min: 5,
  max: 55,
} as const;

export function estimateBodyFatPct(
  bmiValue: number,
  ageYears: number,
  equationSex: 'female' | 'male' | 'neither',
): number | null {
  const model = BODY_FAT_ESTIMATE;
  const sex = { female: 0, male: 1, neither: 0.5 }[equationSex];
  const estimate = model.bmi * bmiValue + model.age * ageYears - model.sex * sex + model.intercept;
  return bmiValue > 0 && ageYears >= 18 && Number.isFinite(estimate)
    ? Math.min(model.max, Math.max(model.min, estimate))
    : null;
}
