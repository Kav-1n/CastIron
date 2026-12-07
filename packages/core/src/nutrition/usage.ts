/**
 * Food usage: how often and when each food was logged, so the add-food flow can rank Recent, Frequent and
 * search results, and pre-fill the usual serving (B5a, FD-1, FD-2). Pure; the caller passes live (not deleted)
 * diary entries and the current time.
 */
import type { NutritionSnapshot, ServingUnit } from '../schema/common.ts';
import type { ServingChoice } from './serving.ts';

/** Entries older than this many days are ignored. */
export const FOOD_USAGE_WINDOW_DAYS = 90;
/** The largest search boost frequent use can give a food. */
export const FOOD_USAGE_MAX_BOOST = 3;

const DAY_MS = 86_400_000;

/** The fields of a diary entry usage needs. */
export type UsageEntry = Pick<
  NutritionSnapshot,
  | 'foodKey'
  | 'source'
  | 'name'
  | 'brand'
  | 'qty'
  | 'unit'
  | 'resolvedQty'
  | 'portionLabel'
  | 'per'
  | 'portions'
> & {
  readonly loggedAt: number;
  readonly sectionId: string | null;
};

/** What usage knows about one food. Plain data, so it can be cached and sent to the search worker. */
export interface FoodUsage {
  readonly foodKey: string;
  readonly count: number;
  readonly lastUsedAt: number;
  /** The serving logged most often (the latest wins a tie). */
  readonly usual: ServingChoice;
  /** How often the food was logged into each section id. */
  readonly sections: Readonly<Record<string, number>>;
  /** How often the food was logged in each local hour 0–23. */
  readonly hours: readonly number[];
  /**
   * The latest logged snapshot, without its totals, so the food can be re-logged offline. `qty`, `unit` and
   * `resolvedQty` are kept so `snapshotLoggable` can recover the density of a cross-unit entry.
   */
  readonly latest: FoodUsageLatest;
}

export type FoodUsageLatest = Pick<
  NutritionSnapshot,
  'foodKey' | 'source' | 'name' | 'brand' | 'qty' | 'unit' | 'resolvedQty' | 'per' | 'portions'
>;

function latestOf(entry: UsageEntry): FoodUsageLatest {
  return {
    foodKey: entry.foodKey,
    source: entry.source,
    name: entry.name,
    brand: entry.brand,
    qty: entry.qty,
    unit: entry.unit,
    resolvedQty: entry.resolvedQty,
    per: entry.per,
    portions: entry.portions,
  };
}

export type FoodUsageMap = Readonly<Record<string, FoodUsage>>;

interface Accumulator {
  count: number;
  lastUsedAt: number;
  servings: Map<string, { choice: ServingChoice; count: number; last: number }>;
  sections: Record<string, number>;
  hours: number[];
  latest: FoodUsage['latest'];
}

function servingKey(unit: ServingUnit, qty: number, portionLabel: string | null): string {
  return `${unit}|${String(qty)}|${portionLabel ?? ''}`;
}

/**
 * Summarizes usage per food key over the last {@link FOOD_USAGE_WINDOW_DAYS} days. Quick-add entries have no
 * food and are skipped. `hourOf` maps a timestamp to its local hour (the caller's time zone).
 */
export function computeFoodUsage(
  entries: readonly UsageEntry[],
  now: number,
  hourOf: (epochMs: number) => number = (ms) => new Date(ms).getHours(),
): Record<string, FoodUsage> {
  const since = now - FOOD_USAGE_WINDOW_DAYS * DAY_MS;
  const acc = new Map<string, Accumulator>();
  for (const entry of entries) {
    if (entry.source === 'quick' || entry.foodKey === null || entry.per === null) continue;
    if (entry.loggedAt < since) continue;
    let item = acc.get(entry.foodKey);
    if (!item) {
      item = {
        count: 0,
        lastUsedAt: -1,
        servings: new Map(),
        sections: {},
        hours: Array.from({ length: 24 }, () => 0),
        latest: latestOf(entry),
      };
      acc.set(entry.foodKey, item);
    }
    item.count += 1;
    if (entry.loggedAt >= item.lastUsedAt) {
      item.lastUsedAt = entry.loggedAt;
      item.latest = latestOf(entry);
    }
    const key = servingKey(entry.unit, entry.qty, entry.portionLabel);
    const serving = item.servings.get(key);
    if (serving) {
      serving.count += 1;
      serving.last = Math.max(serving.last, entry.loggedAt);
    } else {
      item.servings.set(key, {
        choice: { qty: entry.qty, unit: entry.unit, portionLabel: entry.portionLabel },
        count: 1,
        last: entry.loggedAt,
      });
    }
    if (entry.sectionId !== null) {
      item.sections[entry.sectionId] = (item.sections[entry.sectionId] ?? 0) + 1;
    }
    const hour = hourOf(entry.loggedAt);
    if (Number.isInteger(hour) && hour >= 0 && hour < 24)
      item.hours[hour] = (item.hours[hour] ?? 0) + 1;
  }
  const out: Record<string, FoodUsage> = {};
  for (const [foodKey, item] of acc) {
    let best: { choice: ServingChoice; count: number; last: number } | undefined;
    for (const serving of item.servings.values()) {
      if (
        !best ||
        serving.count > best.count ||
        (serving.count === best.count && serving.last > best.last)
      )
        best = serving;
    }
    if (!best) continue;
    out[foodKey] = {
      foodKey,
      count: item.count,
      lastUsedAt: item.lastUsedAt,
      usual: best.choice,
      sections: item.sections,
      hours: item.hours,
      latest: item.latest,
    };
  }
  return out;
}

/** The search boost for a food from its usage: 1 for unused foods, rising with use up to the cap. */
export function usageBoost(usage: Pick<FoodUsage, 'count'> | undefined): number {
  if (!usage || usage.count <= 0) return 1;
  return Math.min(FOOD_USAGE_MAX_BOOST, 1 + Math.log2(1 + usage.count) / 2.5);
}

/** The context Smart Recents ranks for: now, the local hour and the section being added to. */
export interface RecentContext {
  readonly now: number;
  readonly hour: number;
  readonly sectionId: string | null;
}

/**
 * Smart Recents score: recency (half-life of one week), plus how often the food is logged around this hour
 * (±1 h) and into this section. Higher is better.
 */
export function recentScore(usage: FoodUsage, context: RecentContext): number {
  const ageDays = Math.max(0, (context.now - usage.lastUsedAt) / DAY_MS);
  const recency = Math.pow(0.5, ageDays / 7);
  const near = [-1, 0, 1].reduce(
    (sum, delta) => sum + (usage.hours[(context.hour + delta + 24) % 24] ?? 0),
    0,
  );
  const hourShare = usage.count > 0 ? near / usage.count : 0;
  const sectionShare =
    context.sectionId !== null && usage.count > 0
      ? (usage.sections[context.sectionId] ?? 0) / usage.count
      : 0;
  return recency * 2 + hourShare + sectionShare;
}

/** Foods ranked by Smart Recents, best first (ties: most recent first). */
export function rankRecent(usage: FoodUsageMap, context: RecentContext, limit = 30): FoodUsage[] {
  return Object.values(usage)
    .map((item) => ({ item, score: recentScore(item, context) }))
    .sort((a, b) => b.score - a.score || b.item.lastUsedAt - a.item.lastUsedAt)
    .slice(0, limit)
    .map(({ item }) => item);
}

/** Foods ranked by how often they were logged, best first (ties: most recent first). */
export function rankFrequent(usage: FoodUsageMap, limit = 30): FoodUsage[] {
  return Object.values(usage)
    .sort((a, b) => b.count - a.count || b.lastUsedAt - a.lastUsedAt)
    .slice(0, limit);
}

/** The hour around which a food is usually logged, or null without enough history (fewer than 3 logs). */
export function usualHour(usage: Pick<FoodUsage, 'count' | 'hours'>): number | null {
  if (usage.count < 3) return null;
  let best = 0;
  for (let hour = 1; hour < 24; hour++) {
    if ((usage.hours[hour] ?? 0) > (usage.hours[best] ?? 0)) best = hour;
  }
  return (usage.hours[best] ?? 0) * 2 >= usage.count ? best : null;
}
