import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDatabase, ensureMeta, getSettings, getTargets, listAll, openDb, put } from '@/db';
import { todayDay } from '@/lib/dates';

const core = vi.hoisted(() => ({ unsafe: false }));

vi.mock('@castiron/core/nutrition', async (importOriginal) => {
  const original = await importOriginal<typeof import('@castiron/core/nutrition')>();
  return {
    ...original,
    decideCheckIn: (...args: Parameters<typeof original.decideCheckIn>) =>
      core.unsafe
        ? { status: 'unsafe' as const, reasons: ['belowMinimum', 'lifeStage'] as const }
        : original.decideCheckIn(...args),
  };
});

const { buildCheckInInput } = await import('./checkInInput');
const { applyTargetsDraft, targetsDraftFrom } = await import('./proposal');
const { saveTargets, UnsafeTargetsError } = await import('./save');

const today = todayDay();

beforeEach(async () => {
  core.unsafe = false;
  await deleteDatabase();
  await openDb();
  await ensureMeta();
  const settings = await getSettings();
  await put('settings', {
    ...settings,
    profile: {
      ...settings.profile,
      equationSex: 'female',
      birthYearMonth: '1990-06',
      heightCm: 165,
      activityPal: 1.55,
    },
  } as never);
  await put('bodyMetrics', {
    id: crypto.randomUUID(),
    kind: 'weight',
    day: today,
    loggedAt: 1,
    measure: { value: 70, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  } as never);
});

afterEach(async () => {
  await deleteDatabase();
});

async function args() {
  const draft = targetsDraftFrom(await getTargets());
  const input = applyTargetsDraft(await buildCheckInInput(today), draft);
  return {
    draft: { ...draft, goal: 'maintain' as const },
    input,
    profile: null,
    weightKg: null,
    today,
  };
}

describe('saveTargets', () => {
  it('writes the targets and one check-in when the core accepts', async () => {
    const result = await saveTargets(await args());
    expect(result.checkInId).not.toBeNull();
    expect(await listAll('checkIns')).toHaveLength(1);
  });

  it('throws UnsafeTargetsError with the reasons, and writes nothing, when the core refuses', async () => {
    const before = await getTargets();
    core.unsafe = true;
    const attempt = saveTargets({
      ...(await args()),
      draft: { ...targetsDraftFrom(before), mode: 'static', goal: 'maintain' },
    });
    await expect(attempt).rejects.toBeInstanceOf(UnsafeTargetsError);
    await expect(attempt).rejects.toMatchObject({ reasons: ['belowMinimum', 'lifeStage'] });
    expect(await listAll('checkIns')).toHaveLength(0);
    expect(await getTargets()).toEqual(before);
  });
});
