/**
 * Zod-free values from `common.ts` (B4c). The first render needs some of them (through
 * `@castiron/core/schema/base`), and the zod-free defaults in `defaults.ts` use the others. `common.ts` re-exports
 * every one, so `@castiron/core/schema` is unchanged. Keep this module free of Zod: no value import from `zod.ts`,
 * `common.ts` or a table module (`base.test.ts` and `npm run check:bundle` check it).
 */
import type { RestClass } from './common.ts';

/** Fixed ids of the singleton records (§4.1). */
export const SINGLETON_IDS = {
  settings: '00000000-0000-4000-8000-000000000001',
  targets: '00000000-0000-4000-8000-000000000002',
} as const;

/**
 * Hybrid logical clock `<ms: 13 digits>-<counter: 4 hex>-<nodeId: 16 hex>`, zero-padded and lowercase, so
 * string order is clock order (§4.3). The clock operations live in `core/sync/hlc.ts`.
 */
export const HLC_RE = /^\d{13}-[0-9a-f]{4}-[0-9a-f]{16}$/;

/** Default rest per class in seconds (science.md §11): 3:00, 2:00, 1:30, 1:00. */
export const REST_DEFAULTS_SEC: Readonly<Record<RestClass, number>> = {
  heavyCompound: 180,
  compound: 120,
  isolation: 90,
  highRep: 60,
};

/**
 * Fixed kit an exercise needs beyond its equipment: `rack` is a squat or power rack, stands or safety pins
 * (barbell lifts taken from a rack); `bench` is a flat or adjustable bench; `pullUpBar` is a bar to hang
 * from; `dipBars` are parallel bars.
 *
 * Stored as an enum array in `settings.gyms`, so adding a member is a breaking change for `settings` (older
 * clients can't validate a record that holds it): bump `v` and add an upcaster (§4.7). A new `APPARATUS`
 * member is also a catalog `format` bump (B2b).
 */
export const APPARATUS = ['rack', 'bench', 'pullUpBar', 'dipBars'] as const;

/**
 * Equipment items a gym profile can tick: every `EQUIPMENT` member except `bodyweight`, in `EQUIPMENT` order
 * (bodyweight is always available, so a gym never lists it).
 *
 * Stored as an enum array in `settings.gyms`, so adding a member is a breaking change for `settings` (older
 * clients can't validate a record that holds it): bump `v` and add an upcaster (§4.7). Adding an `EQUIPMENT`
 * member already needs a `customExercises` bump.
 */
export const GYM_EQUIPMENT = [
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'smith',
  'band',
  'other',
] as const;
