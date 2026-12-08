/**
 * The seam to B5b-2's custom-food editor: links and router state that carry a scanned or looked-up food to
 * `/food/library/foods/new` (B5b-1 deliverables 4 and 5). Pure helpers, no database, no zod.
 */
import type { LoggableFood } from '@castiron/core/nutrition';

/** What the custom-food editor pre-fills from (`screens/food.md` Route 5). */
export interface PrefillCustomFood {
  readonly name: string;
  readonly brand: string | null;
  readonly barcode: string | null;
  readonly per: LoggableFood['per'];
  readonly portions: LoggableFood['portions'];
  readonly gPerMl: number | null;
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    /**
     * A food to pre-fill `/food/library/foods/new` with (B5b-1's "Fix → save as my food"; read by B5b-2). Written as
     * a `PrefillCustomFood` but typed `unknown`, like the same declaration in `library/CheckLabelFix.tsx` (TypeScript
     * allows one type per merged property, TS2717): `library/foods/prefill.ts` validates it before use.
     */
    prefillCustomFood?: unknown;
  }
}

export const NEW_CUSTOM_FOOD_PATH = '/food/library/foods/new';

/** The editor's pre-fill for a looked-up food. */
export function prefillOf(food: LoggableFood, barcode: string | null): PrefillCustomFood {
  return {
    name: food.name,
    brand: food.brand,
    barcode,
    per: { amount: food.per.amount, unit: food.per.unit, nutrients: { ...food.per.nutrients } },
    portions: food.portions.map((portion) => ({ label: portion.label, amount: portion.amount })),
    gPerMl: food.gPerMl,
  };
}

/**
 * `/food/library/foods/new?barcode=…&returnTo=…`: `barcode` is left out when absent (a variable-measure code never
 * identifies one food), and `returnTo` is always encoded, never concatenated raw.
 */
export function newCustomFoodHref(options: {
  readonly barcode?: string | null;
  readonly returnTo: string;
}): string {
  const parts: string[] = [];
  if (options.barcode) parts.push(`barcode=${encodeURIComponent(options.barcode)}`);
  parts.push(`returnTo=${encodeURIComponent(options.returnTo)}`);
  return `${NEW_CUSTOM_FOOD_PATH}?${parts.join('&')}`;
}
