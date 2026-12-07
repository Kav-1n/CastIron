/**
 * The synced table names as a zod-free literal tuple (B4c), so the first render can declare the Dexie stores without
 * loading Zod or the table schemas. `registry.ts` re-exports it as `TABLE_NAMES`, and `base-values.test.ts` checks
 * that it equals `Object.keys(TABLES)`, in order. Keep this module free of Zod: type imports only.
 */
import type { TableName } from './registry.ts';

/** All table names, in §4.9 order. */
export const TABLE_NAMES: readonly TableName[] = Object.freeze([
  'diaryEntries',
  'customFoods',
  'recipes',
  'savedMeals',
  'waterLogs',
  'dayStatus',
  'bodyMetrics',
  'checkIns',
  'targets',
  'settings',
  'workouts',
  'sets',
  'routines',
  'programs',
  'customExercises',
  'exercisePrefs',
] as const satisfies readonly TableName[]);
