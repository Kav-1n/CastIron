import { installK96c } from '../zzK96cTrace.ts';
installK96c();
/**
 * Food search worker (ADR-0006 §2, ARCHITECTURE §11.2, B5a spec "Search worker").
 *
 * MiniSearch 7.2 indexes the bundled USDA generics (`catalogFoods`), the user's custom foods, recipes and saved meals,
 * and the cached remote foods (`foodCache`: UPC-shard items under `upc:` and Open Food Facts products under `off:`).
 * Every read goes through
 * `db/read/*`, so this worker never writes. Index terms and queries both pass through B2's `normalizeSearchText`, so
 * `Crème brûlée`, `creme brulee` and `CREME BRULEE` are the same search.
 *
 * Ranking (`boostDocument`): personal use first (`usageBoost`, 1× for unused foods up to 3×), then the ADR-0006 source
 * tier (Foundation/SR 1.5×, FNDDS 1.2×, branded 1.0×; the user's own foods, recipes and meals rank with the best
 * tier). Field boosts: name 3, aliases 2, brand 1.5, category 0.5; fuzzy 0.2 plus prefix. An exact name match gets a
 * further 1.5× so `apple` lists "Apple" before "Apple pie" and before a fuzzy "Maple".
 *
 * The index updates incrementally: a `castiron-data` message for one table re-reads only that table and adds,
 * replaces or discards the documents whose `hlc` (synced tables) or searchable text (catalog) changed.
 *
 * `FoodSearchEngine` is exported for unit tests and the Chromium perf entry. `Comlink.expose` runs only when this
 * module is the top level of a dedicated worker.
 */
import * as Comlink from 'comlink';
import MiniSearch from 'minisearch';
import {
  catalogLoggable,
  customLoggable,
  recipeLoggable,
  upcLoggable,
  usageBoost,
  type FoodUsageMap,
  type LoggableFood,
} from '@castiron/core/nutrition';
import type { CatalogFood, TableRecord, UpcFood } from '@castiron/core/schema';
import { normalizeSearchText, tokenizeSearchText } from '@castiron/core/text';
import { listCatalogFoods } from '@/db/read/catalog';
import { listCustomFoods, listFoodCache, listRecipes, listSavedMeals } from '@/db/read/foods';
import { subscribeData } from '@/lib/broadcast';

type CustomFoodRecord = TableRecord<'customFoods'>;
type RecipeRecord = TableRecord<'recipes'>;
type SavedMealRecord = TableRecord<'savedMeals'>;

/** Max time an exposed worker query waits for in-flight catalog re-reads before answering from memory (R2F minor-1). */
export const CATALOG_SYNC_WAIT_MS = 4_000;

/** The kinds of searchable item. `cached` is a UPC-shard or Open Food Facts food from `foodCache`. */
export const SEARCH_KINDS = ['catalog', 'custom', 'recipe', 'meal', 'cached'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

/** A food the user can log with the serving picker. */
export interface FoodHit {
  readonly kind: Exclude<SearchKind, 'meal'>;
  /** The food key (`usda:…`, `custom:…`, `recipe:…`, `upc:…`, `off:…`). */
  readonly id: string;
  readonly food: LoggableFood;
  /** The catalog category, or the custom food's category, or null. */
  readonly category: string | null;
  readonly score: number;
}

/** A saved meal: logging it adds every item as one group. */
export interface MealHit {
  readonly kind: 'meal';
  /** `meal:<id>`. */
  readonly id: string;
  readonly meal: {
    readonly id: string;
    readonly name: string;
    readonly items: SavedMealRecord['items'];
    readonly sectionHint: string | null;
  };
  readonly score: number;
}

export type SearchHit = FoodHit | MealHit;

export interface SearchOptions {
  /** Most hits to return (default 50, at most 200). */
  readonly limit?: number;
  /** Only these kinds (default: every kind). */
  readonly kinds?: readonly SearchKind[];
}

export interface SearchResult {
  /** The query as given, so a client can drop answers to stale queries. */
  readonly query: string;
  readonly hits: SearchHit[];
  /** Matches before the limit was applied. */
  readonly total: number;
}

/** The reads the engine needs. The worker passes `db/read/*`; tests and the perf entry pass in-memory data. */
export interface SearchSource {
  listCatalogFoods(): Promise<readonly CatalogFood[]>;
  listCustomFoods(): Promise<readonly CustomFoodRecord[]>;
  listRecipes(): Promise<readonly RecipeRecord[]>;
  listSavedMeals(): Promise<readonly SavedMealRecord[]>;
  /** Every `foodCache` row (at most the 5,000-row LRU). */
  listFoodCache(): Promise<readonly { readonly key: string; readonly food: unknown }[]>;
}

/** The comlink API the client sees. */
export interface SearchApi {
  init(): Promise<number>;
  refresh(tables: readonly string[]): Promise<void>;
  setUsage(usage: FoodUsageMap): Promise<void>;
  search(query: string, options?: SearchOptions): Promise<SearchResult>;
  matchLines(queries: readonly string[]): Promise<(FoodHit | null)[]>;
  size(): number;
}

interface IndexDoc {
  readonly id: string;
  readonly name: string;
  readonly aliases: string;
  readonly brand: string;
  readonly category: string;
}

type Payload =
  | { readonly kind: 'catalog'; readonly row: CatalogFood }
  | { readonly kind: 'custom'; readonly row: CustomFoodRecord }
  | { readonly kind: 'recipe'; readonly row: RecipeRecord; readonly food: LoggableFood }
  | { readonly kind: 'meal'; readonly row: SavedMealRecord }
  | { readonly kind: 'cached'; readonly food: LoggableFood };

interface Entry {
  readonly doc: IndexDoc;
  readonly payload: Payload;
  /** Changes whenever the record changes: the `hlc` for synced rows, the searchable text otherwise. */
  readonly version: string;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const MAX_QUERY_LENGTH = 200;
const EXACT_NAME_BONUS = 1.5;
const OWN_TIER = 1.5;
const TIER: Readonly<Record<string, number>> = { foundation: 1.5, sr: 1.5, fndds: 1.2 };
const BRANDED_TIER = 1.0;

const FIELD_BOOST = { name: 3, aliases: 2, brand: 1.5, category: 0.5 } as const;

function tokenize(text: string): string[] {
  return tokenizeSearchText(text);
}

function docVersion(doc: IndexDoc): string {
  return `${doc.name}\u0000${doc.aliases}\u0000${doc.brand}\u0000${doc.category}`;
}

function catalogEntry(row: CatalogFood): Entry {
  const doc: IndexDoc = {
    id: row.key,
    name: row.name,
    aliases: row.aliases.join('\n'),
    brand: '',
    category: row.category ?? '',
  };
  return { doc, payload: { kind: 'catalog', row }, version: docVersion(doc) };
}

function customEntry(row: CustomFoodRecord): Entry {
  const doc: IndexDoc = {
    id: `custom:${row.id}`,
    name: row.name,
    aliases: '',
    brand: row.brand ?? '',
    category: row.category,
  };
  return { doc, payload: { kind: 'custom', row }, version: row.hlc };
}

function recipeEntry(row: RecipeRecord): Entry | null {
  const food = recipeLoggable(row);
  if (!food) return null;
  const doc: IndexDoc = { id: food.foodKey, name: row.name, aliases: '', brand: '', category: '' };
  return { doc, payload: { kind: 'recipe', row, food }, version: row.hlc };
}

function mealEntry(row: SavedMealRecord): Entry {
  const doc: IndexDoc = {
    id: `meal:${row.id}`,
    name: row.name,
    aliases: row.items.map((item) => item.name).join('\n'),
    brand: '',
    category: '',
  };
  return { doc, payload: { kind: 'meal', row }, version: row.hlc };
}

function cachedEntry(food: LoggableFood): Entry {
  const doc: IndexDoc = {
    id: food.foodKey,
    name: food.name,
    aliases: '',
    brand: food.brand ?? '',
    category: '',
  };
  return {
    doc,
    payload: { kind: 'cached', food },
    version: `${docVersion(doc)}\u0000${JSON.stringify(food.per)}`,
  };
}

function isUpcFood(value: unknown): value is UpcFood {
  if (typeof value !== 'object' || value === null) return false;
  const food = value as { name?: unknown; basis?: unknown; nutrients?: unknown };
  return (
    typeof food.name === 'string' &&
    (food.basis === 'g' || food.basis === 'ml') &&
    typeof food.nutrients === 'object'
  );
}

type Nutrients = LoggableFood['per']['nutrients'];

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/** The finite, non-negative nutrient amounts of an untrusted object; others are dropped, never read as 0. */
function cleanNutrients(value: unknown): Nutrients | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const nutrients: Record<string, number> = {};
  for (const [key, amount] of Object.entries(value)) {
    if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0)
      nutrients[key] = amount;
  }
  return nutrients;
}

function cleanPortions(value: unknown): LoggableFood['portions'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const portion = item as { label?: unknown; amount?: unknown };
    const label = textOrNull(portion.label);
    return label !== null && isAmount(portion.amount) ? [{ label, amount: portion.amount }] : [];
  });
}

/**
 * The loggable food behind a `foodCache` row, or null for a row this version can't read (it is skipped, never
 * fatal). The cache is written by other features, so the row is untrusted:
 * - `upc:<gtin14>` holds a UPC-shard item (`UpcFood`, §11.3).
 * - `off:<gtin14>` holds an Open Food Facts product as B5b-1 maps it: either the same per-100 shape as a UPC item
 *   (`name`, `brand`, `basis`, `nutrients`, `servingSize`, `servingUnit`, `household`) or a `LoggableFood`-like
 *   object (`name`, `brand`, `per`, `portions`, `gPerMl`).
 */
export function cachedLoggable(key: string, food: unknown): LoggableFood | null {
  const prefix = key.startsWith('upc:') ? 'upc:' : key.startsWith('off:') ? 'off:' : null;
  if (prefix === null || typeof food !== 'object' || food === null) return null;
  const value = food as Record<string, unknown>;
  const name = textOrNull(value['name']);
  if (name === null) return null;
  const identity = {
    foodKey: key,
    source: prefix === 'upc:' ? ('usdaBranded' as const) : ('off' as const),
    name,
    brand: textOrNull(value['brand']),
  };
  if (isUpcFood(food)) {
    const nutrients = cleanNutrients(food.nutrients);
    if (nutrients === null) return null;
    const servingUnit =
      food.servingUnit === 'g' || food.servingUnit === 'ml' ? food.servingUnit : null;
    const servingSize = isAmount(food.servingSize) ? food.servingSize : null;
    const upc = upcLoggable(key.slice(prefix.length), {
      ...food,
      nutrients,
      servingSize: servingUnit === null ? null : servingSize,
      servingUnit: servingSize === null ? null : servingUnit,
      household: textOrNull(food.household),
    });
    return { ...upc, ...identity };
  }
  const perValue: unknown = value['per'];
  if (typeof perValue !== 'object' || perValue === null) return null;
  const per = perValue as { amount?: unknown; unit?: unknown; nutrients?: unknown };
  if (!isAmount(per.amount)) return null;
  if (per.unit !== 'g' && per.unit !== 'ml' && per.unit !== 'serving') return null;
  const nutrients = cleanNutrients(per.nutrients);
  if (nutrients === null) return null;
  return {
    ...identity,
    per: { amount: per.amount, unit: per.unit, nutrients },
    portions: cleanPortions(value['portions']),
    gPerMl: isAmount(value['gPerMl']) ? value['gPerMl'] : null,
  };
}

function kindOfKey(id: string): SearchKind {
  if (id.startsWith('usda:')) return 'catalog';
  if (id.startsWith('custom:')) return 'custom';
  if (id.startsWith('recipe:')) return 'recipe';
  if (id.startsWith('meal:')) return 'meal';
  return 'cached';
}

/** The in-memory food index. One instance per worker. */
export class FoodSearchEngine {
  private readonly source: SearchSource;
  private readonly entries = new Map<string, Entry>();
  private usage: FoodUsageMap = {};
  private index: MiniSearch<IndexDoc>;
  private initialized: Promise<number> | null = null;

  constructor(source: SearchSource) {
    this.source = source;
    this.index = this.createIndex();
  }

  private createIndex(): MiniSearch<IndexDoc> {
    return new MiniSearch<IndexDoc>({
      idField: 'id',
      fields: ['name', 'aliases', 'brand', 'category'],
      storeFields: [],
      tokenize,
      processTerm: (term) => (term.length > 0 ? term : null),
      searchOptions: {
        boost: FIELD_BOOST,
        fuzzy: 0.2,
        prefix: true,
        boostDocument: (id) => this.documentBoost(String(id)),
      },
    });
  }

  /** The source tier times the personal-use boost for one document. */
  private documentBoost(id: string): number {
    const entry = this.entries.get(id);
    if (!entry) return 1;
    return this.tierOf(entry) * usageBoost(this.usage[id]);
  }

  private tierOf(entry: Entry): number {
    switch (entry.payload.kind) {
      case 'catalog':
        return TIER[entry.payload.row.source] ?? BRANDED_TIER;
      case 'cached':
        return BRANDED_TIER;
      default:
        return OWN_TIER;
    }
  }

  /** Loads every table and builds the index once. Safe to call repeatedly; resolves to the document count. */
  init(): Promise<number> {
    this.initialized ??= this.rebuildAll();
    return this.initialized;
  }

  private async rebuildAll(): Promise<number> {
    await Promise.all([
      this.syncCatalog(),
      this.syncCustomFoods(),
      this.syncRecipes(),
      this.syncSavedMeals(),
      this.syncCached(),
    ]);
    return this.entries.size;
  }

  private readonly pendingCatalogSyncs = new Set<Promise<void>>();
  private readonly catalogSyncByRun = new WeakMap<Promise<void>, Promise<void>>();
  private catalogSyncStarted = 0;
  private catalogSyncApplied = 0;

  /**
   * Waits until every in-flight catalog refresh triggered on this engine (including `castiron-data` messages) has
   * settled, bounded by `timeoutMs` so a hung IndexedDB read (for example after an iOS background resume) falls back
   * to the current in-memory index instead of blocking queries for the life of the tab (K65 n-5, R2F minor-1).
   * Evicts timed-out syncs so subsequent queries do not stall again; if a slow read finishes later without being
   * superseded by a newer catalog sync its `apply` still updates the index, while older out-of-order reads are dropped
   * (R2F2 nit-1). Never rejects.
   */
  async waitForCatalogSync(timeoutMs: number = CATALOG_SYNC_WAIT_MS): Promise<void> {
    if (this.pendingCatalogSyncs.size === 0) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => {
        resolve('timeout');
      }, timeoutMs);
    });
    try {
      while (this.pendingCatalogSyncs.size > 0) {
        const current = [...this.pendingCatalogSyncs];
        const outcome = await Promise.race([
          Promise.all(current).then(() => 'done' as const),
          deadline,
        ]);
        if (outcome === 'timeout') {
          for (const pending of current) this.pendingCatalogSyncs.delete(pending);
          return;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Bounds a catalog refresh promise returned by {@link refresh} for the exposed worker API: if the IndexedDB read
   * hangs past `timeoutMs`, evicts its tracked sync entry and rejects so the main-thread client resolves `false`
   * without setting `failed` and subsequent queries do not double-wait in `waitForCatalogSync` (R2F2 minor-1).
   */
  boundCatalogRefresh(run: Promise<void>, timeoutMs: number = CATALOG_SYNC_WAIT_MS): Promise<void> {
    const settled = this.catalogSyncByRun.get(run);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        if (settled !== undefined) this.pendingCatalogSyncs.delete(settled);
        reject(new Error('Catalog refresh timed out'));
      }, timeoutMs);
    });
    return Promise.race([run, timeout]).finally(() => {
      clearTimeout(timer);
    });
  }

  /** Re-reads only the tables named in a `castiron-data` message. Unknown tables are ignored. */
  refresh(tables: readonly string[]): Promise<void> {
    if (!this.initialized) return Promise.resolve();
    const run = this.runRefresh(tables);
    if (tables.includes('catalogFoods')) {
      const settled = run.catch(() => undefined);
      this.catalogSyncByRun.set(run, settled);
      this.pendingCatalogSyncs.add(settled);
      void settled.finally(() => {
        this.pendingCatalogSyncs.delete(settled);
      });
    }
    return run;
  }

  private async runRefresh(tables: readonly string[]): Promise<void> {
    await this.initialized;
    const work: Promise<void>[] = [];
    for (const table of new Set(tables)) {
      if (table === 'catalogFoods') work.push(this.syncCatalog());
      else if (table === 'customFoods') work.push(this.syncCustomFoods());
      else if (table === 'recipes') work.push(this.syncRecipes());
      else if (table === 'savedMeals') work.push(this.syncSavedMeals());
      else if (table === 'foodCache') work.push(this.syncCached());
    }
    await Promise.all(work);
  }

  /** Replaces the usage map: the recency and frequency boosts apply from the next search. */
  setUsage(usage: FoodUsageMap): Promise<void> {
    this.usage = usage;
    return Promise.resolve();
  }

  /** Number of indexed documents. */
  size(): number {
    return this.entries.size;
  }

  /** Brings the documents of one kind in line with `next`, touching only what changed. */
  private apply(kind: SearchKind, next: readonly Entry[]): void {
    const keep = new Set<string>();
    for (const entry of next) {
      keep.add(entry.doc.id);
      const current = this.entries.get(entry.doc.id);
      if (current && current.version === entry.version) {
        // Same searchable text: keep the indexed document and refresh the payload (nutrients may have changed).
        this.entries.set(entry.doc.id, { ...entry, doc: current.doc });
        continue;
      }
      if (current) this.index.discard(entry.doc.id);
      this.index.add(entry.doc);
      this.entries.set(entry.doc.id, entry);
    }
    for (const [id, entry] of this.entries) {
      if (entry.payload.kind === kind && !keep.has(id)) {
        this.index.discard(id);
        this.entries.delete(id);
      }
    }
  }

  private async syncCatalog(): Promise<void> {
    const gen = (this.catalogSyncStarted += 1);
    const rows = await this.source.listCatalogFoods();
    // Drop a late, older snapshot if a newer catalog sync already applied (R2F2 nit-1).
    if (gen < this.catalogSyncApplied) return;
    this.catalogSyncApplied = gen;
    this.apply('catalog', rows.map(catalogEntry));
  }

  private async syncCustomFoods(): Promise<void> {
    const rows = await this.source.listCustomFoods();
    this.apply('custom', rows.filter((row) => !row.archived).map(customEntry));
  }

  private async syncRecipes(): Promise<void> {
    const rows = await this.source.listRecipes();
    const next: Entry[] = [];
    for (const row of rows) {
      if (row.archived) continue;
      const entry = recipeEntry(row);
      if (entry) next.push(entry);
    }
    this.apply('recipe', next);
  }

  private async syncSavedMeals(): Promise<void> {
    const rows = await this.source.listSavedMeals();
    this.apply('meal', rows.filter((row) => !row.archived && row.items.length > 0).map(mealEntry));
  }

  /**
   * Every readable `foodCache` row, straight from the cache: a food cached before it was ever logged is searchable,
   * and a row that was deleted or cleared (`tables: ['foodCache']`) leaves the index rather than coming back from a
   * past diary entry. The cache keeps no expiry (it is an LRU), so every row present is current.
   */
  private async syncCached(): Promise<void> {
    const rows = await this.source.listFoodCache().catch(() => null);
    // A failed read keeps what is indexed; the next `foodCache` message tries again.
    if (rows === null) return;
    const next: Entry[] = [];
    for (const row of rows) {
      const food = cachedLoggable(row.key, row.food);
      if (food) next.push(cachedEntry(food));
    }
    this.apply('cached', next);
  }

  private hitFor(id: string, score: number): SearchHit | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    const payload = entry.payload;
    switch (payload.kind) {
      case 'catalog':
        return {
          kind: 'catalog',
          id,
          food: catalogLoggable(payload.row),
          category: payload.row.category,
          score,
        };
      case 'custom':
        return {
          kind: 'custom',
          id,
          food: customLoggable(payload.row),
          category: payload.row.category.length > 0 ? payload.row.category : null,
          score,
        };
      case 'recipe':
        return { kind: 'recipe', id, food: payload.food, category: null, score };
      case 'cached':
        return { kind: 'cached', id, food: payload.food, category: null, score };
      case 'meal':
        return {
          kind: 'meal',
          id,
          meal: {
            id: payload.row.id,
            name: payload.row.name,
            items: payload.row.items,
            sectionHint: payload.row.sectionHint,
          },
          score,
        };
    }
  }

  /** Ranked hits for `query`. An empty or symbol-only query returns no hits. */
  search(query: string, options: SearchOptions = {}): SearchResult {
    const normalized = normalizeSearchText(query.slice(0, MAX_QUERY_LENGTH));
    if (normalized.length === 0) return { query, hits: [], total: 0 };
    const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(options.limit ?? DEFAULT_LIMIT)));
    const kinds = options.kinds ? new Set<SearchKind>(options.kinds) : null;
    const filterOption = kinds
      ? { filter: (result: { id: unknown }) => kinds.has(kindOfKey(String(result.id))) }
      : {};

    let results = this.index.search(normalized, { combineWith: 'AND', ...filterOption });
    if (results.length === 0) {
      results = this.index.search(normalized, { combineWith: 'OR', ...filterOption });
    }

    const ranked = results.map((result) => {
      const id = String(result.id);
      const entry = this.entries.get(id);
      const exact = entry !== undefined && normalizeSearchText(entry.doc.name) === normalized;
      return {
        id,
        score: exact ? result.score * EXACT_NAME_BONUS : result.score,
        name: entry?.doc.name ?? '',
      };
    });
    ranked.sort(
      (a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name),
    );

    const hits: SearchHit[] = [];
    for (const item of ranked) {
      if (hits.length >= limit) break;
      const hit = this.hitFor(item.id, item.score);
      if (hit) hits.push(hit);
    }
    return { query, hits, total: ranked.length };
  }

  /** The best loggable food for each line of a multi-add (saved meals excluded), or null when nothing matches. */
  matchLines(queries: readonly string[]): (FoodHit | null)[] {
    return queries.map((query) => {
      const result = this.search(query, {
        limit: 1,
        kinds: ['catalog', 'custom', 'recipe', 'cached'],
      });
      const hit = result.hits[0];
      return hit && hit.kind !== 'meal' ? hit : null;
    });
  }
}

/** The worker's reads: `db/read/*` only (ESLint enforces this for `workers/**`). */
export function dbSearchSource(): SearchSource {
  return {
    listCatalogFoods: () => listCatalogFoods(),
    listCustomFoods: () => listCustomFoods(),
    listRecipes: () => listRecipes(),
    listSavedMeals: () => listSavedMeals(),
    listFoodCache: () => listFoodCache(),
  };
}

/** Builds the comlink API around an engine (exported so tests can exercise the exposed surface). */
export function createSearchApi(engine: FoodSearchEngine): SearchApi {
  return {
    init: () => engine.init(),
    refresh: (tables) => {
      const run = engine.refresh(tables);
      return tables.includes('catalogFoods') ? engine.boundCatalogRefresh(run) : run;
    },
    setUsage: (usage) => engine.setUsage(usage),
    search: async (query, options) => {
      await engine.waitForCatalogSync();
      return engine.search(query, options);
    },
    matchLines: async (queries) => {
      await engine.waitForCatalogSync();
      return engine.matchLines(queries);
    },
    size: () => engine.size(),
  };
}

function isDedicatedWorkerScope(): boolean {
  const scope = globalThis as {
    WorkerGlobalScope?: unknown;
    importScripts?: unknown;
    document?: unknown;
  };
  return (
    typeof scope.WorkerGlobalScope === 'function' &&
    typeof scope.importScripts === 'function' &&
    scope.document === undefined
  );
}

if (isDedicatedWorkerScope()) {
  const engine = new FoodSearchEngine(dbSearchSource());
  subscribeData((message) => {
    void engine.refresh(message.tables).catch(() => undefined);
  });
  Comlink.expose(createSearchApi(engine));
}
