import { describe, expect, it } from 'vitest';
import {
  FOOD_USAGE_MAX_BOOST,
  computeFoodUsage,
  rankFrequent,
  rankRecent,
  recentScore,
  snapshotLoggable,
  usageBoost,
  usualHour,
  type UsageEntry,
} from './index.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 6, 12);
const LUNCH = '00000000-0000-4000-8000-000000000102';
const BREAKFAST = '00000000-0000-4000-8000-000000000101';
const utcHour = (ms: number) => new Date(ms).getUTCHours();

function entry(foodKey: string, loggedAt: number, overrides: Partial<UsageEntry> = {}): UsageEntry {
  return {
    foodKey,
    source: 'usda',
    name: foodKey,
    brand: null,
    qty: 100,
    unit: 'g',
    resolvedQty: 100,
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100 } },
    portions: [],
    loggedAt,
    sectionId: LUNCH,
    ...overrides,
  };
}

describe('computeFoodUsage', () => {
  it('counts uses, the usual serving, sections and hours', () => {
    const usage = computeFoodUsage(
      [
        entry('usda:1', NOW - DAY, { qty: 180 }),
        entry('usda:1', NOW - 2 * DAY, { qty: 180 }),
        entry('usda:1', NOW - 3 * DAY, { qty: 90, sectionId: BREAKFAST, name: 'Old name' }),
        entry('usda:2', NOW - HOUR, { sectionId: null }),
      ],
      NOW,
      utcHour,
    );
    const one = usage['usda:1'];
    expect(one?.count).toBe(3);
    expect(one?.lastUsedAt).toBe(NOW - DAY);
    expect(one?.usual).toEqual({ qty: 180, unit: 'g', portionLabel: null });
    expect(one?.sections).toEqual({ [LUNCH]: 2, [BREAKFAST]: 1 });
    expect(one?.hours[12]).toBe(3);
    expect(one?.latest.name).toBe('usda:1');
    expect(usage['usda:2']?.sections).toEqual({});
  });
  it('breaks a serving tie by the latest use and keeps the latest snapshot', () => {
    const usage = computeFoodUsage(
      [
        entry('usda:1', NOW - DAY, { qty: 50, name: 'New' }),
        entry('usda:1', NOW - 2 * DAY, { qty: 80, name: 'Old' }),
      ],
      NOW,
    );
    expect(usage['usda:1']?.usual.qty).toBe(50);
    expect(usage['usda:1']?.latest.name).toBe('New');
    const reversed = computeFoodUsage(
      [
        entry('usda:1', NOW - 2 * DAY, { qty: 80 }),
        entry('usda:1', NOW - DAY, { qty: 50, name: 'New' }),
      ],
      NOW,
    );
    expect(reversed['usda:1']?.usual.qty).toBe(50);
    expect(reversed['usda:1']?.latest.name).toBe('New');
  });
  it('keeps the latest serving so a cross-unit snapshot keeps its density', () => {
    const usage = computeFoodUsage(
      [
        entry('usda:1', NOW - 2 * DAY),
        entry('usda:1', NOW - DAY, { qty: 250, unit: 'ml', resolvedQty: 257.5 }),
      ],
      NOW,
    );
    const latest = usage['usda:1']?.latest;
    expect(latest).toMatchObject({ qty: 250, unit: 'ml', resolvedQty: 257.5 });
    expect(latest && snapshotLoggable(latest)?.gPerMl).toBeCloseTo(1.03);
  });
  it('skips quick adds and entries older than 90 days', () => {
    const usage = computeFoodUsage(
      [
        entry('usda:1', NOW - 91 * DAY),
        { ...entry('usda:1', NOW), source: 'quick', foodKey: null, per: null },
      ],
      NOW,
    );
    expect(usage).toEqual({});
  });
  it('ignores an hour outside 0-23', () => {
    const usage = computeFoodUsage([entry('usda:1', NOW)], NOW, () => 99);
    expect(usage['usda:1']?.hours.every((h) => h === 0)).toBe(true);
  });
});

describe('ranking', () => {
  const usage = computeFoodUsage(
    [
      entry('usda:1', NOW - 20 * DAY),
      entry('usda:1', NOW - 21 * DAY),
      entry('usda:1', NOW - 22 * DAY),
      entry('usda:2', NOW - HOUR, { sectionId: BREAKFAST }),
      entry('usda:3', NOW - 2 * HOUR - 9 * HOUR, { sectionId: BREAKFAST }),
    ],
    NOW,
    utcHour,
  );
  it('ranks recents by recency, hour and section', () => {
    const lunch = rankRecent(usage, { now: NOW, hour: 12, sectionId: LUNCH });
    expect(lunch[0]?.foodKey).toBe('usda:2');
    expect(lunch.map((u) => u.foodKey)).toHaveLength(3);
    expect(rankRecent(usage, { now: NOW, hour: 12, sectionId: LUNCH }, 1)).toHaveLength(1);
    const item = usage['usda:1'];
    if (!item) throw new Error('setup');
    expect(recentScore(item, { now: NOW, hour: 12, sectionId: LUNCH })).toBeGreaterThan(
      recentScore(item, { now: NOW, hour: 3, sectionId: null }),
    );
  });
  it('ranks frequent foods by count', () => {
    expect(rankFrequent(usage).map((u) => u.foodKey)).toEqual(['usda:1', 'usda:2', 'usda:3']);
  });
  it('boosts used foods up to the cap', () => {
    expect(usageBoost(undefined)).toBe(1);
    expect(usageBoost({ count: 0 })).toBe(1);
    expect(usageBoost({ count: 1 })).toBeGreaterThan(1);
    expect(usageBoost({ count: 10_000 })).toBe(FOOD_USAGE_MAX_BOOST);
  });
  it('finds the usual hour with enough history', () => {
    const hours = Array.from({ length: 24 }, () => 0);
    expect(usualHour({ count: 2, hours })).toBeNull();
    hours[12] = 3;
    hours[8] = 1;
    expect(usualHour({ count: 4, hours })).toBe(12);
    expect(usualHour({ count: 9, hours })).toBeNull();
  });
});
