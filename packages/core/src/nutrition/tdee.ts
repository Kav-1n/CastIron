import { bmi, bodyComposition, estimateBodyFatPct } from '../body/composition.ts';
import { dailyWeights, type WeighIn } from '../body/trend.ts';
import { diffDays, type Day } from '../schema/common.ts';
import { completeIntakeDays, type IntakeDay } from './completeness.ts';
import { formulaTdee, type EnergyProfile, type LifeStage } from './energy.ts';

/** Hall/Forbes tissue-energy estimates in kcal/kg and kg (science.md §2). */
export const TISSUE_ENERGY = { leanKcalPerKg: 1816, fatKcalPerKg: 9441, forbesKg: 10.4 } as const;
/** Adaptive model estimates and publication guardrails (science.md §2). */
export const TDEE_RULE = {
  windowDays: 28,
  minDays: 14,
  minWeighInDays: 8,
  minIntakeCoverage: 0.7,
  independentPriorAgeDays: 56,
  autocorrelation: 1.5,
  minResidualSdKg: 0.3,
  driftSdKcal: 150,
  minBmrMultiple: 1,
  maxBmrMultiple: 2.5,
  minWeeklyLimitKcal: 100,
  weeklyLimitFraction: 0.05,
} as const;

export function tissueEnergyDensity(fatMassKg: number): number | null {
  if (!Number.isFinite(fatMassKg) || fatMassKg < 0) return null;
  const model = TISSUE_ENERGY;
  const leanShare = model.forbesKg / (model.forbesKg + fatMassKg);
  return leanShare * model.leanKcalPerKg + (1 - leanShare) * model.fatKcalPerKg;
}

export interface TdeePoint {
  estimateKcal: number;
  sdKcal: number;
  source: 'formula' | 'adaptive';
}

export interface AdaptiveTdeeInput {
  today: Day;
  profile: EnergyProfile;
  trendWeightKg: number;
  bmrKcal: number;
  pal: number;
  lifeStage?: LifeStage;
  weighIns: readonly WeighIn[];
  intake: readonly IntakeDay[];
  previous?: TdeePoint | null;
}

const average = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value / values.length, 0);

function fit(weights: ReturnType<typeof dailyWeights>, first: Day) {
  const points = weights.map((w) => ({ ...w, x: diffDays(first, w.day) }));
  const xs = points.map((point) => point.x);
  const xMean = average(xs);
  const yMean = average(weights.map((w) => w.weightKg));
  const sxx = xs.reduce((sum, x) => sum + (x - xMean) ** 2, 0);
  const slopeKgPerDay =
    points.reduce((sum, w) => sum + (w.x - xMean) * (w.weightKg - yMean), 0) / sxx;
  const residualSum = points.reduce(
    (sum, w) => sum + (w.weightKg - yMean - slopeKgPerDay * (w.x - xMean)) ** 2,
    0,
  );
  const residualSdKg = Math.max(
    TDEE_RULE.minResidualSdKg,
    Math.sqrt(residualSum / (weights.length - 2)),
  );
  return { slopeKgPerDay, slopeSe: residualSdKg / Math.sqrt(sxx), residualSdKg };
}

export function adaptiveTdee(input: AdaptiveTdeeInput) {
  const { today, profile, trendWeightKg, bmrKcal, pal, lifeStage, intake, previous } = input;
  const formula = formulaTdee(bmrKcal, pal, lifeStage);
  if (formula && lifeStage !== undefined && lifeStage !== 'none') {
    // Gestational gain is not ordinary tissue-energy storage. Postpartum weight loss would inflate an adaptive estimate.
    return { ...formula, status: 'suspended' as const, adaptiveSuspended: 'lifeStage' as const };
  }
  const currentBmi = bmi(trendWeightKg, profile.heightCm);
  const bfPct =
    profile.bodyFatPct ??
    (currentBmi === null
      ? null
      : estimateBodyFatPct(currentBmi, profile.ageYears, profile.equationSex));
  const composition = bfPct === null ? null : bodyComposition(trendWeightKg, bfPct);
  const rho = composition && tissueEnergyDensity(composition.fatMassKg);
  if (!formula || rho === null || !Number.isFinite(bmrKcal * TDEE_RULE.maxBmrMultiple)) return null;

  const weights = dailyWeights(input.weighIns.filter((entry) => entry.day <= today));
  const logged = intake
    .filter((day) => day.day <= today && day.entryCount > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
  const complete = completeIntakeDays(logged);
  const first =
    [weights[0]?.day, logged[0]?.day].filter((day) => day !== undefined).sort()[0] ?? today;
  const dataAgeDays = diffDays(first, today) + (weights.length || logged.length ? 1 : 0);
  const rule = TDEE_RULE;
  const windowIndex = (day: Day) => Math.floor(diffDays(day, today) / rule.windowDays);
  const weightWindows = Map.groupBy(weights, (entry) => windowIndex(entry.day));
  const intakeWindows = Map.groupBy(complete, (entry) => windowIndex(entry.day));

  function window(endOffset: number) {
    const days = Math.min(rule.windowDays, Math.max(0, dataAgeDays - endOffset));
    const index = endOffset / rule.windowDays;
    const weighIns = weightWindows.get(index) ?? [];
    const intakeDays = intakeWindows.get(index) ?? [];
    const energy = intakeDays.map((entry) => entry.energyKcal);
    return {
      days,
      weighIns,
      intakeDays,
      energy,
      minComplete: Math.ceil(rule.minIntakeCoverage * days),
    };
  }
  function ready(sample: ReturnType<typeof window>) {
    return (
      sample.days >= rule.minDays &&
      sample.weighIns.length >= rule.minWeighInDays &&
      sample.energy.length >= sample.minComplete
    );
  }

  const current = window(0);
  const coverage = {
    days: current.days,
    weighInDays: current.weighIns.length,
    completeDays: current.energy.length,
  };
  if (!ready(current)) {
    const held =
      previous &&
      previous.estimateKcal > 0 &&
      Number.isFinite(previous.estimateKcal) &&
      previous.sdKcal >= 0 &&
      Number.isFinite(previous.sdKcal)
        ? previous
        : formula;
    // Find the earliest qualifying day if the user logs both a weigh-in and complete intake every day.
    let daysNeeded = 1;
    for (; daysNeeded < rule.windowDays; daysNeeded++) {
      const remains = (entry: { day: Day }) =>
        diffDays(entry.day, today) + daysNeeded < rule.windowDays;
      const days = Math.min(rule.windowDays, current.days + daysNeeded);
      if (
        days >= rule.minDays &&
        current.weighIns.filter(remains).length + daysNeeded >= rule.minWeighInDays &&
        current.intakeDays.filter(remains).length + daysNeeded >=
          Math.ceil(rule.minIntakeCoverage * days)
      )
        break;
    }
    return {
      ...held,
      status: 'hold' as const,
      confidence: held.source === 'adaptive' ? ('held' as const) : ('initial' as const),
      coverage,
      daysNeeded,
      inputs: {
        dataAgeDays,
        bmrKcal,
        pal,
        lifeStage: lifeStage ?? 'none',
        formula,
        trendWeightKg,
        bfPct,
        rho,
      },
    };
  }

  // Work backwards over adjacent independent windows, stopping wherever the formula prior applies or data are sparse.
  const windows = [current];
  for (
    let offset = rule.windowDays;
    dataAgeDays - offset + rule.windowDays >= rule.independentPriorAgeDays;
    offset += rule.windowDays
  ) {
    const earlier = window(offset);
    if (!ready(earlier)) break;
    windows.push(earlier);
  }

  const posterior = (sample: ReturnType<typeof window>, prior: TdeePoint) => {
    const regression = fit(sample.weighIns, first);
    const meanIntakeKcal = average(sample.energy);
    const intakeSeSquared =
      sample.energy.reduce((sum, kcal) => sum + (kcal - meanIntakeKcal) ** 2, 0) /
      (sample.energy.length * (sample.energy.length - 1));
    const observedKcal = meanIntakeKcal - rho * regression.slopeKgPerDay;
    const observationVariance =
      (rule.autocorrelation * rho * regression.slopeSe) ** 2 + intakeSeSquared;
    const priorVariance =
      prior.sdKcal ** 2 + (prior.source === 'adaptive' ? rule.driftSdKcal ** 2 : 0);
    const observationWeight = priorVariance / (priorVariance + observationVariance);
    const unboundedKcal =
      prior.estimateKcal + observationWeight * (observedKcal - prior.estimateKcal);
    const lowerKcal = bmrKcal * rule.minBmrMultiple;
    const upperKcal = bmrKcal * rule.maxBmrMultiple;
    const estimateKcal = Math.max(lowerKcal, Math.min(upperKcal, unboundedKcal));
    const sdKcal = Math.sqrt(observationWeight * observationVariance);
    if (![observedKcal, sdKcal, unboundedKcal, estimateKcal].every(Number.isFinite)) return null;
    const atBound = estimateKcal === lowerKcal || estimateKcal === upperKcal;
    return {
      estimateKcal,
      sdKcal,
      source: 'adaptive' as const,
      status: 'estimated' as const,
      confidence: atBound ? ('bounded' as const) : ('adaptive' as const),
      coverage,
      daysNeeded: 0,
      inputs: {
        ...regression,
        dataAgeDays,
        bmrKcal,
        pal,
        lifeStage: lifeStage ?? 'none',
        formula,
        trendWeightKg,
        bfPct,
        rho,
        meanIntakeKcal,
        intakeSeSquared,
        observedKcal,
        observationVariance,
        priorEstimateKcal: prior.estimateKcal,
        priorVariance,
        observationWeight,
        unboundedKcal,
        lowerKcal,
        upperKcal,
      },
    };
  };

  let prior: TdeePoint = formula;
  for (const sample of windows.slice(1).reverse()) prior = posterior(sample, prior) ?? formula;
  return posterior(current, prior);
}

export function clampWeeklyChange(previousKcal: number, proposedKcal: number): number | null {
  if (![previousKcal, proposedKcal].every((value) => value >= 0 && Number.isFinite(value)))
    return null;
  const limit = Math.max(
    TDEE_RULE.minWeeklyLimitKcal,
    previousKcal * TDEE_RULE.weeklyLimitFraction,
  );
  return previousKcal + Math.max(-limit, Math.min(limit, proposedKcal - previousKcal));
}
