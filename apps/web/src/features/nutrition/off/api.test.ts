import { describe, expect, it, vi } from 'vitest';
import { lookupOffProduct, OffError, productUrl, searchOffProducts, searchUrl } from './api';
import { createOffLimiter } from './limiter';

const GTIN14 = '00011110869562';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const limiter = (): ReturnType<typeof createOffLimiter> => createOffLimiter({ intervalMs: 0 });

describe('productUrl / searchUrl', () => {
  it('asks for the GTIN-13 without a leading zero and only the fields it needs', () => {
    const url = new URL(productUrl(GTIN14));
    expect(url.origin).toBe('https://world.openfoodfacts.org');
    expect(url.pathname).toBe('/api/v2/product/0011110869562.json');
    expect(url.searchParams.get('fields')).toBe(
      'code,product_name,brands,nutriments,serving_size,serving_quantity,nutrition_data_per',
    );
  });

  it('encodes the query and asks for 20 hits, with no image fields', () => {
    const url = new URL(searchUrl('chewy bar & more'));
    expect(url.origin).toBe('https://search.openfoodfacts.org');
    expect(url.pathname).toBe('/search');
    expect(url.searchParams.get('q')).toBe('chewy bar & more');
    expect(url.searchParams.get('page_size')).toBe('20');
    expect(url.searchParams.get('fields')).not.toMatch(/image/);
  });
});

describe('lookupOffProduct', () => {
  it('sends a plain credential-free GET and maps a found product', async () => {
    const fetchStub = vi.fn(() =>
      Promise.resolve(
        json({
          code: '0011110869562',
          status: 1,
          product: {
            code: '0011110869562',
            product_name: 'Bar',
            brands: 'Ferrero, Nutella',
            nutriments: { 'energy-kcal_100g': 400 },
          },
        }),
      ),
    );
    const result = await lookupOffProduct(GTIN14, {
      fetch: fetchStub as unknown as typeof fetch,
      limiter: limiter(),
    });
    expect(result).toMatchObject({
      status: 'done',
      value: { status: 'found', gtin14: GTIN14, food: { brand: 'Ferrero' } },
    });
    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(productUrl(GTIN14));
    expect(init).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    expect(init.headers).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('is notFound for a 404, for status 0, and for a product without usable energy', async () => {
    for (const response of [
      () => json({ status: 0, status_verbose: 'product not found' }, 404),
      () => json({ status: 0 }),
      () => json({ status: 1, product: { code: '1', product_name: 'No energy', nutriments: {} } }),
    ]) {
      const fetchStub = vi.fn(() => Promise.resolve(response()));
      await expect(
        lookupOffProduct(GTIN14, {
          fetch: fetchStub as unknown as typeof fetch,
          limiter: limiter(),
        }),
      ).resolves.toEqual({ status: 'done', value: { status: 'notFound' } });
    }
  });

  it('maps a TypeError from fetch to an offline OffError', async () => {
    const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const error = await lookupOffProduct(GTIN14, {
      fetch: fetchStub as unknown as typeof fetch,
      limiter: limiter(),
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OffError);
    expect((error as OffError).problem).toBe('offline');
  });

  it('maps a server error, a timeout and an unreadable body to unavailable', async () => {
    const cases: (() => Promise<Response>)[] = [
      () => Promise.resolve(json({}, 503)),
      () => Promise.reject(new DOMException('timeout', 'TimeoutError')),
      () => Promise.resolve(new Response('<html>', { status: 200 })),
      () => Promise.resolve(json({ status: 'x' })),
    ];
    for (const make of cases) {
      const error = await lookupOffProduct(GTIN14, {
        fetch: vi.fn(make) as unknown as typeof fetch,
        limiter: limiter(),
      }).catch((caught: unknown) => caught);
      expect((error as OffError).problem).toBe('unavailable');
    }
  });

  it('resolves superseded and never fetches when the caller aborted while queued', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchStub = vi.fn();
    await expect(
      lookupOffProduct(GTIN14, {
        fetch: fetchStub as unknown as typeof fetch,
        limiter: limiter(),
        signal: controller.signal,
      }),
    ).resolves.toEqual({ status: 'superseded' });
    expect(fetchStub).not.toHaveBeenCalled();
  });
});

describe('searchOffProducts', () => {
  it('maps hits, skipping malformed ones, hits without energy and duplicates', async () => {
    const fetchStub = vi.fn(() =>
      Promise.resolve(
        json({
          count: 57,
          hits: [
            {
              code: '0011110869562',
              product_name: 'Bar',
              brands: 'Kroger',
              nutriments: { 'energy-kcal_100g': 400 },
            },
            { code: '11110869562', product_name: 'Dupe', nutriments: { 'energy-kcal_100g': 1 } },
            { code: '4006381333931', product_name: 'No energy', nutriments: {} },
            { code: 'abc', product_name: 'Bad code', nutriments: { 'energy-kcal_100g': 1 } },
            'garbage',
            {
              code: '4006381333931',
              product_name: 'Highlighter',
              nutriments: { 'energy-kcal_100g': 90 },
            },
          ],
        }),
      ),
    );
    const result = await searchOffProducts('bar', {
      fetch: fetchStub as unknown as typeof fetch,
      limiter: limiter(),
    });
    expect(result.status).toBe('done');
    if (result.status !== 'done') return;
    expect(result.value.count).toBe(57);
    expect(result.value.matches.map((match) => match.gtin14)).toEqual([
      '00011110869562',
      '04006381333931',
    ]);
    const [url] = fetchStub.mock.calls[0] as unknown as [string];
    expect(url).toBe(searchUrl('bar'));
  });

  it('keeps branded hits whose brands is the live search-API tag array', async () => {
    const fetchStub = vi.fn(() =>
      Promise.resolve(
        json({
          hits: [
            {
              code: '6416597838461',
              brands: ['xx:Nordic'],
              serving_quantity: 600.0,
              serving_size: '600.0g',
              nutrition_data_per: '100g',
              nutriments: { 'energy-kcal_100g': 370.0 },
              product_name: 'Oats and oat bran',
              _score: 7.36,
            },
            {
              code: '0627987259230',
              brands: ['xx:Oat Canada', 'xx:Other'],
              nutrition_data_per: '100ml',
              nutriments: { 'energy-kcal_100g': 45 },
              product_name: 'Oat Drink',
            },
            {
              code: '0041220569038',
              nutrition_data_per: '100g',
              nutriments: { 'energy-kcal_100g': 40 },
              product_name: 'Unbranded oat drink',
            },
          ],
          count: 3,
        }),
      ),
    );
    const result = await searchOffProducts('oats', {
      fetch: fetchStub as unknown as typeof fetch,
      limiter: limiter(),
    });
    if (result.status !== 'done') throw new Error('expected a result');
    expect(result.value.matches.map((match) => [match.food.name, match.food.brand])).toEqual([
      ['Oats and oat bran', 'Nordic'],
      ['Oat Drink', 'Oat Canada'],
      ['Unbranded oat drink', null],
    ]);
    expect(result.value.matches[1]?.food.basis).toBe('ml');
  });

  it('throws on a failing status and supersedes a queued older search', async () => {
    await expect(
      searchOffProducts('x', {
        fetch: vi.fn(() => Promise.resolve(json({}, 500))) as unknown as typeof fetch,
        limiter: limiter(),
      }),
    ).rejects.toMatchObject({ problem: 'unavailable' });

    vi.useFakeTimers();
    try {
      const shared = createOffLimiter();
      const fetchStub = vi.fn(() => Promise.resolve(json({ hits: [] })));
      const deps = { fetch: fetchStub as unknown as typeof fetch, limiter: shared };
      await searchOffProducts('first', deps);
      const older = searchOffProducts('older', deps);
      const newer = searchOffProducts('newer', deps);
      await expect(older).resolves.toEqual({ status: 'superseded' });
      await vi.advanceTimersByTimeAsync(6000);
      await expect(newer).resolves.toMatchObject({ status: 'done' });
      expect(fetchStub).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
