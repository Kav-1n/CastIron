import { describe, expect, it } from 'vitest';
import type { WeighIn } from '@castiron/core/body';
import {
  adaptiveTdee,
  bmr,
  type IntakeDay,
  type LifeStage,
  type TdeePoint,
} from '@castiron/core/nutrition';
import { addDays, type Day } from '@/lib/dates';
import { COPY } from '../copy';
import { describeExpenditure, type TdeeResult } from './expenditureView';

const TODAY = '2026-12-09' as Day;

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

/** What B7c's `useTdee` would store: core `adaptiveTdee` over a male 36-year-old, 180 cm, PAL 1.5. */
function tdee(
  days: number,
  options: { lifeStage?: LifeStage; previous?: TdeePoint | null } = {},
): TdeeResult {
  const { weighIns, intake } = history(days);
  const weightKg = weighIns.at(-1)?.weightKg ?? 85;
  const profile = {
    weightKg,
    heightCm: 180,
    ageYears: 36,
    equationSex: 'male' as const,
    bodyFatPct: null,
  };
  const result = adaptiveTdee({
    today: TODAY,
    profile,
    trendWeightKg: weightKg,
    bmrKcal: bmr(profile)?.kcal ?? 0,
    pal: 1.5,
    lifeStage: options.lifeStage ?? 'none',
    weighIns,
    intake,
    previous: options.previous ?? null,
  });
  if (result === null) throw new Error('fixture: adaptiveTdee returned null');
  return result;
}

describe('describeExpenditure', () => {
  it('asks for the profile when the cache has none (useTdee is null)', () => {
    expect(describeExpenditure(null, 36)).toEqual({ kind: 'incompleteProfile' });
    expect(describeExpenditure(null, null)).toEqual({ kind: 'incompleteProfile' });
  });

  it('declines for someone under 18 (useTdee is null there: core bmr needs an adult)', () => {
    expect(describeExpenditure(null, 17)).toEqual({ kind: 'underAge' });
    expect(describeExpenditure(tdee(40), 17)).toEqual({ kind: 'underAge' });
    expect(describeExpenditure(tdee(40), 18).kind).toBe('estimate');
  });

  it('shows the estimate and its sd, as core computed them', () => {
    const core = tdee(60);
    expect(core.status).toBe('estimated');
    const view = describeExpenditure(core, 36);
    expect(view.kind).toBe('estimate');
    if (view.kind !== 'estimate') return;
    expect(view.estimateKcal).toBe(core.estimateKcal);
    expect(view.sdKcal).toBe(core.sdKcal);
    expect(['adaptive', 'bounded']).toContain(view.confidence);
  });

  it('shows warm-up progress and the held estimate while the data is thin', () => {
    const previous: TdeePoint = { estimateKcal: 2600, sdKcal: 150, source: 'formula' };
    const view = describeExpenditure(tdee(2, { previous }), 36);
    expect(view.kind).toBe('warmup');
    if (view.kind !== 'warmup') return;
    expect(view.weighInsNeeded).toBeGreaterThan(0);
    expect(view.completeDaysNeeded).toBeGreaterThan(0);
    expect(view.daysNeeded).toBeGreaterThan(0);
    expect(view.held).toEqual({ estimateKcal: 2600, sdKcal: 150 });
  });

  it('reports the published-formula value during pregnancy and lactation', () => {
    for (const lifeStage of ['pregnancyT2', 'lactation0to6'] as const) {
      const core = tdee(60, { lifeStage });
      const view = describeExpenditure(core, 36);
      expect(view.kind).toBe('suspended');
      if (view.kind !== 'suspended') return;
      expect(view.estimateKcal).toBe(core.estimateKcal);
      expect(view.sdKcal).toBe(core.sdKcal);
    }
  });

  it('on days 10 to 13 of daily logging only days remain (no complete days or weigh-ins), never an empty list', () => {
    for (const days of [10, 11, 12, 13]) {
      const view = describeExpenditure(tdee(days), 36);
      expect(view.kind).toBe('warmup');
      if (view.kind !== 'warmup') return;
      expect(view.completeDaysNeeded).toBe(0);
      expect(view.weighInsNeeded).toBe(0);
      expect(view.daysNeeded).toBe(14 - days);
    }
  });
});

describe('expenditureWarmup copy', () => {
  const line = COPY.nutrition.expenditureWarmup;

  it('says how many more days of logging when only days remain, singular and plural', () => {
    expect(line(0, 0, 4)).toBe('Keep logging for 4 more days to unlock adaptive expenditure');
    expect(line(0, 0, 1)).toBe('Keep logging for 1 more day to unlock adaptive expenditure');
  });

  it('lists complete days only, singular and plural', () => {
    expect(line(3, 0, 3)).toBe('Log 3 more complete days to unlock adaptive expenditure');
    expect(line(1, 0, 1)).toBe('Log 1 more complete day to unlock adaptive expenditure');
  });

  it('lists weigh-ins only, singular and plural', () => {
    expect(line(0, 2, 2)).toBe('Log 2 more weigh-ins to unlock adaptive expenditure');
    expect(line(0, 1, 1)).toBe('Log 1 more weigh-in to unlock adaptive expenditure');
  });

  it('lists both when they are the longest wait', () => {
    expect(line(3, 2, 3)).toBe(
      'Log 3 more complete days and 2 more weigh-ins to unlock adaptive expenditure',
    );
  });

  it('lets the days count win when it is the longer wait (never promises the estimate sooner than core)', () => {
    expect(line(7, 5, 11)).toBe('Keep logging for 11 more days to unlock adaptive expenditure');
  });

  it('is never empty or a sentence with a blank list, whatever the numbers', () => {
    for (const a of [0, 1, 4])
      for (const b of [0, 1, 4])
        for (const c of [0, 1, 4]) expect(line(a, b, c)).toMatch(/^(Log|Keep logging for) \d/);
  });
});
