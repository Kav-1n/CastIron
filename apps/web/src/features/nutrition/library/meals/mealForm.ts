/**
 * The saved-meal form as data (FD-7): a name, an optional default section, and the item snapshots. Validation turns
 * it into one `savedMeals` record. `sectionHint` is an id; one naming a section that was removed is treated as no
 * hint everywhere it is read (`effectiveHint`), and is never an error.
 */
import {
  SAVED_MEAL_ITEMS_MAX,
  NAME_MAX,
  type SavedMeal,
  type SnapshotItem,
} from '@castiron/core/schema';
import { LIBRARY_COPY } from '../copy';
import { fieldsOf } from '../fields';

export interface MealDraft {
  readonly name: string;
  readonly sectionHint: string | null;
  readonly items: readonly SnapshotItem[];
}

export function emptyMealDraft(): MealDraft {
  return { name: '', sectionHint: null, items: [] };
}

export function draftFromMeal(meal: SavedMeal): MealDraft {
  return { name: meal.name, sectionHint: meal.sectionHint, items: meal.items };
}

export type MealFields = Omit<SavedMeal, 'id' | 'v' | 'fieldHlc' | 'hlc' | 'deleted' | 'updatedAt'>;

export interface MealResult {
  readonly fields: MealFields | null;
  readonly errors: Readonly<Record<string, string>>;
}

/** The hint when it still names one of the user's sections, else null. */
export function effectiveHint(
  hint: string | null,
  sections: readonly { readonly id: string }[],
): string | null {
  return hint !== null && sections.some((section) => section.id === hint) ? hint : null;
}

/** The record the draft saves as: Save and the size guard both build it with this function, so they cannot drift. */
export function mealRecordFields(draft: MealDraft, base: SavedMeal | null): MealFields {
  const name = draft.name.trim();
  return {
    ...(base ? fieldsOf<'savedMeals'>(base) : { archived: false }),
    name: name === '' ? 'x' : name,
    sectionHint: draft.sectionHint,
    items: [...draft.items],
  };
}

export function validateMeal(draft: MealDraft, base: SavedMeal | null): MealResult {
  const errors: Record<string, string> = {};
  const name = draft.name.trim();
  if (name === '') errors['name'] = LIBRARY_COPY.nameRequired;
  else if (name.length > NAME_MAX) errors['name'] = LIBRARY_COPY.nameTooLong;
  if (draft.items.length === 0) errors['items'] = LIBRARY_COPY.itemsNeeded;
  if (draft.items.length > SAVED_MEAL_ITEMS_MAX) errors['items'] = LIBRARY_COPY.mealFull;
  if (Object.keys(errors).length > 0) return { fields: null, errors };
  return { fields: mealRecordFields(draft, base), errors };
}
