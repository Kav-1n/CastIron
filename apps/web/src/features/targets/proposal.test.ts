import { describe, expect, it } from 'vitest';
import { proposeCheckIn, type CheckInInput } from '@castiron/core/nutrition';
import {
  applyProfileDraft,
  applyTargetsDraft,
  customSplitWarningKcal,
  mergeDraftIntoTargets,
  proposeForSave,
  splitDoesNotFit,
  targetGuards,
  targetsDraftFrom,
} from './proposal';
import { emptyProfileDraft } from './fields/profile';
import { TARGETS_DEFAULTS } from '@castiron/core/schema';

const TODAY = '2026-12-06';

function input(overrides: Partial<CheckInInput> = {}): CheckInInput {
  return {
    today: TODAY,
    mode: 'adaptive',
    profile: { weightKg: 100, heightCm: 180, ageYears: 35, equationSex: 'male', bodyFatPct: null },
    trendWeightKg: 100,
    lifeStage: 'none',
    activityPal: 1.55,
    staticExercise: 'palIncludesExercise',
    netExerciseKcal: 0,
    weighIns: [],
    intake: [],
    goal: 'maintain',
    goalWeightKg: null,
    ratePctPerWeek: 0.5,
    macros: { preset: 'balanced', custom: null, leanMassMode: false },
    manual: null,
    belowFloorAck: false,
    goalChange: true,
    previousTdee: null,
    previousTargets: null,
    previousTrendWeightKg: null,
    ...overrides,
  };
}

const HUGE_SPLIT = { proteinGPerKg: 4, fatPct: 80 };

describe('splitDoesNotFit', () => {
  it('is false at the minimum and true below it', () => {
    expect(splitDoesNotFit(2000, 2000)).toBe(false);
    expect(splitDoesNotFit(1999, 2000)).toBe(true);
    expect(splitDoesNotFit(2500, 2000)).toBe(false);
  });

  it('shows nothing when there is no minimum or the energy is not a number', () => {
    expect(splitDoesNotFit(1000, null)).toBe(false);
    expect(splitDoesNotFit(Number.NaN, 2000)).toBe(false);
  });
});

describe('K22 and the fit warning', () => {
  const custom = input({ macros: { preset: 'custom', custom: HUGE_SPLIT, leanMassMode: false } });

  it('proposeCheckIn reports a custom split that does not fit', () => {
    const proposal = proposeCheckIn(custom);
    expect(proposal.status).toBe('invalid');
    if (proposal.status === 'invalid') expect(proposal.reason).toBe('customSplit');
  });

  it('Save falls back to Balanced and says so', () => {
    const saved = proposeForSave(custom);
    expect(saved.fellBackToBalanced).toBe(true);
    expect(saved.proposal.status).toBe('ok');
  });

  it('leaves a fitting input alone', () => {
    const saved = proposeForSave(input());
    expect(saved.fellBackToBalanced).toBe(false);
    expect(saved.proposal.status).toBe('ok');
  });

  it('warns with the minimum while the split does not fit', () => {
    const proposal = proposeCheckIn(custom);
    const warning = customSplitWarningKcal(custom, proposal);
    expect(warning).not.toBeNull();
    if (proposal.status === 'invalid' && proposal.reason === 'customSplit') {
      expect(warning).toBe(proposal.minimumKcal);
      expect(proposal.energyKcal).toBeLessThan(proposal.minimumKcal);
    }
  });

  it('shows no warning for presets or a fitting custom split', () => {
    expect(customSplitWarningKcal(input(), proposeCheckIn(input()))).toBeNull();
    const fitting = input({
      macros: { preset: 'custom', custom: { proteinGPerKg: 1.6, fatPct: 30 }, leanMassMode: false },
    });
    expect(customSplitWarningKcal(fitting, proposeCheckIn(fitting))).toBeNull();
  });
});

describe('guards', () => {
  it('under 18: adultTargetsOnly', () => {
    const young = input({ profile: { ...input().profile, ageYears: 16 } });
    expect(targetGuards(young)).toEqual({ under18: true, lifeStage: false });
  });

  it('pregnancy or lactation', () => {
    expect(targetGuards(input({ lifeStage: 'pregnancyT2' })).lifeStage).toBe(true);
    expect(targetGuards(input({ lifeStage: 'lactation0to6' })).lifeStage).toBe(true);
  });

  it('adults with no life stage have no guard', () => {
    expect(targetGuards(input())).toEqual({ under18: false, lifeStage: false });
  });

  it('a half-filled profile still gets the right guard', () => {
    const half = input({
      profile: { ...input().profile, ageYears: 15, weightKg: Number.NaN, heightCm: Number.NaN },
      trendWeightKg: Number.NaN,
    });
    expect(targetGuards(half).under18).toBe(true);
  });
});

describe('draft helpers', () => {
  it('round-trips the targets record and keeps unknown fields', () => {
    const stored = { ...TARGETS_DEFAULTS, extraFromNewerClient: 1 } as typeof TARGETS_DEFAULTS;
    const draft = targetsDraftFrom(stored);
    const merged = mergeDraftIntoTargets(stored, { ...draft, mode: 'off', goal: 'lose' });
    expect(merged.mode).toBe('off');
    expect(merged.goal).toBe('track');
    expect((merged as unknown as Record<string, unknown>).extraFromNewerClient).toBe(1);
  });

  it('applies the targets draft with goalChange', () => {
    const draft = {
      ...targetsDraftFrom(TARGETS_DEFAULTS),
      mode: 'static' as const,
      goal: 'gain' as const,
    };
    const applied = applyTargetsDraft(input({ goalChange: false }), draft);
    expect(applied.goalChange).toBe(true);
    expect(applied.mode).toBe('static');
    expect(applied.goal).toBe('gain');
  });

  it('uses the draft weight only when there is no trend, unless asked', () => {
    const profile = {
      ...emptyProfileDraft(),
      equationSex: 'female' as const,
      birthYear: 1990,
      birthMonth: 6,
      heightCm: 165,
      weightKg: 62,
    };
    const noTrend = applyProfileDraft(input({ trendWeightKg: Number.NaN }), profile, TODAY);
    expect(noTrend.profile.weightKg).toBe(62);
    const trend = applyProfileDraft(input({ trendWeightKg: 80 }), profile, TODAY);
    expect(trend.trendWeightKg).toBe(80);
    const forced = applyProfileDraft(input({ trendWeightKg: 80 }), profile, TODAY, {
      useDraftWeight: true,
    });
    expect(forced.trendWeightKg).toBe(62);
    expect(forced.profile.ageYears).toBe(36);
    expect(forced.profile.equationSex).toBe('female');
  });

  it('turns missing answers into NaN so the proposal says "inputs"', () => {
    const applied = applyProfileDraft(input(), emptyProfileDraft(), TODAY);
    expect(Number.isNaN(applied.profile.ageYears)).toBe(true);
    expect(Number.isNaN(applied.profile.heightCm)).toBe(true);
    const proposal = proposeCheckIn({ ...applied, goal: 'lose' });
    expect(proposal.status).toBe('invalid');
  });
});
