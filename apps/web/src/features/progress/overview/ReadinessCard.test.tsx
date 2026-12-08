import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, put } from '@/db';
import type { ReadinessTrendEntry } from '@/features/training';
import { COPY } from '../copy';
import { BENCH_ID, ago, freshDb, seedCatalog } from '../test/helpers';
import { renderProgress } from '../test/render';
import { ReadinessCard, buildReadinessSummary, shouldShowReadinessCard } from './ReadinessCard';

vi.setConfig({ testTimeout: 20_000 });

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

async function seedReadinessSession(
  idNum: number,
  day: string,
  name: string,
  readiness: number,
  loadKg: number,
) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const startedAt = new Date(y, m - 1, d, 10, 0).getTime();
  const workoutId = uuid(800 + idNum);
  const exKey = uuid(900 + idNum);
  await put('workouts', {
    id: workoutId,
    day,
    startedAt,
    endedAt: startedAt + 45 * 60_000,
    status: 'completed',
    name,
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness,
    bodyweight: null,
    exercises: [],
    gymAdapt: null,
  });
  await put('sets', {
    id: uuid(1000 + idNum),
    workoutId,
    exerciseKey: exKey,
    exerciseId: BENCH_ID,
    order: 1000,
    kind: 'working',
    weight: { value: loadKg, unit: 'kg' },
    reps: 10,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: startedAt + 10 * 60_000,
    pain: false,
    note: '',
  });
}

describe('progress/overview/ReadinessCard', () => {
  beforeEach(async () => {
    await freshDb();
    await seedCatalog();
  });

  afterEach(() => {
    cleanup();
  });

  it('applies visibility rule and group comparison threshold (>= 2 in each group)', () => {
    expect(shouldShowReadinessCard(false, 0)).toBe(false);
    expect(shouldShowReadinessCard(true, 0)).toBe(true);
    expect(shouldShowReadinessCard(false, 1)).toBe(true);
    expect(shouldShowReadinessCard(true, 3)).toBe(true);

    const makeEntry = (
      i: number,
      day: string,
      readiness: 1 | 2 | 3 | 4 | 5,
      volumeKg: number | null,
    ): ReadinessTrendEntry => ({
      workoutId: uuid(i),
      day,
      startedAt: i * 1000,
      name: `Session ${String(i)}`,
      readiness,
      volumeKg,
      durationSec: 2700,
    });

    // Only 1 session in "other" group → no group comparison sentence.
    const belowThreshold = [
      makeEntry(1, '2026-11-01', 4, 8000),
      makeEntry(2, '2026-11-03', 5, 8800),
      makeEntry(3, '2026-11-05', 3, 7000),
    ];
    const summaryBelow = buildReadinessSummary(belowThreshold, 'kg', 'en-US');
    expect(summaryBelow).toContain('3 check-ins, Nov 1–Nov 5.');
    expect(summaryBelow).toContain('Average readiness 4.0 of 5; latest 3/5 (Okay).');
    expect(summaryBelow).not.toContain('Good or Great');

    // 2 in Good/Great and 2 in other → includes factual non-causal comparison.
    const atThreshold = [...belowThreshold, makeEntry(4, '2026-11-07', 2, 7200)];
    const summaryAt = buildReadinessSummary(atThreshold, 'kg', 'en-US');
    expect(summaryAt).toContain('4 check-ins, Nov 1–Nov 7.');
    expect(summaryAt).toContain('Average readiness 3.5 of 5; latest 2/5 (Low).');
    expect(summaryAt).toContain(
      'Sessions rated Good or Great averaged 8,400 kg; the others 7,100 kg.',
    );
    expect(summaryAt).not.toMatch(/caused|leads to|better|worse/i);

    // Single check-in names the readiness level directly.
    const summaryOne = buildReadinessSummary([makeEntry(1, '2026-11-01', 4, 8000)], 'kg', 'en-US');
    expect(summaryOne).toBe('1 check-in, Nov 1. Readiness 4/5 (Good).');
  });

  it('does not render when readinessPrompt is off and no check-in exists', async () => {
    renderProgress('/progress');
    await screen.findByTestId('calendar-summary');
    expect(screen.queryByTestId('overview-readiness')).not.toBeInTheDocument();
  });

  it('shows the empty-state line when readinessPrompt is on and no check-in exists yet', async () => {
    const base = defaultSettings();
    await put('settings', {
      ...base,
      training: { ...base.training, readinessPrompt: true },
    });
    renderProgress('/progress');
    const card = await screen.findByTestId('overview-readiness');
    expect(await within(card).findByText(COPY.overview.readinessEmpty)).toBeInTheDocument();
  });

  it('renders the chart and 4-column native table when check-ins exist (even with prompt off)', async () => {
    const user = userEvent.setup();
    await seedReadinessSession(1, ago(6), 'Push A', 2, 700);
    await seedReadinessSession(2, ago(4), 'Pull A', 3, 720);
    await seedReadinessSession(3, ago(2), 'Legs A', 4, 820);
    await seedReadinessSession(4, ago(1), 'Push B', 5, 860);

    render(<ReadinessCard />);
    const card = await screen.findByTestId('overview-readiness');
    expect(
      within(card).getByText(/4 check-ins.*Average readiness 3\.5 of 5; latest 5\/5 \(Great\)\./),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        /Sessions rated Good or Great averaged 8,400 kg; the others 7,100 kg\./,
      ),
    ).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Show data table' }));
    const table = within(card).getByRole('table', {
      name: `${COPY.overview.readinessCard} data table`,
    });
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(headers).toEqual(['Date', 'Workout', 'Readiness', 'Volume']);
    expect(within(table).getByText('Push A')).toBeInTheDocument();
    expect(within(table).getByText('2/5 · Low')).toBeInTheDocument();
    expect(within(table).getByText('5/5 · Great')).toBeInTheDocument();
    expect(within(table).getByText('8,600 kg')).toBeInTheDocument();
  });
});
