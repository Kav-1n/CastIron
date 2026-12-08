import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NutritionSnapshot } from '@castiron/core/schema';
import { SINGLETON_IDS } from '@castiron/core/schema/base';
import { clearDerived, defaultTargets, deleteDatabase, ensureMeta, getDb, openDb, put } from '@/db';
import { addDays } from '@/lib/dates';
import { entryInput } from '../data';
import { WeekStrip } from './WeekStrip';

vi.setConfig({ testTimeout: 20_000 });

const DAY = '2026-12-07';

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

function makeSnapshot(
  idNum: number,
  name: string,
  kcal: number | null,
  proteinG: number,
): NutritionSnapshot {
  const totals: Record<string, number> = { proteinG, carbsG: 30, fatG: 10 };
  if (kcal !== null) totals['energyKcal'] = kcal;
  return {
    foodKey: `usda:${String(170000 + idNum)}`,
    source: 'usda',
    name,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: totals },
    resolvedQty: 100,
    portions: [],
    totals,
  };
}

async function seedDiaryEntry(
  idNum: number,
  day: string,
  name: string,
  kcal: number | null,
  proteinG: number,
) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  await put(
    'diaryEntries',
    entryInput(
      makeSnapshot(idNum, name, kcal, proteinG),
      { day, sectionId: null, loggedAt: new Date(y, m - 1, d, 12, 0).getTime() },
      uuid(idNum),
    ),
  );
}

async function seedTargets(energyKcal: number, proteinG: number) {
  await put('targets', {
    ...defaultTargets(),
    id: SINGLETON_IDS.targets,
    mode: 'manual',
    goal: 'maintain',
  });
  await put('checkIns', {
    id: uuid(900),
    effectiveFrom: '2026-11-01',
    kind: 'manual',
    goal: 'maintain',
    targets: { energyKcal, proteinG, carbsG: 220, fatG: 70, fiberG: 30 },
    tdee: null,
    inputs: { ruleVersion: 1 },
    note: '',
  });
}

describe('nutrition/diary/WeekStrip (integration)', () => {
  beforeEach(async () => {
    await deleteDatabase();
    await openDb();
    await ensureMeta(getDb());
    await clearDerived();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows 7 columns with accessible names and navigates to the clicked day keeping ?mode=', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    await seedTargets(2000, 150);
    await seedDiaryEntry(1, addDays(DAY, -2), 'Oats', 2250, 120);
    await seedDiaryEntry(2, addDays(DAY, -1), 'Rice', 1500, 100);
    await seedDiaryEntry(3, addDays(DAY, -1), 'Mystery sauce', null, 5);
    await seedDiaryEntry(4, DAY, 'Chicken', 1800, 140);

    render(
      <WeekStrip
        day={DAY}
        today={DAY}
        energyUnit="kcal"
        numbersLight={false}
        modeOverride="timeline"
        onNavigate={onNavigate}
      />,
    );

    const strip = await screen.findByTestId('diary-week-strip');
    const links = within(strip).getAllByRole('link');
    expect(links).toHaveLength(7);

    // Current day link carries aria-current="date".
    expect(links[6]).toHaveAttribute('aria-current', 'date');
    expect(links[6]).toHaveAttribute('href', `/food/${DAY}?mode=timeline`);

    // Above-target day (DAY - 2) reports neutral above-target wording.
    expect(links[4]).toHaveAccessibleName(/250 kcal above target/);
    // Incomplete day (DAY - 1) reports missing item count.
    expect(links[5]).toHaveAccessibleName(/Data incomplete for 1 item/);
    // Unlogged day reports Not logged.
    expect(links[0]).toHaveAccessibleName(/Not logged/);

    const targetLink = links[4];
    expect(targetLink).toBeDefined();
    if (targetLink) await user.click(targetLink);
    expect(onNavigate).toHaveBeenCalledWith(`/food/${addDays(DAY, -2)}?mode=timeline`);
  });

  it('in numbers-light mode shows protein and contains no kcal, kJ, Calories or Energy in any text or attribute', async () => {
    const user = userEvent.setup();
    await seedTargets(2000, 150);
    await seedDiaryEntry(10, addDays(DAY, -1), 'Salmon', 2300, 165);
    await seedDiaryEntry(11, DAY, 'Eggs', 1800, 130);

    render(
      <WeekStrip
        day={DAY}
        today={DAY}
        energyUnit="kcal"
        numbersLight
        onNavigate={() => undefined}
      />,
    );

    const strip = await screen.findByTestId('diary-week-strip');
    // Open data table so table headers, caption and cells are all checked too.
    await user.click(within(strip).getByRole('button', { name: 'Show data table' }));
    expect(
      within(strip).getByRole('table', { name: 'Last 7 days, protein data table' }),
    ).toBeInTheDocument();

    // Check every visible text node AND every DOM attribute inside the strip.
    const serialized = strip.outerHTML;
    expect(serialized).not.toMatch(/kcal|kJ|calories|energy/i);
    expect(strip.textContent).toContain('protein');
    expect(strip.textContent).toContain('15 g above target');
  });
});
