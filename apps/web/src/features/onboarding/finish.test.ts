import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SINGLETON_IDS } from '@castiron/core/schema';
import {
  deleteDatabase,
  ensureMeta,
  getRecord,
  getSettings,
  getTargets,
  listAll,
  openDb,
  put,
  type WriteOp,
} from '@/db';
import { todayDay, weekdayOf } from '@/lib/dates';
import { emptyDraft, type OnboardingDraft } from './draft';
import { finishOnboarding, planOnboarding, settingsWithSlotPatches, skipSetup } from './finish';
import type { OnboardingStepSlot } from './slots';

beforeEach(async () => {
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  await deleteDatabase();
});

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

const NO_COMPONENT = () => null;

function slot(partial: Partial<OnboardingStepSlot>): OnboardingStepSlot {
  return {
    id: 'program',
    position: 'afterGoal',
    title: 'Starter program',
    Component: NO_COMPONENT,
    ...partial,
  };
}

describe('finishOnboarding', () => {
  it('writes settings, targets, one weight and one initial check-in', async () => {
    const plan = await finishOnboarding(answered(), { now: () => 1_700_000_000_000 });
    expect(plan.proposal?.status).toBe('ok');

    const settings = await getSettings();
    expect(settings.onboardingCompletedAt).toBe(1_700_000_000_000);
    expect(settings.profile.equationSex).toBe('female');
    expect(settings.profile.heightCm).toBe(168);
    expect(settings.profile.birthYearMonth).toBe(`${String(thisYear - 32)}-01`);

    const targets = await getTargets();
    expect(targets.mode).toBe('adaptive');
    expect(targets.goal).toBe('lose');
    expect(targets.checkInWeekday).toBe(weekdayOf(today));
    expect(targets.macros).toMatchObject({ preset: 'balanced', custom: null, leanMassMode: false });
    expect(targets.belowFloorAck).toBe(false);
    expect(targets.waterMl).toBeGreaterThan(0);

    const weights = await listAll('bodyMetrics');
    expect(weights).toHaveLength(1);
    expect(weights[0]).toMatchObject({ kind: 'weight', day: today, excludeFromTrend: false });

    const checkIns = await listAll('checkIns');
    expect(checkIns).toHaveLength(1);
    expect(checkIns[0]?.kind).toBe('initial');
    expect(checkIns[0]?.targets.energyKcal).toBeGreaterThan(0);
  });

  it('turns targets off and tracks for "Just track"', async () => {
    const plan = await finishOnboarding(answered({ goal: 'track' }));
    expect(plan.proposal).toBeNull();
    const targets = await getTargets();
    expect(targets.mode).toBe('off');
    expect(targets.goal).toBe('track');
    expect(await listAll('checkIns')).toHaveLength(0);
    expect(await listAll('bodyMetrics')).toHaveLength(1);
  });

  it('writes the profile-skipped draft without a weight or check-in', async () => {
    await finishOnboarding(answered({ skippedProfile: true, skippedGoal: true }));
    const settings = await getSettings();
    expect(settings.onboardingCompletedAt).not.toBeNull();
    expect(settings.profile.equationSex).toBeNull();
    expect(await listAll('bodyMetrics')).toHaveLength(0);
    expect((await getTargets()).mode).toBe('off');
  });

  it('keeps Numbers-light and the life stage on the settings record', async () => {
    await finishOnboarding(
      answered({
        numbersLight: true,
        profile: { ...answered().profile, lifeStage: 'lactation0to6' },
      }),
    );
    const settings = await getSettings();
    expect(settings.wellbeing.numbersLight).toBe(true);
    expect(settings.profile.lifeStage).toBe('lactation0to6');
    expect((await getTargets()).mode).toBe('off');
  });

  it('writes no check-in for an under-18 profile and keeps targets off', async () => {
    const base = answered();
    const plan = await finishOnboarding(
      answered({ profile: { ...base.profile, birthYear: thisYear - 16 } }),
    );
    expect(plan.proposal?.status).toBe('adultTargetsOnly');
    expect((await getTargets()).mode).toBe('off');
    expect(await listAll('checkIns')).toHaveLength(0);
  });

  it('is atomic: a failing slot op writes nothing', async () => {
    const failing = slot({
      commit: () =>
        [
          { op: 'put', table: 'programs', record: { id: 'not-a-uuid' } },
        ] as unknown as readonly WriteOp[],
    });
    await expect(finishOnboarding(answered(), { slots: [failing] })).rejects.toBeDefined();
    expect((await getSettings()).onboardingCompletedAt).toBeNull();
    expect(await listAll('bodyMetrics')).toHaveLength(0);
    expect(await listAll('checkIns')).toHaveLength(0);
    expect(await getRecord('targets', SINGLETON_IDS.targets)).toBeUndefined();
  });

  it('writes nothing when a slot commit throws', async () => {
    const throwing = slot({
      commit: () => {
        throw new Error('boom');
      },
    });
    await expect(finishOnboarding(answered(), { slots: [throwing] })).rejects.toThrow('boom');
    expect((await getSettings()).onboardingCompletedAt).toBeNull();
    expect(await listAll('bodyMetrics')).toHaveLength(0);
  });

  it('writes nothing when a slot settingsPatch throws', async () => {
    const throwing = slot({
      settingsPatch: () => {
        throw new Error('patch');
      },
    });
    await expect(finishOnboarding(answered(), { slots: [throwing] })).rejects.toThrow('patch');
    expect((await getSettings()).onboardingCompletedAt).toBeNull();
  });

  it('lands a slot settingsPatch in the one settings put beside the profile fields', async () => {
    const patching = slot({
      settingsPatch: (value, current) => ({
        restDefaults: { ...current.restDefaults, compoundSec: value === 'x' ? 111 : 222 },
      }),
    });
    const draft = answered({ slots: { program: 'x' } });
    await finishOnboarding(draft, { slots: [patching] });
    const settings = await getSettings();
    expect(settings.restDefaults).toMatchObject({ compoundSec: 111 });
    expect(settings.profile.equationSex).toBe('female');
    expect(settings.onboardingCompletedAt).not.toBeNull();
  });

  it('adds a slot commit to the same write', async () => {
    const id = crypto.randomUUID();
    const committing = slot({
      commit: () => [
        {
          op: 'put',
          table: 'bodyMetrics',
          record: {
            id,
            kind: 'waist',
            day: today,
            loggedAt: 1,
            measure: { value: 80, unit: 'cm' },
            note: '',
            excludeFromTrend: false,
          },
        },
      ],
    });
    await finishOnboarding(answered(), { slots: [committing] });
    expect(await getRecord('bodyMetrics', id)).toBeDefined();
  });

  it('aborts when a slot returns a settings or targets op', async () => {
    for (const table of ['settings', 'targets'] as const) {
      const bad = slot({
        commit: () =>
          [
            { op: 'put', table, record: { id: SINGLETON_IDS[table] } },
          ] as unknown as readonly WriteOp[],
      });
      await expect(finishOnboarding(answered(), { slots: [bad] })).rejects.toThrow(/settingsPatch/);
    }
    expect((await getSettings()).onboardingCompletedAt).toBeNull();
  });

  it('passes goalChange and the previous values on a re-run', async () => {
    await finishOnboarding(answered());
    const first = (await listAll('checkIns'))[0];
    expect(first).toBeDefined();
    const plan = await planOnboarding(answered({ goal: 'gain', ratePctPerWeek: 0.25 }), today);
    expect(plan.rerun).toBe(true);
    expect(plan.proposal?.status).toBe('ok');
  });
});

describe('settingsWithSlotPatches', () => {
  it('applies patches in array order', () => {
    const current = { restDefaults: { compoundSec: 1 } } as never;
    const patched = settingsWithSlotPatches(current, answered(), [
      slot({ settingsPatch: () => ({ restDefaults: { compoundSec: 2 } }) as never }),
      slot({
        settingsPatch: (_value, merged) =>
          ({
            restDefaults: {
              compoundSec:
                (merged.restDefaults as unknown as { compoundSec: number }).compoundSec + 1,
            },
          }) as never,
      }),
    ]);
    expect((patched.restDefaults as unknown as { compoundSec: number }).compoundSec).toBe(3);
  });

  it('leaves settings alone for slots without a patch', () => {
    const current = { restDefaults: { compoundSec: 1 } } as never;
    expect(settingsWithSlotPatches(current, answered(), [slot({})])).toBe(current);
  });
});

describe('skipSetup', () => {
  it('completes setup with targets off and tracking', async () => {
    await skipSetup(() => 42);
    const settings = await getSettings();
    expect(settings.onboardingCompletedAt).toBe(42);
    const targets = await getTargets();
    expect(targets.mode).toBe('off');
    expect(targets.goal).toBe('track');
  });

  it('keeps what the settings already hold', async () => {
    await put('settings', {
      id: SINGLETON_IDS.settings,
      wellbeing: { numbersLight: true },
    } as never);
    await skipSetup(() => 7);
    expect((await getSettings()).wellbeing.numbersLight).toBe(true);
  });
});
