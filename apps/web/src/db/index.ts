/**
 * The web data layer's only public entry (ARCHITECTURE §5, §6). Feature code imports from `@/db`, never from the
 * files behind it. Workers import only `db/read/*` and `db/keys.ts` (§2.1).
 *
 * - Schema and handle: `getDb`, `openDb`, the store lists and row types.
 * - Writes (§5.2): `put`, `remove`/`restore` (Undo), `putMany`, `upsertByKey`, `putMerged`/`putMergedMany`.
 * - Reads: generic tombstone-filtering reads and their `useLiveQuery` hooks, settings/targets with defaults, day
 *   targets, foods, `meta`.
 * - Local-only stores (never synced): photos, diagnostics, the food cache.
 * - The catalog (§11): lazy loader entry points, status hook and read helpers.
 * - Derived caches (§6): `getDerived`/`useDerived`, and `nutritionDaily`.
 * - Housekeeping (§5.4), export/import and CSV (§5.5), account data helpers (§5.3), the boot snapshot.
 */

// Schema, handle and events
export {
  DB_NAME,
  DB_VERSION,
  LOCAL_STORES,
  SYNCED_TABLES,
  type CastironDb,
  type CatalogExerciseRow,
  type CatalogFoodRow,
  type DerivedRow,
  type DiagnosticRow,
  type FoodCacheFood,
  type FoodCacheRow,
  type ForeignRow,
  type KeyRow,
  type LocalStoreName,
  type OutboxRow,
  type PhotoPose,
  type PhotoRow,
  type RecordSeqRow,
  type StoreName,
  type SyncIdentity,
  type SyncStateRow,
  PHOTO_POSES,
} from './schema.ts';
export {
  closeDb,
  ensureMeta,
  getDb,
  lastDbEvent,
  onDbEvent,
  openDb,
  type DbEvent,
} from './open.ts';

// meta (§5.1)
export {
  afterCommit,
  bumpLocalStores,
  bumpTableVersions,
  DISMISSED_ORDERS_PREFIX,
  dismissedOrdersMetaKey,
  getMeta,
  getTableVersions,
  setMeta,
  type CatalogMeta,
  type DismissedOrdersKey,
  type DismissedOrdersMap,
  type MetaKey,
  type MetaValues,
  type RestTimerMeta,
} from './meta.ts';

// Write path (§5.2)
export {
  isReadOnlyRecord,
  put,
  putMany,
  putMerged,
  putMergedMany,
  remove,
  restore,
  upsertByKey,
  WriteValidationError,
  type LogicalKeyTable,
  type PutInput,
  type PutMergedManyOptions,
  type PutMergedManyResult,
  type PutMergedResult,
  type RemovedRef,
  type WriteOp,
} from './write.ts';

// Reads
export {
  countLive,
  getRecord,
  getRecords,
  listAll,
  listAllPaged,
  listByDay,
  listByDayRange,
  listByIndex,
  liveRecord,
  type DayIndexedTable,
  type IndexRange,
  type ListOptions,
} from './read/records.ts';
export {
  defaultSettings,
  defaultTargets,
  getSettings,
  getTargets,
  type SettingsValue,
  type TargetsValue,
} from './read/settings.ts';
export {
  findCustomFoodsByBarcode,
  getCustomFood,
  getRecipe,
  getSavedMeal,
  listCustomFoods,
  listRecipes,
  listSavedMeals,
  type CustomFood,
  type Recipe,
  type SavedMeal,
} from './read/foods.ts';
export { getFoodCache, getFoodCacheByGtin } from './read/foods.ts';
export {
  countCatalogExercises,
  countCatalogFoods,
  getCatalogExercise,
  getCatalogExercises,
  getCatalogFood,
  getCatalogFoods,
  listCatalogExercises,
  listCatalogFoods,
} from './read/catalog.ts';
export {
  catalogVersionKey,
  listCatalogExercisesShared,
  readCatalogExerciseList,
  useCatalogExercises,
} from './catalogExerciseList.ts';
export { listAllVersioned, VERSIONED_READ_TTL_MS } from './versionedRead.ts';
export {
  getDayTargets,
  getTargetsRange,
  TARGETS_RANGE_MAX_DAYS,
  useDayTargets,
  type DayTargets,
} from './targets.ts';
export {
  useByDay,
  useByDayRange,
  useByIndex,
  useMeta,
  usePhotos,
  useRecord,
  useSettings,
  useSettingsRead,
  useTargets,
  useTargetsRead,
} from './hooks.ts';
export { useDbEvent } from './dbEvents.ts';
export { DbEventBanner, type DbEventBannerProps } from './DbEventBanner.tsx';

// Local-only stores
export {
  deletePhoto,
  getPhoto,
  isQuotaError,
  listPhotos,
  photoCount,
  putPhoto,
  restorePhoto,
  StorageFullError,
  type ListPhotosOptions,
} from './photos.ts';
export {
  clearFoodCache,
  deleteFoodCache,
  putFoodCache,
  touchFoodCache,
  type FoodCacheInput,
  type FoodCacheWriteOptions,
} from './foodCache.ts';
export {
  clearDiagnostics,
  DIAGNOSTICS_MAX,
  flushDiagnostics,
  readDiagnostics,
  type ReadDiagnosticsOptions,
} from './diagnostics.ts';

// Derived caches (§6)
export {
  clearDerived,
  getDerived,
  useDerived,
  type DerivedCompute,
  type DerivedState,
  type UseDerivedOptions,
} from './derived.ts';
export {
  calcVersion as NUTRITION_DAILY_CALC_VERSION,
  getNutritionDaily,
  NUTRITION_DAILY_INPUTS,
  NUTRITION_DAILY_MAX_DAYS,
  useNutritionDaily,
  type NutrientSum,
  type NutritionDay,
  type NutritionDayCompleteness,
} from './derived/nutritionDaily.ts';

// Catalog (§3.2, §11): the loader itself loads lazily (`catalog.ts`), behind these entry points.
export {
  catalogStatusOf,
  getCatalogLoadState,
  loadCatalog,
  reloadCatalog,
  useCatalogStatus,
  type CatalogLoadOptions,
  type CatalogLoadResult,
  type CatalogLoadState,
  type CatalogStatus,
  type CatalogStatusValue,
} from './catalogStatus.ts';

// Housekeeping (§5.4)
export {
  FOOD_CACHE_MAX,
  retryForeign,
  runHousekeeping,
  setForeignRetry,
  TOMBSTONE_TTL_DAYS,
  type ForeignRetry,
  type HousekeepingOptions,
  type HousekeepingResult,
} from './housekeeping.ts';

// Export and import (§5.5)
export {
  exportCsv,
  exportData,
  importData,
  IMPORT_ID_IN_FILE_TABLES,
  IMPORT_ID_IN_LOCAL_TABLE,
  type CsvKind,
  type CsvResult,
  type ExportFile,
  type ExportResult,
  type ImportErrorCode,
  type ImportFailure,
  type ImportReport,
} from './transfer.ts';

// Account data (§5.3)
export {
  clearOutbox,
  deleteDatabase,
  enqueueAllSynced,
  wipeSyncedStores,
  type EnqueueAllOptions,
  type WipeOptions,
} from './account.ts';

// Boot snapshot (S1) and boot-only steps (`app/boot.ts`)
export { fillBootSnapshot, getBootSnapshot, type BootSnapshot } from './bootSnapshot.ts';
export { registerDiagnosticsSink } from './diagnostics.ts';
