import { describe, expect, it } from 'vitest';
import type { WeighIn } from '@castiron/core/body';
import { weightTrend } from '@castiron/core/body';
import { adaptiveTdee, bmr } from '@castiron/core/nutrition';
import type { IntakeDay } from '@castiron/core/nutrition';
import { addDays, type Day } from '@/lib/dates';
import { computeAdaptiveExpenditure, type AdaptiveExpenditureInput } from './adaptiveExpenditure';

const TODAY = '2026-12-09' as Day;

const PROFILE: AdaptiveExpenditureInput['profile'] = {
  equationSex: 'male',
  birthYearMonth: '1990-01',
  heightCm: 180,
  activityPal: 1.5,
  lifeStage: 'none',
};

function history(days: number, loseKgPerDay = 0.03) {
  const weighIns: WeighIn[] = [];
  const intake: IntakeDay[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = addDays(TODAY, -i);
    weighIns.push({ day, weightKg: 85 - (days - 1 - i) * loseKgPerDay });
    intake.push({ day, energyKcal: 2300, entryCount: 3, complete: true });
  }
  return { weighIns, intake };
}

describe('computeAdaptiveExpenditure', () => {
  it('lists every missing profile field and the missing weight', () => {
    const result = computeAdaptiveExpenditure({
      today: TODAY,
      profile: {
        ...PROFILE,
        equationSex: null,
        heightCm: null,
        activityPal: null,
        birthYearMonth: null,
      },
      weighIns: [],
      intake: [],
    });
    expect(result).toEqual({
      kind: 'needsProfile',
      missing: ['sex', 'birthYearMonth', 'height', 'activity', 'weight'],
    });
  });

  it('declines for someone under 18', () => {
    const result = computeAdaptiveExpenditure({
      today: TODAY,
      profile: { ...PROFILE, birthYearMonth: '2012-01' },
      ...history(40),
    });
    expect(result).toEqual({ kind: 'underAge' });
  });

  it('holds the previous estimate with few weigh-ins and says what is still needed', () => {
    const result = computeAdaptiveExpenditure({
      today: TODAY,
      profile: PROFILE,
      weighIns: [{ day: TODAY, weightKg: 85 }],
      intake: [{ day: TODAY, energyKcal: 2200, entryCount: 2, complete: true }],
      previous: { estimateKcal: 2600, sdKcal: 150, source: 'formula' },
    });
    expect(result.kind).toBe('warmup');
    if (result.kind !== 'warmup') return;
    expect(result.weighInsNeeded).toBeGreaterThan(0);
    expect(result.completeDaysNeeded).toBeGreaterThan(0);
    expect(result.held.estimateKcal).toBe(2600);
  });

  it('agrees with core adaptiveTdee on a full history', () => {
    const { weighIns, intake } = history(60);
    const result = computeAdaptiveExpenditure({ today: TODAY, profile: PROFILE, weighIns, intake });
    const trendKg = weightTrend(weighIns).at(-1)?.trendKg ?? 0;
    const energyProfile = {
      weightKg: trendKg,
      heightCm: 180,
      ageYears: 36,
      equationSex: 'male' as const,
      bodyFatPct: null,
    };
    const base = bmr(energyProfile);
    const core = adaptiveTdee({
      today: TODAY,
      profile: energyProfile,
      trendWeightKg: trendKg,
      bmrKcal: base?.kcal ?? 0,
      pal: 1.5,
      lifeStage: 'none',
      weighIns,
      intake,
      previous: null,
    });
    expect(core).not.toBeNull();
    expect(result.kind).toBe('estimate');
    expect(core?.status).toBe('estimated');
    if (result.kind === 'estimate' && core?.status === 'estimated') {
      expect(result.estimateKcal).toBe(core.estimateKcal);
      expect(result.sdKcal).toBe(core.sdKcal);
      expect(result.confidence).toBe(core.confidence);
    }
  });

  it('ignores a weigh-in after today', () => {
    const { weighIns, intake } = history(30);
    const result = computeAdaptiveExpenditure({
      today: TODAY,
      profile: PROFILE,
      weighIns: [...weighIns, { day: addDays(TODAY, 3), weightKg: 120 }],
      intake,
    });
    const without = computeAdaptiveExpenditure({
      today: TODAY,
      profile: PROFILE,
      weighIns,
      intake,
    });
    expect(result).toEqual(without);
  });
});
