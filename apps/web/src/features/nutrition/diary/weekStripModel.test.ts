import { describe, expect, it } from 'vitest';
import type { DayTargets, NutritionDay } from '@/db';
import { addDays } from '@/lib/dates';
import { buildWeekStrip, type TargetRangeEntry } from './weekStripModel';

function makeDaily(
  day: string,
  opts: {
    entryCount?: number;
    energy?: { sum: number; known: number; unknown: number };
    protein?: { sum: number; known: number; unknown: number };
  } = {},
): NutritionDay {
  const entryCount = opts.entryCount ?? 0;
  const energy = opts.energy ?? { sum: 0, known: 0, unknown: 0 };
  const protein = opts.protein ?? { sum: 0, known: 0, unknown: 0 };
  return {
    day,
    empty: entryCount === 0,
    entryCount,
    energyKcal: entryCount > 0 && energy.unknown === 0 ? energy.sum : null,
    proteinG: entryCount > 0 && protein.unknown === 0 ? protein.sum : null,
    carbsG: null,
    fatG: null,
    fiberG: null,
    nutrients: {
      energyKcal: energy,
      proteinG: protein,
    },
    waterMl: 0,
    completeness: {
      auto: entryCount === 0 ? 'unlogged' : 'complete',
      manual: null,
      effective: entryCount === 0 ? 'unlogged' : 'complete',
    },
  };
}

function makeTarget(day: string, energyKcal: number, proteinG: number): TargetRangeEntry {
  return {
    day,
    value: {
      day,
      targets: { energyKcal, proteinG, carbsG: 200, fatG: 65, fiberG: 30 },
      base: { energyKcal, proteinG, carbsG: 200, fatG: 65, fiberG: 30 },
      checkIn: {} as DayTargets['checkIn'],
      shift: { applied: false, deltaKcal: 0 },
    },
  };
}

describe('nutrition/diary/weekStripModel', () => {
  const today = '2026-12-07';

  it('builds 7 days ending at day, distinguishes not logged from 0, partial sums, per-day targets, and kcal/kJ above-target differences', () => {
    const d0 = addDays(today, -6); // 2026-12-01
    const d1 = addDays(today, -5); // 2026-12-02 (not logged)
    const d2 = addDays(today, -4); // 2026-12-03 (0 kcal logged)
    const d3 = addDays(today, -3); // 2026-12-04 (above target, shifted target 2400)
    const d4 = addDays(today, -2); // 2026-12-05 (incomplete: 2 items missing)
    const d5 = addDays(today, -1); // 2026-12-06 (below target)
    const d6 = today; // 2026-12-07 (current)

    const dailyRows: NutritionDay[] = [
      makeDaily(d0, { entryCount: 3, energy: { sum: 1950, known: 3, unknown: 0 } }),
      makeDaily(d1, { entryCount: 0 }),
      makeDaily(d2, { entryCount: 1, energy: { sum: 0, known: 1, unknown: 0 } }),
      makeDaily(d3, { entryCount: 4, energy: { sum: 2540, known: 4, unknown: 0 } }),
      makeDaily(d4, { entryCount: 4, energy: { sum: 1400, known: 2, unknown: 2 } }),
      makeDaily(d5, { entryCount: 2, energy: { sum: 2100, known: 2, unknown: 0 } }),
      makeDaily(d6, { entryCount: 3, energy: { sum: 2340, known: 3, unknown: 0 } }),
    ];
    const targetRows: TargetRangeEntry[] = [
      makeTarget(d0, 2200, 150),
      makeTarget(d1, 2200, 150),
      makeTarget(d2, 2200, 150),
      makeTarget(d3, 2400, 150), // shifted training-day target
      makeTarget(d4, 2200, 150),
      makeTarget(d5, 2200, 150),
      makeTarget(d6, 2200, 150),
    ];

    const kcalModel = buildWeekStrip({
      day: today,
      today,
      dailyRows,
      targetRows,
      energyUnit: 'kcal',
      numbersLight: false,
      modeOverride: 'timeline',
      locale: 'en-US',
    });

    expect(kcalModel).not.toBeNull();
    expect(kcalModel?.days).toHaveLength(7);
    expect(kcalModel?.days[0]?.day).toBe(d0);
    expect(kcalModel?.days[6]?.day).toBe(today);
    expect(kcalModel?.days[6]?.isCurrent).toBe(true);
    expect(kcalModel?.days[6]?.href).toBe(`/food/${today}?mode=timeline`);

    // d1 is not logged → null value, Not logged label.
    expect(kcalModel?.days[1]?.value).toBeNull();
    expect(kcalModel?.days[1]?.emptyLabel).toBe('Not logged');
    // d2 has a 0-kcal logged entry → value 0 (not null!).
    expect(kcalModel?.days[2]?.value).toBe(0);
    expect(kcalModel?.days[2]?.kind).toBe('logged');
    // d3 uses its own 2,400 target → 140 kcal above target.
    expect(kcalModel?.days[3]?.target).toBe(2400);
    expect(kcalModel?.days[3]?.isAboveTarget).toBe(true);
    expect(kcalModel?.days[3]?.note).toBe('140 kcal above target');
    expect(kcalModel?.days[3]?.ariaLabel).toContain('140 kcal above target');
    // d4 has 2 missing items → partial sum 1400 + Data incomplete for 2 items.
    expect(kcalModel?.days[4]?.value).toBe(1400);
    expect(kcalModel?.days[4]?.isIncomplete).toBe(true);
    expect(kcalModel?.days[4]?.note).toBe('Data incomplete for 2 items');
    expect(kcalModel?.days[4]?.ariaLabel).toContain('Data incomplete for 2 items');
    // Summary covers logged count, average, target average, above-target count.
    expect(kcalModel?.loggedCount).toBe(6);
    expect(kcalModel?.aboveTargetCount).toBe(2);
    expect(kcalModel?.summary).toContain('Last 7 days: 6 logged');
    expect(kcalModel?.summary).toContain('2 days above target.');

    // kJ mode formats from rounded display values: round(2540*4.184)=10627 vs round(2400*4.184)=10042 → 585 kJ.
    const kjModel = buildWeekStrip({
      day: today,
      today,
      dailyRows,
      targetRows,
      energyUnit: 'kj',
      numbersLight: false,
      locale: 'en-US',
    });
    expect(kjModel?.days[3]?.note).toBe('585 kJ above target');
    expect(kjModel?.summary).toContain('kJ');
    expect(kjModel?.summary).not.toContain('kcal');
  });

  it('labels days after today as upcoming with no bar and returns null when no day has entries', () => {
    const viewingFuture = addDays(today, 2);
    const model = buildWeekStrip({
      day: viewingFuture,
      today,
      dailyRows: [makeDaily(today, { entryCount: 1, energy: { sum: 1800, known: 1, unknown: 0 } })],
      targetRows: [],
      energyUnit: 'kcal',
      numbersLight: false,
      locale: 'en-US',
    });

    expect(model).not.toBeNull();
    expect(model?.days[5]?.kind).toBe('upcoming');
    expect(model?.days[5]?.value).toBeNull();
    expect(model?.days[5]?.emptyLabel).toBe('Upcoming');
    expect(model?.days[6]?.kind).toBe('upcoming');
    expect(model?.days[6]?.isCurrent).toBe(true);

    // No logged entries → hidden (null).
    const empty = buildWeekStrip({
      day: today,
      today,
      dailyRows: [makeDaily(today, { entryCount: 0 })],
      targetRows: [],
      energyUnit: 'kcal',
      numbersLight: false,
    });
    expect(empty).toBeNull();
  });

  it('switches to protein against protein target in numbers-light mode with zero energy words or units', () => {
    const d0 = addDays(today, -1);
    const model = buildWeekStrip({
      day: today,
      today,
      dailyRows: [
        makeDaily(d0, {
          entryCount: 2,
          energy: { sum: 2500, known: 2, unknown: 0 },
          protein: { sum: 165, known: 2, unknown: 0 },
        }),
        makeDaily(today, {
          entryCount: 2,
          energy: { sum: 1900, known: 2, unknown: 0 },
          protein: { sum: 135, known: 2, unknown: 0 },
        }),
      ],
      targetRows: [makeTarget(d0, 2200, 150), makeTarget(today, 2200, 150)],
      energyUnit: 'kcal',
      numbersLight: true,
      locale: 'en-US',
    });

    expect(model).not.toBeNull();
    expect(model?.metric).toBe('protein');
    expect(model?.title).toBe('Last 7 days, protein');
    expect(model?.valueColumnHeading).toBe('Protein');
    expect(model?.days[5]?.value).toBe(165);
    expect(model?.days[5]?.target).toBe(150);
    expect(model?.days[5]?.isAboveTarget).toBe(true);
    expect(model?.days[5]?.note).toBe('15 g above target');
    expect(model?.summary).toBe(
      'Last 7 days: 2 logged, average 150 g protein against an average target of 150 g. 1 day above target.',
    );

    const allStrings = [
      model?.title ?? '',
      model?.valueColumnHeading ?? '',
      model?.summary ?? '',
      ...(model?.days.flatMap((d) => [d.ariaLabel, d.note ?? '', d.emptyLabel ?? '']) ?? []),
    ].join(' ');
    expect(allStrings).not.toMatch(/kcal|kJ|calor|energy/i);
  });

  it('decides above-target from rounded display values in kcal, kJ and protein g, and avoids doubled incomplete labels', () => {
    const d0 = addDays(today, -3);
    const d1 = addDays(today, -2);
    const d2 = addDays(today, -1);

    const rows: NutritionDay[] = [
      // 2000.4 kcal rounds to 2000 kcal → NOT above 2000 target.
      makeDaily(d0, {
        entryCount: 1,
        energy: { sum: 2000.4, known: 1, unknown: 0 },
        protein: { sum: 150.4, known: 1, unknown: 0 },
      }),
      // 2000.6 kcal rounds to 2001 kcal → 1 kcal above 2000 target.
      makeDaily(d1, {
        entryCount: 1,
        energy: { sum: 2000.6, known: 1, unknown: 0 },
        protein: { sum: 150.6, known: 1, unknown: 0 },
      }),
      // All entries lack energy → value cell is "—" and Notes carries "Data incomplete for 2 items".
      makeDaily(d2, {
        entryCount: 2,
        energy: { sum: 0, known: 0, unknown: 2 },
        protein: { sum: 100, known: 2, unknown: 0 },
      }),
    ];
    const targets: TargetRangeEntry[] = [
      makeTarget(d0, 2000, 150),
      makeTarget(d1, 2000, 150),
      makeTarget(d2, 2000, 150),
    ];

    const kcalModel = buildWeekStrip({
      day: today,
      today,
      dailyRows: rows,
      targetRows: targets,
      energyUnit: 'kcal',
      numbersLight: false,
      locale: 'en-US',
    });
    expect(kcalModel?.days[3]?.isAboveTarget).toBe(false);
    expect(kcalModel?.days[3]?.note).toBeUndefined();
    expect(kcalModel?.days[4]?.isAboveTarget).toBe(true);
    expect(kcalModel?.days[4]?.note).toBe('1 kcal above target');
    expect(kcalModel?.aboveTargetCount).toBe(1);
    expect(kcalModel?.days[5]?.value).toBeNull();
    expect(kcalModel?.days[5]?.emptyLabel).toBe('—');
    expect(kcalModel?.days[5]?.note).toBe('Data incomplete for 2 items');

    // kJ boundary: 2000.05 kcal * 4.184 = 8368.21 kJ (rounds to 8368) vs 2000 kcal * 4.184 = 8368 kJ.
    const kjModel = buildWeekStrip({
      day: today,
      today,
      dailyRows: [
        makeDaily(today, { entryCount: 1, energy: { sum: 2000.05, known: 1, unknown: 0 } }),
      ],
      targetRows: [makeTarget(today, 2000, 150)],
      energyUnit: 'kj',
      numbersLight: false,
      locale: 'en-US',
    });
    expect(kjModel?.days[6]?.isAboveTarget).toBe(false);

    // Numbers-light protein boundary: 150.4 g vs 150 g is NOT above; 150.6 g is 1 g above.
    const proteinModel = buildWeekStrip({
      day: today,
      today,
      dailyRows: rows,
      targetRows: targets,
      energyUnit: 'kcal',
      numbersLight: true,
      locale: 'en-US',
    });
    expect(proteinModel?.days[3]?.isAboveTarget).toBe(false);
    expect(proteinModel?.days[4]?.isAboveTarget).toBe(true);
    expect(proteinModel?.days[4]?.note).toBe('1 g above target');
  });
});
