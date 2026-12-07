import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adaptiveTdee, bmr, exerciseBudget } from '@castiron/core/nutrition';
import { deleteDatabase } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { buildCheckInInput } from '../checkInInput';
import { computeTdee, getTdee, TDEE_CALC_VERSION, tdeeKey, useTdee } from './tdee-cache';
import {
  freshDatabase,
  seedDayStatus,
  seedIntake,
  seedProfile,
  seedVector,
  seedWeight,
  VECTOR_INCOMPLETE_INDEX,
} from './testkit';

const today = todayDay();

beforeEach(freshDatabase);
afterEach(async () => {
  await deleteDatabase();
});

describe('the tdee cache', () => {
  it('has a key per day and a calcVersion that combines the nutrition and body math', () => {
    expect(tdeeKey('2026-12-06')).toBe('tdee:2026-12-06');
    expect(TDEE_CALC_VERSION).toBeGreaterThan(1000);
  });

  it('is null while the profile is incomplete', async () => {
    expect(await getTdee(today)).toBeNull();
  });

  it('is null with a profile but no weigh-in', async () => {
    await seedProfile();
    expect(await computeTdee(today)).toBeNull();
  });

  it('matches adaptiveTdee over the live EWMA trend weight (about 2,721, not 2,725 at a fixed 90 kg)', async () => {
    await seedVector(today);
    const cached = await getTdee(today);
    expect(cached?.status).toBe('estimated');
    if (cached?.status !== 'estimated') return;

    const input = await buildCheckInInput(today);
    const basal = bmr(input.profile);
    const budget = exerciseBudget(
      input.mode,
      input.staticExercise,
      input.activityPal,
      input.netExerciseKcal ?? 0,
    );
    expect(basal).not.toBeNull();
    expect(budget).not.toBeNull();
    const direct = adaptiveTdee({
      today,
      profile: input.profile,
      trendWeightKg: input.trendWeightKg,
      bmrKcal: basal?.kcal ?? Number.NaN,
      pal: budget?.pal ?? Number.NaN,
      lifeStage: input.lifeStage,
      weighIns: input.weighIns,
      intake: input.intake,
      previous: input.previousTdee ?? null,
    });
    expect(direct?.status).toBe('estimated');
    if (direct?.status !== 'estimated') return;
    expect(cached.estimateKcal).toBe(direct.estimateKcal);
    expect(cached.sdKcal).toBe(direct.sdKcal);
    // The trend weight is the EWMA of the weigh-ins, not the first one (90 kg gives 2,725).
    expect(input.trendWeightKg).not.toBe(90);
    expect(cached.estimateKcal).toBeGreaterThan(2715);
    expect(cached.estimateKcal).toBeLessThan(2727);
    expect(Math.abs(cached.estimateKcal - 2725)).toBeGreaterThan(0.5);
  });

  it('is recomputed after a changed weigh-in or diary entry', async () => {
    await seedVector(today);
    const before = await getTdee(today);
    expect(await getTdee(today)).toEqual(before);

    await seedWeight(addDays(today, -14), 91.5);
    const afterWeight = await getTdee(today);
    expect(afterWeight).not.toEqual(before);

    await seedIntake(addDays(today, -3), 1500);
    const afterDiary = await getTdee(today);
    expect(afterDiary).not.toEqual(afterWeight);
  });

  it('leaves a manually incomplete day out of the average', async () => {
    await seedVector(today);
    const before = await getTdee(today);
    // The 950 kcal day was marked incomplete: counting it would pull the intake down.
    await seedDayStatus(addDays(today, VECTOR_INCOMPLETE_INDEX - 20), true);
    const counted = await getTdee(today);
    expect(before?.status).toBe('estimated');
    expect(counted?.status).toBe('estimated');
    if (before?.status !== 'estimated' || counted?.status !== 'estimated') return;
    expect(counted.estimateKcal).toBeLessThan(before.estimateKcal);
  });

  it('serves the hook, live, from the same cache', async () => {
    await seedVector(today);
    const { result } = renderHook(() => useTdee(today));
    await waitFor(() => {
      expect(result.current.value).toBeDefined();
    });
    expect(result.current.value).toEqual(await getTdee(today));
  });
});
