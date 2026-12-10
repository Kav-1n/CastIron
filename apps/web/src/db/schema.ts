/**
 * The Dexie schema, version 1 (ARCHITECTURE §5.1). The one declaration every context that opens the database
 * imports (main thread, workers). A shipped version is never edited: a record-shape change goes through `v` and an
 * upcaster (§4.7); a new index goes through a new Dexie version.
 */
import Dexie, { type DBCore, type Middleware, type Table } from 'dexie';
import type {
  CatalogExercise,
  CatalogFood,
  CatalogGtin14,
  Hlc,
  TableName,
  TableRecord,
  UpcFood,
} from '@castiron/core/schema';
import { TABLE_NAMES } from '@castiron/core/schema/base';

export const DB_NAME = 'castiron';
export const DB_VERSION = 1;

/** Indexes of the synced stores, exactly §5.1. Keyed by B1's registry, so a new table fails to compile here. */
export const SYNCED_STORE_INDEXES = {
  diaryEntries: 'id, day, [day+loggedAt], foodKey, group.id',
  customFoods: 'id, barcode',
  recipes: 'id',
  savedMeals: 'id',
  waterLogs: 'id, day',
  dayStatus: 'id, day',
  bodyMetrics: 'id, day, [kind+loggedAt]',
  checkIns: 'id, effectiveFrom',
  targets: 'id',
  settings: 'id',
  workouts: 'id, day, startedAt, status, programId',
  // Sets with a null `completedAt` are not in the compound index (null is not a valid IndexedDB key).
  sets: 'id, workoutId, exerciseId, [exerciseId+completedAt]',
  routines: 'id',
  programs: 'id',
  customExercises: 'id',
  exercisePrefs: 'id, exerciseId',
} as const satisfies Record<TableName, string>;

/** Indexes of the local-only stores (never synced), exactly §5.1. */
export const LOCAL_STORE_INDEXES = {
  outbox: 'id, queuedAt',
  recordSeq: 'id',
  syncState: 'key',
  keys: 'id',
  meta: 'key',
  catalogFoods: 'key',
  catalogExercises: 'id',
  foodCache: 'key, lastUsedAt, gtin',
  photos: 'id, day, takenAt',
  derived: 'key',
  foreign: 'id',
  diagnostics: '++seq, at',
} as const;

export type LocalStoreName = keyof typeof LOCAL_STORE_INDEXES;
export type StoreName = TableName | LocalStoreName;

/** The synced stores, in B1's registry order (§4.9). */
export const SYNCED_TABLES: readonly TableName[] = TABLE_NAMES;
/** The local-only stores. */
export const LOCAL_STORES: readonly LocalStoreName[] = Object.freeze(
  Object.keys(LOCAL_STORE_INDEXES) as LocalStoreName[],
);

// --- Local-only row types ---------------------------------------------------------------------------------------

/** One record with unpushed changes (§5.2). `rev` grows on every local change; `queuedAt` is the first queue time. */
export interface OutboxRow {
  readonly id: string;
  readonly table: TableName;
  readonly rev: number;
  readonly queuedAt: number;
}

/** The server seq this device last saw for a record (§7.2). Written by B4b. */
export interface RecordSeqRow {
  readonly id: string;
  readonly table: TableName;
  readonly seq: number;
}

/** `syncState.identity` (§5.1). Its presence (signed in or signed out keeping data) makes writes enqueue. */
export interface SyncIdentity {
  readonly userId: string;
  readonly username: string;
  readonly dekGen: number;
  readonly deviceName: string;
  readonly signedIn: boolean;
}

/** A `syncState` row. B4b owns every key but `identity`, which the write path reads. */
export interface SyncStateRow {
  readonly key: string;
  readonly value: unknown;
}

/** The stored data-encryption key (§10). Written by B4b. */
export interface KeyRow {
  readonly id: string;
  readonly userId: string;
  readonly dekGen: number;
  readonly key: CryptoKey;
  readonly storedAt: number;
}

/** A `meta` row; the typed accessors are in `meta.ts`. */
export interface MetaRow {
  readonly key: string;
  readonly value: unknown;
}

/** A catalog food row (§11.2): B2's `CatalogFood`, stored as validated from the foods bundle, keyed by `key`. */
export type CatalogFoodRow = CatalogFood;

/** A catalog exercise row (§11.4): B2's `CatalogExercise`, stored as validated, keyed by `id`. */
export type CatalogExerciseRow = CatalogExercise;

/**
 * The food a `foodCache` row holds: a UPC-shard item (B2's `UpcFood`, §11.3), or an Open Food Facts product as B5
 * maps it (B5 owns that shape; core has no OFF schema yet, so it is an open object here).
 */
export type FoodCacheFood = UpcFood | Readonly<Record<string, unknown>>;

/** A food from a UPC shard or Open Food Facts, kept as an LRU of 5,000 by `lastUsedAt` (§5.1). */
export interface FoodCacheRow {
  /** The cache key, for example `upc:<gtin14>` or `off:<gtin14>` (the caller chooses; unique per food). */
  readonly key: string;
  /** The GTIN-14 the food was found by, or null for a food reached another way. */
  readonly gtin: CatalogGtin14 | null;
  readonly food: FoodCacheFood;
  readonly fetchedAt: number;
  readonly lastUsedAt: number;
}

export const PHOTO_POSES = ['front', 'side', 'back', 'other'] as const;
export type PhotoPose = (typeof PHOTO_POSES)[number];

/** A progress photo. Photos never sync (ADR-0004). */
export interface PhotoRow {
  readonly id: string;
  readonly day: string;
  readonly takenAt: number;
  readonly pose: PhotoPose;
  readonly blob: Blob;
  readonly thumb: Blob;
  readonly width: number;
  readonly height: number;
}

/** A cached derived value (§6). */
export interface DerivedRow {
  readonly key: string;
  readonly calcVersion: number;
  /** `meta.tableVersions` of each input table when the value was computed. */
  readonly inputs: Readonly<Record<string, number>>;
  readonly value: unknown;
  readonly computedAt: number;
}

/** A pulled row this client can't read yet (§7.2). Written and retried by B4b. */
export interface ForeignRow {
  readonly id: string;
  readonly seq: number;
  readonly deleted: boolean;
  readonly blob: Uint8Array;
  readonly error: string;
  readonly receivedAt: number;
  readonly appVersion: string;
}

/** One diagnostics line (§17). `seq` is assigned by IndexedDB. */
export interface DiagnosticRow {
  readonly seq?: number;
  readonly at: number;
  readonly level: 'debug' | 'info' | 'warn' | 'error';
  readonly area: string;
  readonly code: string;
  readonly data: Readonly<Record<string, number | boolean | string | null>> | null;
}

/** The current HLC and node id, as stored in `meta` (§4.5). */
export interface ClockState {
  readonly nodeId: string;
  readonly clock: Hlc;
}

type SyncedTables = { readonly [T in TableName]: Table<TableRecord<T>, string> };

interface LocalTables {
  readonly outbox: Table<OutboxRow, string>;
  readonly recordSeq: Table<RecordSeqRow, string>;
  readonly syncState: Table<SyncStateRow, string>;
  readonly keys: Table<KeyRow, string>;
  readonly meta: Table<MetaRow, string>;
  readonly catalogFoods: Table<CatalogFoodRow, string>;
  readonly catalogExercises: Table<CatalogExerciseRow, string>;
  readonly foodCache: Table<FoodCacheRow, string>;
  readonly photos: Table<PhotoRow, string>;
  readonly derived: Table<DerivedRow, string>;
  readonly foreign: Table<ForeignRow, string>;
  readonly diagnostics: Table<DiagnosticRow, number>;
}

/** The typed database. */
export type CastironDb = Dexie & SyncedTables & LocalTables;

/** Every store and its indexes, for `version(1).stores()`. */
export const STORES: Readonly<Record<StoreName, string>> = Object.freeze({
  ...SYNCED_STORE_INDEXES,
  ...LOCAL_STORE_INDEXES,
});

/** The stores the catalog loader rewrites from the shipped bundles (`catalog.ts`). */
const CATALOG_STORES: ReadonlySet<string> = new Set<LocalStoreName>([
  'catalogFoods',
  'catalogExercises',
]);

/**
 * Gives write transactions that touch only catalog stores relaxed durability (PERF-K96c): the browser reports the
 * commit once the rows are written, without waiting for them to be flushed to disk. On Chromium that flush made
 * every chunk of the catalog load cost about 20 ms more, so smaller chunks (shorter waits for a ticked set) would have
 * slowed the load. Only a power loss or OS crash can lose such a commit, and the rows are a copy of the bundles: the
 * `meta.catalog` swap that marks the catalog complete keeps the default durability and commits after them, and a store
 * whose row count no longer matches the manifest reloads on the next load (`catalog.ts`). Every other transaction, so
 * every user write, keeps the default.
 */
export const relaxedCatalogWrites: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'relaxedCatalogWrites',
  create: (down) => ({
    ...down,
    transaction: (stores, mode, options) =>
      mode === 'readwrite' &&
      stores.length > 0 &&
      stores.every((store) => CATALOG_STORES.has(store))
        ? down.transaction(stores, mode, { ...options, durability: 'relaxed' })
        : down.transaction(stores, mode, options),
  }),
};

/**
 * Creates (does not open) a database handle with the version-1 schema. Every context uses this, through
 * `open.ts` on the main thread or directly in a worker that reads.
 */
export function createDb(name: string = DB_NAME): CastironDb {
  const db = new Dexie(name);
  db.version(DB_VERSION).stores(STORES);
  db.use(relaxedCatalogWrites);
  return db as CastironDb;
}

/** The typed table of a synced store, for code generic over the table name. */
export function syncedTable<T extends TableName>(
  db: CastironDb,
  table: T,
): Table<TableRecord<T>, string> {
  return db.table(table);
}
