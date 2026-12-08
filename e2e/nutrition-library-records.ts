import { randomUUID } from 'node:crypto';
import type { Page, TestInfo } from '@playwright/test';
import { buildSnapshot, type LoggableFood } from '@castiron/core/nutrition';
import { food as usdaFood } from './fixtures/nutrition/records';

/**
 * Records for the B5b-2 food-library E2E specs (`nutrition-library*.spec.ts`), without envelopes (the seed helper
 * adds them). Names are unique words ("Zorblat …") so a search for them can only ever match these records and never
 * a catalog food.
 */

export interface CustomFoodOptions {
  readonly name: string;
  readonly brand?: string | null;
  readonly unit?: 'g' | 'ml';
  readonly gPerMl?: number | null;
  readonly energyKcal?: number;
  readonly proteinG?: number;
  readonly carbsG?: number;
  readonly fatG?: number;
  readonly archived?: boolean;
}

/** A `customFoods` record: nutrients per 100 g (or ml), 450 kcal and typical macros unless told otherwise. */
export function customFoodRecord(options: CustomFoodOptions): Record<string, unknown> {
  return {
    id: randomUUID(),
    name: options.name,
    brand: options.brand ?? null,
    barcode: null,
    per: {
      amount: 100,
      unit: options.unit ?? 'g',
      nutrients: {
        energyKcal: options.energyKcal ?? 450,
        proteinG: options.proteinG ?? 10,
        carbsG: options.carbsG ?? 60,
        fatG: options.fatG ?? 15,
      },
    },
    gPerMl: options.gPerMl ?? null,
    portions: [],
    category: '',
    notes: '',
    archived: options.archived ?? false,
  };
}

/** A snapshot item (`id` plus the frozen nutrition of `grams` of `food`), as a recipe or saved meal stores it. */
export function snapshotItem(food: LoggableFood, grams: number): Record<string, unknown> {
  const snapshot = buildSnapshot(food, { qty: grams, unit: 'g', portionLabel: null });
  if (snapshot === null) throw new Error(`cannot build a snapshot for ${food.name}`);
  return { id: randomUUID(), ...snapshot };
}

/** A simple per-100 g food for building recipes and meals: 400 kcal, 10 g protein, 50 g carbs, 15 g fat. */
export function plainFood(name: string, energyKcal = 400): LoggableFood {
  return usdaFood(Math.floor(Math.random() * 1_000_000) + 10_000_000, name, {
    energyKcal,
    proteinG: 10,
    carbsG: 50,
    fatG: 15,
  });
}

export interface RecipeOptions {
  readonly name: string;
  readonly servings?: number;
  readonly cookedWeightG?: number | null;
  readonly ingredients: readonly Record<string, unknown>[];
  readonly archived?: boolean;
}

/** A `recipes` record. */
export function recipeRecord(options: RecipeOptions): Record<string, unknown> {
  return {
    id: randomUUID(),
    name: options.name,
    servings: options.servings ?? 2,
    cookedWeightG: options.cookedWeightG ?? null,
    ingredients: options.ingredients,
    notes: '',
    archived: options.archived ?? false,
  };
}

export interface MealOptions {
  readonly name: string;
  readonly items: readonly Record<string, unknown>[];
  readonly sectionHint?: string | null;
  readonly archived?: boolean;
}

/** A `savedMeals` record. */
export function mealRecord(options: MealOptions): Record<string, unknown> {
  return {
    id: randomUUID(),
    name: options.name,
    items: options.items,
    sectionHint: options.sectionHint ?? null,
    archived: options.archived ?? false,
  };
}

/**
 * Saves a screenshot for the B5b-2 review as `.shots/B5b-2/<screen>-<width>x<height>-<project>.png` (gitignored).
 * Chromium only, for the reason given in `fixtures/nutrition/shots.ts` (WebKit's screenshot path trips the CSP).
 */
export async function shot(
  page: Page,
  info: TestInfo,
  screen: string,
  folder = 'B5b-2',
): Promise<void> {
  if (!info.project.name.includes('chromium')) return;
  const size = page.viewportSize();
  const dims = size ? `${String(size.width)}x${String(size.height)}` : 'default';
  await page.screenshot({
    path: `.shots/${folder}/${screen}-${dims}-${info.project.name}.png`,
    caret: 'initial',
    animations: 'allow',
  });
}
