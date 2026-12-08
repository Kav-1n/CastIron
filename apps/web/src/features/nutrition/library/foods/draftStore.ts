/**
 * The custom-food form's unsaved draft, kept in memory so the `[Scan]` round trip (the form navigates to the scanner
 * and comes back) does not lose what was typed. Keyed by the form's route path. It is dropped on Save and Cancel, and
 * it is never written to storage: a reload starts a clean form.
 */
import type { FoodDraft } from './foodForm';

const drafts = new Map<string, FoodDraft>();

export function rememberDraft(key: string, draft: FoodDraft): void {
  drafts.set(key, draft);
}

export function recallDraft(key: string): FoodDraft | undefined {
  return drafts.get(key);
}

export function dropDraft(key: string): void {
  drafts.delete(key);
}
