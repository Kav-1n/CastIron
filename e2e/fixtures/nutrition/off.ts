import { readFileSync } from 'node:fs';
import type { BrowserContext, Page, Route, TestInfo } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';

/**
 * Stubs for the two Open Food Facts hosts (B5b-1). No E2E test reaches the live API: every request to an
 * `openfoodfacts.org` host is answered from the JSON in `off/` (small text files composed, not recorded, in the shape
 * of the live `fields=` answers the app asks for: the search API sends `brands` as a tag array, the product API as a
 * comma-separated string; checked against the live APIs in B5b-1 fix round 1, see docs/notes/B5b-1.md), and a request nothing stubbed is aborted and recorded in `unstubbed`, which
 * each spec asserts is empty, so an unstubbed call fails the test.
 *
 * `page.route` and `context.route` don't see requests a service worker makes: specs using this keep the worker out
 * (`test.use({ serviceWorkers: 'block' })`).
 */

const OFF_HOST = /^https:\/\/[^/]*openfoodfacts\.org\//;
const PRODUCT_PATH = /^\/api\/v2\/product\/(\d+)\.json$/;

/** How a product request is answered. */
export type ProductAnswer = 'found' | 'checkLabel' | 'notFound' | 'junk' | 'serverError' | 'abort';

export type SearchAnswer = 'oats' | 'empty' | 'serverError' | 'abort';

/** The product codes the fixtures describe, as Open Food Facts stores them (13 digits, UPC-A with a leading 0). */
export const OFF_FOUND_CODE = '3017620422003';
export const OFF_CHECK_LABEL_CODE = '5000159407236';
export const OFF_NOT_FOUND_CODE = '4006381333931';
export const OFF_JUNK_CODE = '7622210449283';

/** What the app shows for the found fixture. */
export const OFF_FOUND_NAME = 'Hazelnut cocoa spread';
export const OFF_FOUND_BRAND = 'Example Spreads';
export const OFF_CHECK_LABEL_NAME = 'Chocolate bar, caramel';

const FIXTURE_FILES: Readonly<Record<'found' | 'checkLabel' | 'notFound' | 'junk', string>> = {
  found: 'product-found.json',
  checkLabel: 'product-check-label.json',
  notFound: 'product-not-found.json',
  junk: 'product-junk.json',
};

function fixture(name: string): string {
  return readFileSync(new URL(`./off/${name}`, import.meta.url), 'utf8');
}

const CORS = { 'access-control-allow-origin': '*' } as const;

export interface OffRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface OffStub {
  /** Product requests, in the order they arrived. */
  readonly products: OffRequest[];
  /** Search requests (`q` of each), in the order they arrived. */
  readonly searches: string[];
  /** Every request to an OFF host the stub had no answer for (must stay empty). */
  readonly unstubbed: string[];
  /** Every request of either kind. */
  readonly all: () => number;
  /** How a product code is answered from now on (default `notFound`). */
  readonly answerProduct: (code: string, answer: ProductAnswer) => void;
  /** How searches are answered from now on (default `oats`). */
  readonly answerSearch: (answer: SearchAnswer) => void;
}

/** Installs the stubs on `context` (so every page of the test is covered). */
export async function installOffStubs(
  context: BrowserContext,
  initial: Readonly<Record<string, ProductAnswer>> = {},
): Promise<OffStub> {
  const products: OffRequest[] = [];
  const searches: string[] = [];
  const unstubbed: string[] = [];
  const productAnswers = new Map<string, ProductAnswer>(Object.entries(initial));
  let searchAnswer: SearchAnswer = 'oats';

  const handle = async (route: Route): Promise<void> => {
    const request = route.request();
    const url = new URL(request.url());
    const product = PRODUCT_PATH.exec(url.pathname);
    if (url.hostname === 'world.openfoodfacts.org' && product?.[1] !== undefined) {
      products.push({ url: request.url(), headers: request.headers() });
      const answer = productAnswers.get(product[1]) ?? 'notFound';
      if (answer === 'abort') {
        await route.abort('failed');
      } else if (answer === 'serverError') {
        await route.fulfill({ status: 503, headers: CORS, body: '{}' });
      } else if (answer === 'notFound') {
        await route.fulfill({
          status: 404,
          headers: CORS,
          contentType: 'application/json',
          body: fixture(FIXTURE_FILES.notFound),
        });
      } else {
        await route.fulfill({
          status: 200,
          headers: CORS,
          contentType: 'application/json',
          body: fixture(FIXTURE_FILES[answer]),
        });
      }
      return;
    }
    if (url.hostname === 'search.openfoodfacts.org' && url.pathname === '/search') {
      searches.push(url.searchParams.get('q') ?? '');
      if (searchAnswer === 'abort') {
        await route.abort('failed');
        return;
      }
      if (searchAnswer === 'serverError') {
        await route.fulfill({ status: 503, headers: CORS, body: '{}' });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: fixture(searchAnswer === 'empty' ? 'search-empty.json' : 'search-oats.json'),
      });
      return;
    }
    unstubbed.push(request.url());
    await route.abort('failed');
  };
  await context.route(OFF_HOST, handle);

  return {
    products,
    searches,
    unstubbed,
    all: () => products.length + searches.length,
    answerProduct: (code, answer) => {
      productAnswers.set(code, answer);
    },
    answerSearch: (answer) => {
      searchAnswer = answer;
    },
  };
}

/** The settings singleton (no envelope) with the Open Food Facts privacy choice set: `allow`, `ask` or `deny`. */
export function offSettings(offLookups: 'allow' | 'ask' | 'deny'): Record<string, unknown> {
  const defaults = structuredClone(SETTINGS_DEFAULTS);
  return {
    id: SINGLETON_IDS.settings,
    ...defaults,
    privacy: { ...defaults.privacy, offLookups },
  };
}

/**
 * Saves a screenshot for the B5b-1 review as `.shots/B5b-1/<screen>-<width>x<height>-<project>.png` (gitignored).
 * Chromium only, for the reason `shots.ts` gives (WebKit's screenshot path injects a `<style>` the CSP refuses).
 */
export async function scanShot(page: Page, info: TestInfo, screen: string): Promise<void> {
  if (!info.project.name.includes('chromium')) return;
  const size = page.viewportSize();
  const dims = size ? `${String(size.width)}x${String(size.height)}` : 'default';
  await page.screenshot({
    path: `.shots/B5b-1/${screen}-${dims}-${info.project.name}.png`,
    caret: 'initial',
    animations: 'allow',
  });
}
