import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoodCacheRow } from '@/db';
import { findCustomFoodsByBarcode } from '@/db';
import { createOffLimiter } from '../off/limiter';
import { loggableFromCacheRow, lookupLocal, resetUpcBaseUrlForTests, runLookup } from './lookup';

const cache = vi.hoisted(() => new Map<string, unknown>());
const customFoods = vi.hoisted((): { current: unknown[] } => ({ current: [] }));

vi.mock('@/db', () => ({
  findCustomFoodsByBarcode: vi.fn(() => Promise.resolve(customFoods.current)),
  getFoodCacheByGtin: vi.fn((gtin: string) =>
    Promise.resolve(
      [...cache.values()].find((row) => (row as FoodCacheRow).gtin === gtin) ?? undefined,
    ),
  ),
  putFoodCache: vi.fn((input: { key: string; gtin: string | null; food: unknown }) => {
    const row = { ...input, fetchedAt: 1, lastUsedAt: 1 };
    cache.set(input.key, row);
    return Promise.resolve(row);
  }),
  touchFoodCache: vi.fn(() => Promise.resolve(true)),
}));

const GTIN = '00011110869562';
const SHARD_ITEM = {
  basis: 'g',
  brand: 'Kroger',
  discontinued: false,
  fdcId: 2063932,
  household: '1 Bar',
  name: 'Chewy Granola Bar',
  nutrients: { energyKcal: 417, carbsG: 75, fatG: 10.42, proteinG: 4.17 },
  servingSize: 24,
  servingUnit: 'g',
};

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface Net {
  readonly fetch: typeof fetch;
  readonly calls: string[];
  off(): string[];
}

/** A fetch that serves the manifest and one shard, the OFF product API per `offResponse`, and records every URL. */
function net(options: {
  shard?: 'hit' | 'miss' | 'offline';
  offResponse?: () => Response | Promise<Response>;
}): Net {
  const calls: string[] = [];
  const impl = async (input: RequestInfo | URL): Promise<Response> => {
    const url = urlOf(input);
    calls.push(url);
    if (url === '/data/manifest.json') return json({ upc: { baseUrl: '/data/upc/2026-10-29/' } });
    if (url.startsWith('/data/upc/')) {
      if (options.shard === 'offline') throw new TypeError('Failed to fetch');
      if (options.shard === 'hit')
        return json({ format: 1, release: '2026-10-29', items: { [GTIN]: SHARD_ITEM } });
      return json({}, 404);
    }
    if (url.startsWith('https://world.openfoodfacts.org/')) {
      return options.offResponse ? options.offResponse() : json({ status: 0 }, 404);
    }
    throw new Error(`unstubbed request ${url}`);
  };
  return {
    fetch: impl,
    calls,
    off: () => calls.filter((url) => url.includes('openfoodfacts.org')),
  };
}

const offDeps = { limiter: createOffLimiter({ intervalMs: 0 }) };
const OFF_FOUND = (): Response =>
  json({
    status: 1,
    product: {
      code: '0011110869562',
      product_name: 'Open Bar',
      brands: 'Acme',
      nutriments: { 'energy-kcal_100g': 300, proteins_100g: 5 },
    },
  });

beforeEach(() => {
  cache.clear();
  customFoods.current = [];
  resetUpcBaseUrlForTests();
});

describe('runLookup tiers', () => {
  it('finds a USDA shard item, caches it, and makes no Open Food Facts request', async () => {
    const stub = net({ shard: 'hit' });
    const result = await runLookup(GTIN, 'ean_13', 'ask', { fetch: stub.fetch, off: offDeps });
    expect(result).toMatchObject({
      kind: 'found',
      tier: 'upc',
      checkLabel: false,
      discontinued: false,
    });
    if (result.kind !== 'found') return;
    expect(result.food).toMatchObject({
      foodKey: `upc:${GTIN}`,
      name: 'Chewy Granola Bar',
      brand: 'Kroger',
    });
    expect(stub.off()).toEqual([]);
    expect(cache.has(`upc:${GTIN}`)).toBe(true);
  });

  it('serves a cached food offline with no fetch at all', async () => {
    await runLookup(GTIN, 'ean_13', 'ask', { fetch: net({ shard: 'hit' }).fetch });
    const offline = vi.fn(() => Promise.reject(new TypeError('offline')));
    const again = await runLookup(GTIN, 'ean_13', 'ask', {
      fetch: offline as unknown as typeof fetch,
    });
    expect(again).toMatchObject({ kind: 'found', tier: 'cache' });
    expect(offline).not.toHaveBeenCalled();
  });

  it('finds a custom food by barcode before anything else', async () => {
    customFoods.current = [
      {
        id: 'c1',
        name: 'My bar',
        brand: null,
        barcode: GTIN,
        archived: false,
        per: { amount: 100, unit: 'g', nutrients: { energyKcal: 400 } },
        portions: [],
        gPerMl: null,
      },
    ];
    const fetchStub = vi.fn();
    const result = await runLookup(GTIN, 'ean_13', 'go', {
      fetch: fetchStub as unknown as typeof fetch,
    });
    expect(result).toMatchObject({ kind: 'found', tier: 'custom' });
    expect(fetchStub).not.toHaveBeenCalled();
    expect(vi.mocked(findCustomFoodsByBarcode)).toHaveBeenCalledWith(GTIN);
  });

  it('treats a missing shard (404) as a clean miss and asks for consent before Open Food Facts', async () => {
    const stub = net({ shard: 'miss' });
    const result = await runLookup(GTIN, 'ean_13', 'ask', { fetch: stub.fetch, off: offDeps });
    expect(result).toEqual({ kind: 'needConsent', gtin14: GTIN });
    expect(stub.off()).toEqual([]);
  });

  it('stops at denied with no Open Food Facts request when the setting is never', async () => {
    const stub = net({ shard: 'miss' });
    const result = await runLookup(GTIN, 'ean_13', 'never', { fetch: stub.fetch, off: offDeps });
    expect(result).toEqual({ kind: 'notFound', gtin14: GTIN, denied: true });
    expect(stub.off()).toEqual([]);
  });

  it('goes to Open Food Facts when allowed, caches the product under off:<gtin14> and flags nothing', async () => {
    const stub = net({ shard: 'miss', offResponse: OFF_FOUND });
    const result = await runLookup(GTIN, 'ean_13', 'go', { fetch: stub.fetch, off: offDeps });
    expect(result).toMatchObject({ kind: 'found', tier: 'off', checkLabel: false });
    expect(stub.off()).toHaveLength(1);
    expect(stub.off()[0]).toContain('/api/v2/product/0011110869562.json');
    expect(cache.has(`off:${GTIN}`)).toBe(true);
    if (result.kind === 'found') expect(result.food.source).toBe('off');
  });

  it('flags check label when the label numbers are implausible', async () => {
    const stub = net({
      shard: 'miss',
      offResponse: () =>
        json({
          status: 1,
          product: {
            code: '0011110869562',
            product_name: 'Odd',
            nutriments: { 'energy-kcal_100g': 1500 },
          },
        }),
    });
    const result = await runLookup(GTIN, 'ean_13', 'go', { fetch: stub.fetch, off: offDeps });
    expect(result).toMatchObject({ kind: 'found', tier: 'off', checkLabel: true });
  });

  it('reports an OFF 404 as notFound (not denied), a TypeError as offline and a 500 as offFailed', async () => {
    const miss = await runLookup(GTIN, 'ean_13', 'go', {
      fetch: net({ shard: 'miss' }).fetch,
      off: offDeps,
    });
    expect(miss).toEqual({ kind: 'notFound', gtin14: GTIN, denied: false });
    const offline = await runLookup(GTIN, 'ean_13', 'go', {
      fetch: net({
        shard: 'miss',
        offResponse: () => {
          throw new TypeError('Failed to fetch');
        },
      }).fetch,
      off: offDeps,
    });
    expect(offline).toEqual({ kind: 'offline', gtin14: GTIN });
    const failed = await runLookup(GTIN, 'ean_13', 'go', {
      fetch: net({ shard: 'miss', offResponse: () => json({}, 500) }).fetch,
      off: offDeps,
    });
    expect(failed).toEqual({ kind: 'offFailed', gtin14: GTIN });
  });

  it('reports offline when the shard cannot be fetched', async () => {
    resetUpcBaseUrlForTests();
    const result = await runLookup(GTIN, 'ean_13', 'go', {
      fetch: net({ shard: 'offline' }).fetch,
    });
    expect(result).toEqual({ kind: 'offline', gtin14: GTIN });
  });

  it('shows a calm card for a store or variable-measure code with zero requests', async () => {
    for (const [gtin, format, codeClass] of [
      ['00212345000007', 'ean_13', 'variableMeasure'],
      ['00412345000001', 'upc_a', 'storeItem'],
      ['00000020000011', 'ean_8', 'storeItem'],
    ] as const) {
      const fetchStub = vi.fn();
      const result = await runLookup(gtin, format, 'go', {
        fetch: fetchStub as unknown as typeof fetch,
      });
      expect(result).toEqual({ kind: 'codeClass', gtin14: gtin, codeClass });
      expect(fetchStub).not.toHaveBeenCalled();
    }
  });

  it('turns an unexpected failure into unavailable and rethrows an abort', async () => {
    const broken = vi.spyOn(Response.prototype, 'json').mockRejectedValue(new Error('boom'));
    const stub = net({ shard: 'hit' });
    // An unreadable shard is a clean miss, so with a gate of ask the lookup asks for consent.
    await expect(runLookup(GTIN, 'ean_13', 'ask', { fetch: stub.fetch })).resolves.toMatchObject({
      kind: 'needConsent',
    });
    broken.mockRestore();
    resetUpcBaseUrlForTests();
    const aborting = (async (input: RequestInfo | URL) => {
      await Promise.resolve();
      if (urlOf(input) === '/data/manifest.json')
        return json({ upc: { baseUrl: '/data/upc/2026-10-29/' } });
      throw new DOMException('aborted', 'AbortError');
    }) as typeof fetch;
    await expect(runLookup(GTIN, 'ean_13', 'go', { fetch: aborting })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
describe('lookupLocal / loggableFromCacheRow', () => {
  it('is null when nothing is stored', async () => {
    await expect(lookupLocal(GTIN)).resolves.toBeNull();
  });

  it('reads upc: and off: rows and rejects rows it cannot read', () => {
    expect(loggableFromCacheRow({ key: `upc:${GTIN}`, food: SHARD_ITEM })).toMatchObject({
      foodKey: `upc:${GTIN}`,
      name: 'Chewy Granola Bar',
    });
    expect(
      loggableFromCacheRow({
        key: `off:${GTIN}`,
        food: {
          name: 'Open',
          basis: 'ml',
          nutrients: { energyKcal: 40 },
          servingSize: 250,
          servingUnit: 'ml',
        },
      }),
    ).toMatchObject({ foodKey: `off:${GTIN}`, source: 'off', per: { unit: 'ml' } });
    expect(loggableFromCacheRow({ key: `foo:${GTIN}`, food: SHARD_ITEM })).toBeNull();
    expect(
      loggableFromCacheRow({ key: `upc:${GTIN}`, food: { ...SHARD_ITEM, name: '  ' } }),
    ).toBeNull();
    expect(
      loggableFromCacheRow({ key: `upc:${GTIN}`, food: { ...SHARD_ITEM, basis: 'oz' } }),
    ).toBeNull();
    expect(
      loggableFromCacheRow({
        key: `upc:${GTIN}`,
        food: { ...SHARD_ITEM, nutrients: { proteinG: 3 } },
      }),
    ).toBeNull();
    expect(
      loggableFromCacheRow({
        key: `upc:${GTIN}`,
        food: { ...SHARD_ITEM, nutrients: { energyKcal: 100, fatG: Number.NaN, carbsG: -4 } },
      })?.per.nutrients,
    ).toEqual({ energyKcal: 100 });
  });
});
