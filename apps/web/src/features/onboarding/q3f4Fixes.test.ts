import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase, ensureMeta, getSettings, getTargets, openDb } from '@/db';
import { todayDay } from '@/lib/dates';
import { emptyDraft, type OnboardingDraft } from './draft';
import { finishOnboarding, planOnboarding } from './finish';
import { seedDraft } from './load';

const today = todayDay();
const thisYear = Number(today.slice(0, 4));

function answered(overrides: Partial<OnboardingDraft> = {}): OnboardingDraft {
  const base = emptyDraft('en-US');
  return {
    ...base,
    numbersLight: false,
    goal: 'lose',
    ratePctPerWeek: 0.5,
    profile: {
      ...base.profile,
      equationSex: 'female',
      birthYear: thisYear - 32,
      birthMonth: 1,
      heightCm: 168,
      weightKg: 78,
      activityPal: 1.55,
    },
    ...overrides,
  };
}

beforeEach(async () => {
  window.sessionStorage.clear();
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  window.sessionStorage.clear();
  await deleteDatabase();
});

describe('Q3F-4 fix round onboarding guards (m3 / Nit 9)', () => {
  it('(m3) nulls a hidden goalWeightKg (even low-BMI) under life-stage restriction and track goal', async () => {
    const base = answered({ goal: 'lose', goalWeightKg: 40 });
    const pregnantLowGoal: OnboardingDraft = {
      ...base,
      profile: { ...base.profile, lifeStage: 'pregnancyT2' },
    };

    const plan = await planOnboarding(pregnantLowGoal, today);
    expect(plan.proposal?.status).toBe('ok');
    await finishOnboarding(pregnantLowGoal);
    expect((await getTargets()).goalWeight).toBeNull();

    // Switching to "Just track" also hides and clears any stored goal weight.
    await finishOnboarding(answered({ goal: 'lose', goalWeightKg: 65 }));
    expect((await getTargets()).goalWeight).toEqual({ value: 65, unit: 'kg' });
    await finishOnboarding(answered({ goal: 'track', goalWeightKg: 65 }));
    expect((await getTargets()).goalWeight).toBeNull();
  });

  it('(Nit 9) does not apply a seeded macro preset when under 18', async () => {
    const base = answered();
    const teenDraft: OnboardingDraft = {
      ...base,
      macroPreset: 'keto',
      profile: { ...base.profile, birthYear: thisYear - 16 },
    };
    const plan = await planOnboarding(teenDraft, today);
    expect(plan.proposal?.status).toBe('adultTargetsOnly');
    await finishOnboarding(teenDraft);
    expect((await getTargets()).mode).toBe('off');
    expect((await getTargets()).macros.preset).toBe('balanced');
  });

  it('(Nit 9) resets macroPreset to balanced when seeding an under-18 profile', async () => {
    const settings = await getSettings();
    const targets = await getTargets();
    const draft = seedDraft(
      {
        ...settings,
        onboardingCompletedAt: 1_700_000_000_000,
        profile: { ...settings.profile, birthYearMonth: '2012-06' },
      },
      {
        ...targets,
        macros: { preset: 'keto', custom: null, leanMassMode: false },
      },
      null,
      '2026-12-09',
    );
    expect(draft.macroPreset).toBe('balanced');
  });
});
