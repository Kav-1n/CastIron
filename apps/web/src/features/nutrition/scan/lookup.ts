/**
 * The three-tier barcode lookup (B5b-1 deliverable 4; ADR-0006 §§3 and 5): local foods and the lookup cache, then the
 * bundled USDA Branded shards, then Open Food Facts when the user has agreed to it.
 *
 * `runLookup` never throws: every outcome is a {@link ScanLookup} the scanner shows. Tier 3 only runs when `offGate` is
 * `'go'` (the setting is `'allow'`, or the user just picked Look up once / Always allow); with `'ask'` the lookup stops
 * at `needConsent` and with `'never'` at `notFound` (`denied`), both with no network request to Open Food Facts.
 */
import {
  customLoggable,
  shardKey,
  shouldCheckLabel,
  scanCodeClass,
  upcLoggable,
  type BarcodeFormat,
  type LoggableFood,
  type ScanCodeClass,
} from '@castiron/core/nutrition';
import type { UpcFood } from '@castiron/core/schema';
import {
  findCustomFoodsByBarcode,
  getDb,
  getFoodCacheByGtin,
  getMeta,
  putFoodCache,
  touchFoodCache,
  type FoodCacheRow,
} from '@/db';
import { errorCode, log } from '@/lib/log';
import { lookupOffProduct, OffError, type OffDeps } from '../off/api';
import { offKey, offLoggable, type OffFood } from '../off/map';

export const MANIFEST_URL = '/data/manifest.json';

export type FoundTier = 'custom' | 'cache' | 'upc' | 'off';

export interface FoundFood {
  readonly kind: 'found';
  readonly tier: FoundTier;
  readonly gtin14: string;
  readonly food: LoggableFood;
  /** True when the label's numbers look implausible (an energy ceiling, or macros that don't add up). */
  readonly checkLabel: boolean;
  /** A USDA item flagged discontinued. */
  readonly discontinued: boolean;
}

export type ScanLookup =
  | FoundFood
  | { readonly kind: 'codeClass'; readonly gtin14: string; readonly codeClass: ScanCodeClass }
  | { readonly kind: 'needConsent'; readonly gtin14: string }
  | { readonly kind: 'notFound'; readonly gtin14: string; readonly denied: boolean }
  | { readonly kind: 'offline'; readonly gtin14: string }
  | { readonly kind: 'offFailed'; readonly gtin14: string }
  | { readonly kind: 'waiting'; readonly gtin14: string }
  | { readonly kind: 'unavailable'; readonly gtin14: string };

export interface LookupDeps {
  readonly fetch?: typeof fetch;
  readonly signal?: AbortSignal;
  readonly off?: OffDeps;
}

export type OffGate = 'go' | 'ask' | 'never';

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** The finite, non-negative nutrient amounts of an untrusted object; others are dropped, never read as 0. */
function cleanNutrients(value: unknown): Record<string, number> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const nutrients: Record<string, number> = {};
  for (const [key, amount] of Object.entries(value)) {
    if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0)
      nutrients[key] = amount;
  }
  return nutrients;
}

/**
 * The loggable food behind a `foodCache` row (`upc:` = a USDA shard item, `off:` = an Open Food Facts product as the
 * mapper stores it), or null for a row this version can't read. The row is untrusted: the cache is shared and synced
 * across versions, so every field is checked.
 */
export function loggableFromCacheRow(row: Pick<FoodCacheRow, 'key' | 'food'>): LoggableFood | null {
  const isUpc = row.key.startsWith('upc:');
  if (!isUpc && !row.key.startsWith('off:')) return null;
  const gtin14 = row.key.slice(4);
  const value: unknown = row.food;
  if (typeof value !== 'object' || value === null) return null;
  const food = value as Record<string, unknown>;
  const name = textOrNull(food['name']);
  const nutrients = cleanNutrients(food['nutrients']);
  const basis = food['basis'];
  if (name === null || nutrients === null || (basis !== 'g' && basis !== 'ml')) return null;
  if (nutrients['energyKcal'] === undefined) return null;
  const servingUnit =
    food['servingUnit'] === 'g' || food['servingUnit'] === 'ml' ? food['servingUnit'] : null;
  const servingSize = isAmount(food['servingSize']) ? food['servingSize'] : null;
  const offFood: OffFood = {
    name,
    brand: textOrNull(food['brand']),
    basis,
    nutrients: nutrients,
    servingSize: servingUnit === null ? null : servingSize,
    servingUnit: servingSize === null ? null : servingUnit,
    household: textOrNull(food['household']),
  };
  return isUpc
    ? upcLoggable(gtin14, {
        ...offFood,
        discontinued: food['discontinued'] === true,
        fdcId: 1,
      })
    : offLoggable(gtin14, offFood);
}

function found(
  tier: FoundTier,
  gtin14: string,
  food: LoggableFood,
  extra: { readonly discontinued?: boolean } = {},
): FoundFood {
  return {
    kind: 'found',
    tier,
    gtin14,
    food,
    checkLabel: tier === 'custom' ? false : shouldCheckLabel(food.per),
    discontinued: extra.discontinued ?? false,
  };
}

/** Tier 1: a live custom food with this barcode, else a cached USDA or Open Food Facts food. Local only. */
export async function lookupLocal(gtin14: string): Promise<FoundFood | null> {
  const custom = (await findCustomFoodsByBarcode(gtin14)).find((food) => !food.archived);
  if (custom) return found('custom', gtin14, customLoggable(custom));
  const row = await getFoodCacheByGtin(gtin14);
  if (!row) return null;
  const food = loggableFromCacheRow(row);
  if (food === null) return null;
  // The "last used" touch is bookkeeping: a failure there never hides a food the user can already see.
  touchFoodCache(row.key).catch((error: unknown) => {
    log('warn', 'nutrition', 'scan.cacheTouchFailed', { error: errorCode(error) });
  });
  return found('cache', gtin14, food, { discontinued: row.food['discontinued'] === true });
}

/** The manifest read: the shard folder, null when the manifest is bad or answers with an error, the no-connection marker on a network failure. */
const NO_CONNECTION: unique symbol = Symbol('no connection');
type ManifestBase = string | null | typeof NO_CONNECTION;

let baseUrlPromise: Promise<ManifestBase> | null = null;

async function readManifest(fetchFn: typeof fetch): Promise<ManifestBase> {
  let response: Response;
  try {
    response = await fetchFn(MANIFEST_URL);
  } catch (error) {
    // A fetch that rejects with a TypeError never reached a server: the device is offline (or the worker isn't ready).
    return error instanceof TypeError ? NO_CONNECTION : null;
  }
  try {
    if (!response.ok) return null;
    const json: unknown = await response.json();
    const upc = (json as { upc?: { baseUrl?: unknown } } | null)?.upc;
    const base = upc?.baseUrl;
    return typeof base === 'string' &&
      base.startsWith('/') &&
      !base.startsWith('//') &&
      !base.includes('\\') &&
      base.endsWith('/')
      ? base
      : null;
  } catch {
    return null;
  }
}

/** The shard folder of the release this device last loaded, so shards that are already cached still resolve offline. */
async function storedUpcBaseUrl(): Promise<string | null> {
  try {
    const catalog = await getMeta(getDb(), 'catalog');
    const release = catalog?.release;
    return typeof release === 'string' && /^[\w.-]+$/.test(release)
      ? `/data/upc/${release}/`
      : null;
  } catch {
    return null;
  }
}

/**
 * The shard folder from the catalog manifest (`upc.baseUrl`), read once per page. Null when the manifest can't be
 * used; 'offline' when it couldn't be fetched at all and no release is stored (a failed read is never remembered).
 */
async function upcBaseUrl(fetchFn: typeof fetch): Promise<ManifestBase> {
  baseUrlPromise ??= readManifest(fetchFn);
  const base = await baseUrlPromise;
  if (base === null || base === NO_CONNECTION) baseUrlPromise = null;
  if (base === NO_CONNECTION) return (await storedUpcBaseUrl()) ?? NO_CONNECTION;
  return base;
}

/** Test hook: forgets the manifest read. */
export function resetUpcBaseUrlForTests(): void {
  baseUrlPromise = null;
}

type ShardOutcome = FoundFood | 'miss' | 'offline';

/**
 * Tier 2: the USDA Branded shard for this code. A 404, an unreadable shard or a bad manifest is a clean miss; a network
 * failure (of the manifest or of the shard) is offline.
 */
async function lookupShard(gtin14: string, deps: LookupDeps): Promise<ShardOutcome> {
  const fetchFn = deps.fetch ?? fetch;
  const base = await upcBaseUrl(fetchFn);
  if (base === NO_CONNECTION) return 'offline';
  if (base === null) return 'miss';
  let response: Response;
  try {
    response = await fetchFn(`${base}${shardKey(gtin14)}.json`, {
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return 'offline';
  }
  if (!response.ok) return 'miss';
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return 'miss';
  }
  const { UpcShardFile } = await import('@castiron/core/schema');
  const parsed = UpcShardFile.safeParse(json);
  if (!parsed.success) return 'miss';
  const item = parsed.data.items[gtin14];
  if (item === undefined) return 'miss';
  const food = found('upc', gtin14, upcLoggable(gtin14, item), { discontinued: item.discontinued });
  await cache(`upc:${gtin14}`, gtin14, item);
  return food;
}

async function cache(key: string, gtin14: string, food: UpcFood | OffFood): Promise<void> {
  try {
    await putFoodCache({ key, gtin: gtin14, food: { ...food } });
  } catch (error) {
    // A full or blocked cache never costs the user the food they just found.
    log('warn', 'nutrition', 'scan.cacheFailed', { error: errorCode(error) });
  }
}

/** Tier 3: Open Food Facts. Only called once the user has agreed (see {@link OffGate}). */
export async function lookupOff(gtin14: string, deps: LookupDeps = {}): Promise<ScanLookup> {
  try {
    const result = await lookupOffProduct(gtin14, {
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      ...(deps.signal ? { signal: deps.signal } : {}),
      ...deps.off,
    });
    if (result.status === 'superseded') return { kind: 'waiting', gtin14 };
    if (result.value.status === 'notFound') return { kind: 'notFound', gtin14, denied: false };
    const { food } = result.value;
    await cache(offKey(gtin14), gtin14, food);
    return found('off', gtin14, offLoggable(gtin14, food));
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (error instanceof OffError && error.problem === 'offline')
      return { kind: 'offline', gtin14 };
    return { kind: 'offFailed', gtin14 };
  }
}

/**
 * The full lookup for a valid GTIN-14. `format` is the mapped format the code was read as (for `scanCodeClass`).
 * With `offGate: 'go'` it continues into Open Food Facts; use {@link lookupOff} directly after a consent choice.
 */
export async function runLookup(
  gtin14: string,
  format: BarcodeFormat | undefined,
  offGate: OffGate,
  deps: LookupDeps = {},
): Promise<ScanLookup> {
  try {
    const local = await lookupLocal(gtin14);
    if (local) return local;
    const codeClass = scanCodeClass(gtin14, format);
    if (codeClass !== null) return { kind: 'codeClass', gtin14, codeClass };
    const shard = await lookupShard(gtin14, deps);
    if (shard === 'offline') return { kind: 'offline', gtin14 };
    if (shard !== 'miss') return shard;
    if (offGate === 'never') return { kind: 'notFound', gtin14, denied: true };
    if (offGate === 'ask') return { kind: 'needConsent', gtin14 };
    return await lookupOff(gtin14, deps);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    log('warn', 'nutrition', 'scan.lookupFailed', { error: errorCode(error) });
    return { kind: 'unavailable', gtin14 };
  }
}
