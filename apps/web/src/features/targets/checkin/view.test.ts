import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { proposeCheckIn, type CheckInInput, type CheckInProposal } from '@castiron/core/nutrition';
import { deleteDatabase } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { buildCheckInInput } from '../checkInInput';
import { daysNeededLine, coverageLine } from './StateCards';
import { formatRange, lifeStageNotice, plainDay, unsafeLine } from './copy';
import { proposeWithFallback } from './useProposal';
import { freshDatabase, seedCheckIn, seedTargets, seedVector } from './testkit';
import { classify, isWarmUp, warmUpData, type OkProposal, type TdeeValue } from './view';

const today = todayDay();
let base: CheckInInput;

beforeAll(async () => {
  await freshDatabase();
  await seedVector(today);
  await seedTargets({ goal: 'maintain' });
  await seedCheckIn({
    effectiveFrom: addDays(today, -20),
    kind: 'initial',
    energyKcal: 2500,
    tdee: { estimateKcal: 2500, sdKcal: 150, source: 'formula' },
  });
  base = await buildCheckInInput(today);
});
afterAll(async () => {
  await deleteDatabase();
});

function view(
  input: CheckInInput,
  options: { numbersLight?: boolean; tdee?: TdeeValue; fallbackInput?: CheckInInput } = {},
) {
  const { proposal, fallback } = proposeWithFallback(input);
  return {
    proposal,
    view: classify({
      input,
      proposal,
      fallback,
      numbersLight: options.numbersLight ?? false,
      tdee: options.tdee,
    }),
  };
}

/** Only the last nine days of data, so there are 6 weigh-ins and the estimate is not ready. */
function shortHistory(input: CheckInInput): CheckInInput {
  const from = addDays(today, -8);
  return {
    ...input,
    weighIns: input.weighIns.filter((entry) => entry.day >= from),
    intake: input.intake.filter((entry) => entry.day >= from),
  };
}

const adaptivePrevious = { estimateKcal: 2400, sdKcal: 100, source: 'adaptive' as const };
const previousTargets = { energyKcal: 2400, proteinG: 150, carbsG: 270, fatG: 80, fiberG: 34 };

describe('classify', () => {
  it('is ok for the seeded 21-day history', () => {
    const { proposal, view: result } = view(base);
    expect(proposal.status).toBe('ok');
    expect(result.kind).toBe('ok');
  });

  it('is paused with Numbers-light on, whatever the proposal says', () => {
    expect(view(base, { numbersLight: true }).view).toEqual({ kind: 'paused' });
  });

  it('is not adaptive in static, manual and off modes, and for a tracking proposal', () => {
    for (const mode of ['static', 'manual', 'off'] as const) {
      expect(view({ ...base, mode }).view).toEqual({ kind: 'notAdaptive' });
    }
    expect(view({ ...base, goal: 'track' }).view).toEqual({ kind: 'notAdaptive' });
  });

  it('asks for the profile or a weigh-in before anything else', () => {
    expect(view({ ...base, profile: { ...base.profile, heightCm: Number.NaN } }).view.kind).toBe(
      'incompleteProfile',
    );
    expect(view({ ...base, profile: { ...base.profile, ageYears: Number.NaN } }).view.kind).toBe(
      'incompleteProfile',
    );
    expect(view({ ...base, activityPal: Number.NaN }).view.kind).toBe('incompleteProfile');
    expect(view({ ...base, trendWeightKg: Number.NaN }).view.kind).toBe('needsWeight');
  });

  it('is underAge below 18', () => {
    const { proposal, view: result } = view({
      ...base,
      profile: { ...base.profile, ageYears: 16 },
    });
    expect(proposal.status).toBe('adultTargetsOnly');
    expect(result.kind).toBe('underAge');
  });

  it('is lowBmi for a weight-loss goal at BMI 18.5 or below', () => {
    const { proposal, view: result } = view({ ...base, goal: 'lose', trendWeightKg: 50 });
    expect(proposal.status).toBe('lowBmi');
    expect(result.kind).toBe('lowBmi');
  });

  it('is invalid with the generic copy for the other reasons', () => {
    const { proposal, view: result } = view({
      ...base,
      profile: { ...base.profile, heightCm: 0 },
    });
    expect(proposal.status).toBe('invalid');
    expect(result).toEqual({ kind: 'invalid', reason: 'generic' });
    expect(
      classify({
        input: base,
        proposal: { status: 'ackRequired' } as unknown as CheckInProposal,
        fallback: null,
        numbersLight: false,
        tdee: undefined,
      }),
    ).toEqual({ kind: 'invalid', reason: 'generic' });
  });

  it('is a customSplit with the balanced fallback when a real in-bounds split overflows the energy', () => {
    const custom: CheckInInput = {
      ...base,
      macros: { ...base.macros, preset: 'custom', custom: { proteinGPerKg: 4, fatPct: 80 } },
    };
    const { proposal, fallback } = proposeWithFallback(custom);
    expect(proposal).toMatchObject({ status: 'invalid', reason: 'customSplit' });
    expect(fallback?.status).toBe('ok');
    // The fallback is the same check-in with the balanced preset.
    expect(fallback).toEqual(
      proposeCheckIn({ ...custom, macros: { ...custom.macros, preset: 'balanced' } }),
    );
  });

  it('builds no fallback for an invalid proposal that is not a customSplit', () => {
    const { proposal, fallback } = proposeWithFallback({
      ...base,
      profile: { ...base.profile, heightCm: 0 },
    });
    expect(proposal.status).toBe('invalid');
    expect(proposal).not.toMatchObject({ reason: 'customSplit' });
    expect(fallback).toBeNull();
  });

  it('keeps customSplit details and drops a fallback that is not ok', () => {
    const okFallback = proposeCheckIn(base) as OkProposal;
    const split = {
      status: 'invalid',
      reason: 'customSplit',
      energyKcal: 1650,
      minimumKcal: 1800,
    } as unknown as CheckInProposal;
    const args = { input: base, proposal: split, numbersLight: false, tdee: undefined };
    expect(classify({ ...args, fallback: okFallback })).toEqual({
      kind: 'invalid',
      reason: 'customSplit',
      energyKcal: 1650,
      minimumKcal: 1800,
      fallback: okFallback,
    });
    expect(classify({ ...args, fallback: { status: 'hold' } as never })).toMatchObject({
      fallback: null,
    });
    expect(classify({ ...args, fallback: null })).toMatchObject({ fallback: null });
  });

  it('has two life-stage shapes: status lifeStage, and ok with adaptiveSuspended', () => {
    const args = { input: base, fallback: null, numbersLight: false, tdee: undefined };
    expect(
      classify({ ...args, proposal: { status: 'lifeStage' } as unknown as CheckInProposal }),
    ).toEqual({ kind: 'lifeStage', proposal: null });

    const { proposal, view: result } = view({ ...base, lifeStage: 'lactation0to6' });
    expect(proposal.status === 'ok' ? proposal.adaptiveSuspended : null).toBe('lifeStage');
    expect(result.kind).toBe('lifeStage');
    expect(result.kind === 'lifeStage' ? result.proposal?.status : null).toBe('ok');
  });
});

describe('warm-up', () => {
  it('shows status hold from the proposal itself, with its own counts', () => {
    const shortInput = shortHistory({ ...base, previousTdee: adaptivePrevious, previousTargets });
    const { proposal, view: result } = view(shortInput);
    expect(proposal.status).toBe('hold');
    expect(isWarmUp(proposal)).toBe(true);
    expect(result.kind).toBe('warmUp');
    if (proposal.status !== 'hold' || result.kind !== 'warmUp') return;
    expect(result.data).toEqual({
      coverage: proposal.adaptive.coverage,
      daysNeeded: proposal.adaptive.daysNeeded,
      confidence: proposal.adaptive.confidence,
    });
    expect(coverageLine(result.data as never)).toMatch(
      /^Days elapsed: \d+ \/ 14 · Weigh-ins: \d+ \/ 8 · Complete food days: \d+% \(need 70%\)$/,
    );
  });

  it('shows ok with an adaptive hold from the tdee cache, so the counts and days needed come from it', () => {
    const early = shortHistory({ ...base, previousTdee: null, previousTargets });
    const cache = {
      status: 'hold',
      coverage: { days: 9, weighInDays: 6, completeDays: 8 },
      daysNeeded: 5,
      confidence: 'initial',
    } as unknown as TdeeValue;
    const { proposal, view: result } = view(early, { tdee: cache });
    expect(proposal.status).toBe('ok');
    expect(isWarmUp(proposal)).toBe(true);
    expect(result).toEqual({
      kind: 'warmUp',
      data: {
        coverage: { days: 9, weighInDays: 6, completeDays: 8 },
        daysNeeded: 5,
        confidence: 'initial',
      },
    });
    expect(
      coverageLine((result as unknown as { data: Parameters<typeof coverageLine>[0] }).data),
    ).toBe('Days elapsed: 9 / 14 · Weigh-ins: 6 / 8 · Complete food days: 89% (need 70%)');
  });

  it('falls back to the proposal coverage (no days needed) while the cache is computing', () => {
    const early = shortHistory({ ...base, previousTdee: null, previousTargets });
    const { proposal, view: result } = view(early);
    expect(proposal.status).toBe('ok');
    expect(result.kind).toBe('warmUp');
    if (result.kind !== 'warmUp' || proposal.status !== 'ok') return;
    expect(result.data?.daysNeeded).toBeNull();
    expect(result.data?.confidence).toBe('initial');
    expect(warmUpData(proposal, null)?.confidence).toBe('initial');
  });

  it('is not a warm-up for an estimated proposal', () => {
    const { proposal } = view(base);
    expect(isWarmUp(proposal)).toBe(false);
    expect(warmUpData(proposal as OkProposal, undefined)).toBeNull();
  });

  it('formats the days still needed in the singular and the plural', () => {
    expect(daysNeededLine(1)).toBe('Log 1 more day to unlock your calibrated expenditure.');
    expect(daysNeededLine(5)).toBe('Log 5 more days to unlock your calibrated expenditure.');
  });
});

describe('copy helpers', () => {
  it('names a day without the relative prefix', () => {
    expect(plainDay('2026-12-06')).toBe('Sun, Dec 6');
  });

  it('writes the expenditure range in kcal or kJ', () => {
    expect(formatRange(2721, 85, 'kcal')).toBe('2,721 ± 85 kcal');
    expect(formatRange(2000, 100, 'kj')).toMatch(/kJ$/);
  });

  it('adds the stage increment only with numbers and at a stage that has one', () => {
    expect(lifeStageNotice('lactation0to6', 'kcal', true)).toContain('lactation, 0–6 months');
    expect(lifeStageNotice('lactation0to6', 'kcal', false)).not.toMatch(/\d/);
    expect(lifeStageNotice('none', 'kcal', true)).not.toContain('increments');
  });

  it('gives one plain line per unsafe reason, and a generic one for an unknown reason', () => {
    expect(unsafeLine('belowMinimum')).toBe(
      'Your earlier targets are below the minimum Castiron suggests.',
    );
    expect(unsafeLine('somethingNew')).toBe(
      'These targets were not saved because they are not safe.',
    );
  });
});
