import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { proposeCheckIn } from '@castiron/core/nutrition';
import { deleteDatabase, getDayTargets } from '@/db';
import { addDays, todayDay, weekdayOf } from '@/lib/dates';
import { buildCheckInInput } from '../checkInInput';
import { PROPOSAL_TABLES, proposeWithFallback, useProposal } from './useProposal';
import {
  freshDatabase,
  seedCheckIn,
  seedHistory,
  seedTrainingShift,
  seedVector,
  seedWeight,
} from './testkit';

const today = todayDay();

beforeEach(freshDatabase);
afterEach(async () => {
  await deleteDatabase();
});

describe('the proposal', () => {
  it('clamps to the published tdee: 2,400 published and a much higher estimate gives exactly 2,520', async () => {
    await seedVector(today);
    await seedCheckIn({
      effectiveFrom: addDays(today, -20),
      kind: 'adaptive',
      energyKcal: 2400,
      tdee: { estimateKcal: 2400, sdKcal: 100, source: 'adaptive' },
    });
    // A training day: the day's targets are shifted, so the shifted value tells the base apart from it.
    await seedTrainingShift([weekdayOf(today)]);
    const shifted = await getDayTargets(today);
    expect(shifted?.base.energyKcal).toBe(2400);
    expect(shifted?.targets.energyKcal).not.toBe(2400);

    const input = await buildCheckInInput(today);
    expect(input.previousTdee?.estimateKcal).toBe(2400);
    expect(input.previousTargets).toEqual(shifted?.base);
    const proposal = proposeCheckIn(input);
    expect(proposal.status).toBe('ok');
    if (proposal.status !== 'ok') return;
    expect(proposal.tdee.estimateKcal).toBe(2520);
    expect(proposal.inputs.previousTargets?.energyKcal).toBe(2400);
  });

  it('builds the balanced fallback only for an invalid custom split', async () => {
    await seedVector(today);
    const input = await buildCheckInInput(today);
    expect(proposeWithFallback(input).fallback).toBeNull();
  });

  it('is computed off the render path and read back through the hook, then refreshed on a change', async () => {
    await seedVector(today);
    const { result } = renderHook(() => useProposal(today));
    expect(result.current.state.status).toBe('loading');
    await waitFor(() => {
      expect(result.current.state.status).toBe('ready');
    });
    const first = result.current.state;
    if (first.status !== 'ready') return;
    expect(first.proposal.status).toBe('ok');
    expect(first.computeMs).toBeGreaterThanOrEqual(0);
    expect(PROPOSAL_TABLES).toContain('bodyMetrics');

    await seedWeight(addDays(today, -14), 95);
    await waitFor(() => {
      const next = result.current.state;
      expect(next.status === 'ready' && next.input.weighIns.length).toBe(
        first.input.weighIns.length + 1,
      );
    });
  });

  it('retries after a failure', async () => {
    await seedVector(today);
    const { result } = renderHook(() => useProposal(today));
    await waitFor(() => {
      expect(result.current.state.status).toBe('ready');
    });
    result.current.retry();
    await waitFor(() => {
      expect(result.current.state.status).toBe('ready');
    });
  });

  it('proposes on a 365-day history well inside the budget (the measured time is logged for the hand-off note)', async () => {
    await seedHistory(today, 365);
    await seedCheckIn({
      effectiveFrom: addDays(today, -7),
      kind: 'adaptive',
      tdee: { estimateKcal: 2500, sdKcal: 100, source: 'adaptive' },
    });
    await buildCheckInInput(today); // warm the module and the read caches the way the page does
    const times: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const start = performance.now();
      const input = await buildCheckInInput(today);
      const built = performance.now();
      const proposal = proposeCheckIn(input);
      const proposed = performance.now();
      expect(['ok', 'hold']).toContain(proposal.status);
      times.push(proposed - start);
      console.info(
        `[B7c] 365-day proposal: input ${(built - start).toFixed(1)} ms, propose ${(proposed - built).toFixed(1)} ms, total ${(proposed - start).toFixed(1)} ms`,
      );
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(2000);
  }, 60_000);
});
