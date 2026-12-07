import { randomUUID } from 'node:crypto';
import { buildSnapshot, type LoggableFood } from '@castiron/core/nutrition';
import { SETTINGS_DEFAULTS } from '@castiron/core/schema';

/**
 * Records for the B5a nutrition E2E specs, built with the app's own snapshot code (`buildSnapshot`), so a seeded
 * diary entry is exactly what logging the food in the app would write. Days are local calendar days: Playwright's
 * browsers run in the host time zone, like this Node process.
 */

/** The local calendar day of `date` as `YYYY-MM-DD`. */
export function localDay(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `day` shifted by `days` calendar days. */
export function shiftDay(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return localDay(new Date(year ?? 1970, (month ?? 1) - 1, (date ?? 1) + days, 12));
}

/** Noon of `day` in local time, plus `minutes`. */
export function atNoon(day: string, minutes = 0): number {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, date ?? 1, 12, minutes).getTime();
}

/** The default diary section ids, by lower-case name. */
export const SECTION_IDS: Readonly<Record<'breakfast' | 'lunch' | 'dinner' | 'snacks', string>> =
  (() => {
    const byName = new Map(
      SETTINGS_DEFAULTS.diary.sections.map((section) => [section.name.toLowerCase(), section.id]),
    );
    const id = (name: string): string => {
      const found = byName.get(name);
      if (found === undefined) throw new Error(`no default section ${name}`);
      return found;
    };
    return {
      breakfast: id('breakfast'),
      lunch: id('lunch'),
      dinner: id('dinner'),
      snacks: id('snacks'),
    };
  })();

type Nutrients = LoggableFood['per']['nutrients'];

/** A USDA-style food with nutrients per 100 g. Its key is not in the shipped catalog, so it resolves from snapshots. */
export function food(fdcId: number, name: string, per100g: Nutrients): LoggableFood {
  return {
    foodKey: `usda:${String(fdcId)}`,
    source: 'usda',
    name,
    brand: null,
    per: { amount: 100, unit: 'g', nutrients: per100g },
    portions: [],
    gPerMl: null,
  };
}

export const OATS = food(9_900_001, 'Rolled oats', {
  energyKcal: 379,
  proteinG: 13.2,
  carbsG: 67.7,
  fatG: 6.5,
  fiberG: 10.1,
});

export const YOGURT = food(9_900_002, 'Greek yogurt, plain', {
  energyKcal: 97,
  proteinG: 9,
  carbsG: 3.9,
  fatG: 5,
});

export interface EntryOptions {
  readonly day: string;
  readonly grams: number;
  readonly sectionId?: string | null;
  readonly loggedAt?: number;
}

/** A diary entry record (no envelope) logging `grams` of `item`. */
export function diaryEntry(item: LoggableFood, options: EntryOptions): Record<string, unknown> {
  const snapshot = buildSnapshot(item, { qty: options.grams, unit: 'g', portionLabel: null });
  if (snapshot === null) throw new Error(`cannot build a snapshot for ${item.name}`);
  return {
    id: randomUUID(),
    ...snapshot,
    day: options.day,
    loggedAt: options.loggedAt ?? atNoon(options.day),
    sectionId: options.sectionId === undefined ? SECTION_IDS.breakfast : options.sectionId,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  };
}

/** A water log record (no envelope) of `ml` millilitres. */
export function waterLog(day: string, ml: number, loggedAt = atNoon(day)): Record<string, unknown> {
  return { id: randomUUID(), day, loggedAt, amount: { value: ml, unit: 'ml' } };
}
