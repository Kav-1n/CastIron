import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proposeCheckIn, type CheckInProposal } from '@castiron/core/nutrition';
import { deleteDatabase, getDayTargets, getDb, getTargets, listAll } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { latestAdaptive, sortedLive } from './schedule';
import { freshDatabase, seedCheckIn, seedTargets, seedVector, seedWeight } from './testkit';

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

const { buildCheckInInput } = await import('../checkInInput');
const { commitDecision, commitSwitchToMaintain, undoLastCheckIn } = await import('./decide');

const today = todayDay();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

beforeEach(async () => {
  core.unsafe = false;
  await freshDatabase();
});
afterEach(async () => {
  await deleteDatabase();
});

async function proposal(): Promise<CheckInProposal> {
  return proposeCheckIn(await buildCheckInInput(today));
}

/** The vector plus an `initial` check-in 20 days back, so there are earlier targets to keep. */
async function seedWithInitial(): Promise<string> {
  await seedVector(today);
  return seedCheckIn({
    effectiveFrom: addDays(today, -20),
    kind: 'initial',
    energyKcal: 2500,
    tdee: { estimateKcal: 2500, sdKcal: 150, source: 'formula' },
  });
}

describe('commitDecision', () => {
  it('Accept writes exactly one record: a UUID id, an empty note and no status key', async () => {
    await seedWithInitial();
    const before = (await listAll('checkIns')).length;
    const outcome = await commitDecision(await proposal(), 'accept', '');
    expect(outcome.status).toBe('saved');
    const rows = await listAll('checkIns');
    expect(rows).toHaveLength(before + 1);
    const written = rows.find((row) => outcome.status === 'saved' && row.id === outcome.id);
    expect(written).toBeDefined();
    expect(written?.id).toMatch(UUID);
    expect(written?.note).toBe('');
    expect(written?.kind).toBe('adaptive');
    expect(written?.effectiveFrom).toBe(today);
    expect('status' in (written ?? {})).toBe(false);
  });

  it('stores the note the user typed', async () => {
    await seedWithInitial();
    const outcome = await commitDecision(await proposal(), 'accept', 'Felt hungry this week');
    const rows = await listAll('checkIns');
    expect(rows.find((row) => outcome.status === 'saved' && row.id === outcome.id)?.note).toBe(
      'Felt hungry this week',
    );
  });

  it('Undo removes the record and the previous targets apply again', async () => {
    await seedWithInitial();
    const before = await getDayTargets(today);
    expect(before?.base.energyKcal).toBe(2500);
    const outcome = await commitDecision(await proposal(), 'accept', '');
    if (outcome.status !== 'saved') throw new Error('expected a saved outcome');
    const accepted = await getDayTargets(today);
    expect(accepted?.checkIn.id).toBe(outcome.id);
    expect(accepted?.base.energyKcal).not.toBe(2500);

    await outcome.undo();
    const after = await getDayTargets(today);
    expect(after?.checkIn.id).toBe(before?.checkIn.id);
    expect(after?.targets).toEqual(before?.targets);
  });

  it('Keep current writes a record that keeps the targets and moves the last decision day', async () => {
    const initialId = await seedWithInitial();
    const before = await getDayTargets(today);
    const outcome = await commitDecision(await proposal(), 'keepCurrent', '');
    expect(outcome.status).toBe('saved');
    const rows = await listAll('checkIns');
    const last = latestAdaptive(sortedLive(rows));
    expect(last?.effectiveFrom).toBe(today);
    expect(last?.id).not.toBe(initialId);
    expect(last?.targets).toEqual(before?.base);
    expect((await getDayTargets(today))?.base).toEqual(before?.base);
  });

  it('Keep current has nothing to keep without earlier targets', async () => {
    await seedVector(today);
    expect(await commitDecision(await proposal(), 'keepCurrent', '')).toEqual({
      status: 'unavailable',
    });
    expect(await listAll('checkIns')).toHaveLength(0);
  });

  it('writes nothing for a proposal that is not ok', async () => {
    const outcome = await commitDecision({ status: 'hold' } as CheckInProposal, 'accept', '');
    expect(outcome.status).toBe('unavailable');
    expect(await listAll('checkIns')).toHaveLength(0);
  });

  it('reports the reasons of an unsafe decision and writes nothing', async () => {
    await seedWithInitial();
    const before = (await listAll('checkIns')).length;
    core.unsafe = true;
    const outcome = await commitDecision(await proposal(), 'keepCurrent', '');
    expect(outcome).toEqual({ status: 'unsafe', reasons: ['belowMinimum', 'lifeStage'] });
    expect(await listAll('checkIns')).toHaveLength(before);
  });
});

describe('undoLastCheckIn', () => {
  it('has nothing to undo with no check-in or with only the initial one', async () => {
    expect(await undoLastCheckIn()).toBe('none');
    await seedCheckIn({ effectiveFrom: addDays(today, -10), kind: 'initial' });
    expect(await undoLastCheckIn()).toBe('none');
    expect(await listAll('checkIns')).toHaveLength(1);
  });

  it('removes the latest adaptive check-in and never the initial record or a goal change', async () => {
    const initial = await seedCheckIn({ effectiveFrom: addDays(today, -20), kind: 'initial' });
    const first = await seedCheckIn({ effectiveFrom: addDays(today, -13), kind: 'adaptive' });
    const second = await seedCheckIn({ effectiveFrom: addDays(today, -6), kind: 'adaptive' });
    const goal = await seedCheckIn({ effectiveFrom: addDays(today, -3), kind: 'goalChange' });
    expect(await undoLastCheckIn()).toBe('removed');
    expect((await listAll('checkIns')).map((row) => row.id).sort()).toEqual(
      [initial, first, goal].sort(),
    );
    expect(await undoLastCheckIn()).toBe('removed');
    expect(await undoLastCheckIn()).toBe('none');
    expect((await listAll('checkIns')).map((row) => row.id).sort()).toEqual([initial, goal].sort());
    expect(second).toBeTruthy();
  });

  it('leaves a record written by a newer app version (v: 2) alone', async () => {
    const id = await seedCheckIn({ effectiveFrom: addDays(today, -6), kind: 'adaptive' });
    await getDb().table('checkIns').update(id, { v: 2 });
    expect(await undoLastCheckIn()).toBe('readOnly');
    expect(await listAll('checkIns')).toHaveLength(1);
  });
});

describe('commitSwitchToMaintain', () => {
  it('writes the goal change and the new goal together, and Undo restores both', async () => {
    await seedWithInitial();
    await seedTargets({ goal: 'lose' });
    const input = await buildCheckInInput(today);
    const before = (await listAll('checkIns')).length;
    const outcome = await commitSwitchToMaintain(input, '');
    if (outcome.status !== 'saved') throw new Error('expected a saved outcome');
    expect((await getTargets()).goal).toBe('maintain');
    const rows = await listAll('checkIns');
    expect(rows).toHaveLength(before + 1);
    expect(rows.find((row) => row.id === outcome.id)?.kind).toBe('goalChange');

    await outcome.undo();
    expect((await getTargets()).goal).toBe('lose');
    expect(await listAll('checkIns')).toHaveLength(before);
  });

  it('writes nothing when the core refuses', async () => {
    await seedWithInitial();
    await seedTargets({ goal: 'lose' });
    core.unsafe = true;
    const outcome = await commitSwitchToMaintain(await buildCheckInInput(today), '');
    expect(outcome.status).toBe('unsafe');
    expect((await getTargets()).goal).toBe('lose');
  });

  it('is unavailable with no weight to build targets from', async () => {
    await seedWeight(addDays(today, -1), 80);
    const outcome = await commitSwitchToMaintain(await buildCheckInInput(today), '');
    expect(outcome.status).not.toBe('saved');
  });
});
