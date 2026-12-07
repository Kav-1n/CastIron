/**
 * Open Food Facts requests (B5b-1 D4/D5): one product by barcode, or a name search.
 *
 * Both are plain GETs with no custom headers (so they stay CORS "simple" requests and need no preflight),
 * `credentials: 'omit'`, `referrerPolicy: 'no-referrer'` and `cache: 'no-store'`, an 8 s timeout, and no images are
 * ever requested. Every request goes through the shared 6 s limiter. Nothing here runs until the user has consented
 * (the callers check `offLookups` first) and nothing here is called from a test against the live host.
 */
import type { Limited, OffLimiter } from './limiter';
import { getOffLimiter } from './limiter';
import { gtin14OfCode, mapOffProduct, offCode, type OffFood, type OffProductData } from './map';
import { OffProduct, OffProductResponse, OffSearchResponse } from './schema';

export const OFF_PRODUCT_ORIGIN = 'https://world.openfoodfacts.org';
export const OFF_SEARCH_ORIGIN = 'https://search.openfoodfacts.org';
export const OFF_FIELDS =
  'code,product_name,brands,nutriments,serving_size,serving_quantity,nutrition_data_per';
export const OFF_TIMEOUT_MS = 8000;
export const OFF_SEARCH_PAGE_SIZE = 20;

/** Why a request failed: no connection (a `TypeError` from `fetch`, or the browser says offline), or anything else. */
export type OffProblem = 'offline' | 'unavailable';

export class OffError extends Error {
  readonly problem: OffProblem;
  constructor(problem: OffProblem, message: string) {
    super(message);
    this.name = 'OffError';
    this.problem = problem;
  }
}

export interface OffDeps {
  readonly fetch?: typeof fetch;
  readonly limiter?: OffLimiter;
  readonly signal?: AbortSignal;
  /** Called when the limiter makes the request wait. */
  readonly onWait?: (waitMs: number) => void;
}

export type OffLookup =
  | { readonly status: 'found'; readonly gtin14: string; readonly food: OffFood }
  | { readonly status: 'notFound' };

export interface OffMatch {
  readonly gtin14: string;
  readonly food: OffFood;
}

export type OffSearchOutcome = { readonly matches: readonly OffMatch[]; readonly count: number };

function timeoutSignal(extra?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(OFF_TIMEOUT_MS);
  return extra !== undefined && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([timeout, extra])
    : timeout;
}

/** The product URL for a GTIN-14 (Open Food Facts takes the GTIN-13/UPC-A form: the leading zero is dropped). */
export function productUrl(gtin14: string): string {
  return `${OFF_PRODUCT_ORIGIN}/api/v2/product/${encodeURIComponent(offCode(gtin14))}.json?fields=${OFF_FIELDS}`;
}

export function searchUrl(query: string): string {
  return `${OFF_SEARCH_ORIGIN}/search?q=${encodeURIComponent(query)}&page_size=${String(OFF_SEARCH_PAGE_SIZE)}&fields=${OFF_FIELDS}`;
}

async function get(url: string, deps: OffDeps): Promise<Response> {
  const doFetch = deps.fetch ?? fetch;
  try {
    return await doFetch(url, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: timeoutSignal(deps.signal),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new OffError('offline', 'Open Food Facts could not be reached');
    }
    if (error instanceof DOMException && error.name === 'AbortError' && deps.signal?.aborted) {
      throw error;
    }
    throw new OffError('unavailable', 'Open Food Facts did not answer in time');
  }
}

async function jsonOf(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new OffError('unavailable', 'Open Food Facts sent an unreadable answer');
  }
}

/**
 * One product by GTIN-14. A 404 (or `status: 0`), or a product with no usable energy, is `notFound`; a network or server
 * failure throws `OffError`. `superseded` only happens when the caller aborts while the request is queued.
 */
export async function lookupOffProduct(
  gtin14: string,
  deps: OffDeps = {},
): Promise<Limited<OffLookup>> {
  const limiter = deps.limiter ?? getOffLimiter();
  return limiter.run(
    async (): Promise<OffLookup> => {
      const response = await get(productUrl(gtin14), deps);
      if (response.status === 404) return { status: 'notFound' };
      if (!response.ok)
        throw new OffError('unavailable', `Open Food Facts answered ${String(response.status)}`);
      const parsed = OffProductResponse.safeParse(await jsonOf(response));
      if (!parsed.success)
        throw new OffError('unavailable', 'Open Food Facts sent an unexpected answer');
      const { status, product } = parsed.data;
      if (status === 0 || !product) return { status: 'notFound' };
      const food = mapOffProduct(product as OffProductData);
      return food === null ? { status: 'notFound' } : { status: 'found', gtin14, food };
    },
    {
      ...(deps.signal ? { signal: deps.signal } : {}),
      ...(deps.onWait ? { onWait: deps.onWait } : {}),
    },
  );
}

/**
 * A name search: up to 20 hits, each mapped like a product. Hits that are malformed, have no 8-14 digit code or no usable
 * energy are skipped. A queued search is replaced by a newer one (`superseded`).
 */
export async function searchOffProducts(
  query: string,
  deps: OffDeps = {},
): Promise<Limited<OffSearchOutcome>> {
  const limiter = deps.limiter ?? getOffLimiter();
  return limiter.run(
    async (): Promise<OffSearchOutcome> => {
      const response = await get(searchUrl(query), deps);
      if (!response.ok)
        throw new OffError('unavailable', `Open Food Facts answered ${String(response.status)}`);
      const parsed = OffSearchResponse.safeParse(await jsonOf(response));
      if (!parsed.success)
        throw new OffError('unavailable', 'Open Food Facts sent an unexpected answer');
      const matches: OffMatch[] = [];
      const seen = new Set<string>();
      for (const hit of parsed.data.hits) {
        const product = OffProduct.safeParse(hit);
        if (!product.success) continue;
        const gtin14 = gtin14OfCode(product.data.code);
        if (gtin14 === null || seen.has(gtin14)) continue;
        const food = mapOffProduct(product.data as OffProductData);
        if (food === null) continue;
        seen.add(gtin14);
        matches.push({ gtin14, food });
      }
      return { matches, count: parsed.data.count ?? matches.length };
    },
    {
      supersede: 'search',
      ...(deps.signal ? { signal: deps.signal } : {}),
      ...(deps.onWait ? { onWait: deps.onWait } : {}),
    },
  );
}
