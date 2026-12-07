/**
 * `@castiron/core/schema/base`: the zod-free part of `@castiron/core/schema` (B4c). The first render imports
 * values from here, so neither Zod nor a table schema lands in the initial bundle (`npm run check:bundle` fails if
 * one does). Every value here is also exported, under the same name, by `@castiron/core/schema`. Validation
 * (`parseRecord`, the table schemas) stays in the full barrel; load it lazily.
 *
 * Keep this module and the modules it re-exports free of Zod: value imports only from `values.ts`,
 * `tableNames.ts` and `defaults.ts` (`base.test.ts` checks it).
 */
export { APPARATUS, GYM_EQUIPMENT, HLC_RE, REST_DEFAULTS_SEC, SINGLETON_IDS } from './values.ts';
export { TABLE_NAMES } from './tableNames.ts';
export {
  DEFAULT_BAR_ID,
  DEFAULT_GYM_ID,
  DEFAULT_SECTION_IDS,
  SETTINGS_DEFAULTS,
  TARGETS_DEFAULTS,
  applyDefaultsFrom,
  deepFreeze,
} from './defaults.ts';
export type { TableFields, TableName, TableRecord } from './registry.ts';
