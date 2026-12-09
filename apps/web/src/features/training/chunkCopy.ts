/**
 * Copy for the chunk-failure messages of `ChunkCardBoundary` (K57 M2, mB).
 *
 * A separate, tiny module on purpose: `copy.ts` is not in the initial route, but `hosts.tsx` and the boundary are,
 * so their strings must not pull it in. Each message names its widget and ends with a full stop. The workout
 * controls' message lives in the lazy `ActiveWorkoutSlot` module, its only user, so it stays out of the initial route.
 */
export const CHUNK_TRY_AGAIN = 'Try again';
export const CHUNK_FAILED_MUSCLE_MAP = "Couldn't load the muscle map.";
export const CHUNK_FAILED_EXERCISE_HISTORY = "Couldn't load the exercise history.";
export const CHUNK_FAILED_GYM_SWITCHER = "Couldn't load the gym switcher.";
export const CHUNK_FAILED_GYM_EQUIPMENT = "Couldn't load the equipment list.";
