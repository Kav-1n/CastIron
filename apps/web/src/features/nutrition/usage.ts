/**
 * `foodUsage` (B5a §12): per-food counts, usual serving, usual section and hours over the last 90 days, kept as a
 * derived value over `diaryEntries`. Recents and Frequent rank it; the search worker uses it as a ranking boost.
 */
import { useEffect, useState } from 'react';
import {
  FOOD_USAGE_WINDOW_DAYS,
  catalogLoggable,
  computeFoodUsage,
  customLoggable,
  recipeLoggable,
  snapshotLoggable,
  type FoodUsage,
  type FoodUsageMap,
  type LoggableFood,
} from '@castiron/core/nutrition';
import {
  getCatalogFoods,
  getRecords,
  listByDayRange,
  useDerived,
  type CastironDb,
  type DerivedState,
} from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { getSearchClient } from './search/client';

/** Bump when the computation changes, so stored values are recomputed (§6). */
export const FOOD_USAGE_CALC_VERSION = 1;
export const FOOD_USAGE_KEY = 'foodUsage';
export const FOOD_USAGE_INPUTS = ['diaryEntries'] as const;

/** Computes usage from the last 90 days of entries (one day of slack for time zones). */
export async function computeUsage(
  db: CastironDb,
  now: number = Date.now(),
): Promise<Record<string, FoodUsage>> {
  const today = todayDay(new Date(now));
  const entries = await listByDayRange(
    'diaryEntries',
    addDays(today, -(FOOD_USAGE_WINDOW_DAYS + 1)),
    addDays(today, 1),
    {},
    db,
  );
  return computeFoodUsage(entries, now);
}

/** Food usage as a derived value; the latest map is also handed to the search worker for ranking. */
export function useFoodUsage(): DerivedState<Record<string, FoodUsage>> {
  const state = useDerived(FOOD_USAGE_KEY, FOOD_USAGE_INPUTS, FOOD_USAGE_CALC_VERSION, (db) =>
    computeUsage(db),
  );
  const value = state.value;
  useEffect(() => {
    if (value === undefined) return;
    getSearchClient()
      .setUsage(value)
      .catch(() => {
        // Ranking without usage still works; the client reports worker failures itself.
      });
  }, [value]);
  return state;
}

/** A usage row resolved to something loggable now. */
export interface ResolvedUsage {
  readonly usage: FoodUsage;
  readonly food: LoggableFood;
}

function idOf(foodKey: string): string {
  return foodKey.slice(foodKey.indexOf(':') + 1);
}

/**
 * Resolves usage rows to loggable foods: USDA foods from the catalog (the logged snapshot while the catalog loads),
 * custom foods and recipes from their current records (dropped when deleted), barcode and OFF foods from the
 * logged snapshot. Order is kept.
 */
export async function resolveUsage(rows: readonly FoodUsage[]): Promise<ResolvedUsage[]> {
  const usda = rows.filter((row) => row.foodKey.startsWith('usda:'));
  const custom = rows.filter((row) => row.foodKey.startsWith('custom:'));
  const recipes = rows.filter((row) => row.foodKey.startsWith('recipe:'));

  const [catalogRows, customRows, recipeRows] = await Promise.all([
    usda.length ? getCatalogFoods(usda.map((row) => row.foodKey)) : Promise.resolve([]),
    custom.length
      ? getRecords(
          'customFoods',
          custom.map((row) => idOf(row.foodKey)),
        )
      : Promise.resolve([]),
    recipes.length
      ? getRecords(
          'recipes',
          recipes.map((row) => idOf(row.foodKey)),
        )
      : Promise.resolve([]),
  ]);

  const resolved = new Map<string, LoggableFood>();
  usda.forEach((row, index) => {
    const food = catalogRows[index];
    const loggable = food ? catalogLoggable(food) : snapshotLoggable(row.latest);
    if (loggable) resolved.set(row.foodKey, loggable);
  });
  custom.forEach((row, index) => {
    const food = customRows[index];
    if (food && !food.archived) resolved.set(row.foodKey, customLoggable(food));
  });
  recipes.forEach((row, index) => {
    const recipe = recipeRows[index];
    const loggable = recipe && !recipe.archived ? recipeLoggable(recipe) : null;
    if (loggable) resolved.set(row.foodKey, loggable);
  });
  for (const row of rows) {
    if (row.foodKey.startsWith('upc:') || row.foodKey.startsWith('off:')) {
      const loggable = snapshotLoggable(row.latest);
      if (loggable) resolved.set(row.foodKey, loggable);
    }
  }

  const out: ResolvedUsage[] = [];
  for (const usage of rows) {
    const food = resolved.get(usage.foodKey);
    if (food) out.push({ usage, food });
  }
  return out;
}

/** Resolves usage rows as they change; `undefined` while resolving. */
export function useResolvedUsage(
  rows: readonly FoodUsage[] | undefined,
): ResolvedUsage[] | undefined {
  const [state, setState] = useState<{
    rows: readonly FoodUsage[];
    resolved: ResolvedUsage[];
  } | null>(null);
  useEffect(() => {
    if (!rows) return;
    let live = true;
    resolveUsage(rows)
      .then((resolved) => {
        if (live) setState({ rows, resolved });
      })
      .catch(() => {
        if (live) setState({ rows, resolved: [] });
      });
    return () => {
      live = false;
    };
  }, [rows]);
  if (!rows) return undefined;
  return state?.rows === rows ? state.resolved : undefined;
}

export type { FoodUsage, FoodUsageMap };
