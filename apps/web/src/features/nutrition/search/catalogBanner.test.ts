import { describe, expect, it } from 'vitest';
import {
  CATALOG_LOADING_SHORT_TEXT,
  answerAwaitsLoadedCatalog,
  catalogNoticeStatus,
  showCatalogLoadingBanner,
  showCatalogLoadingNotice,
  type CatalogBannerInput,
} from './catalogBanner';

const base: CatalogBannerInput = {
  status: 'ready',
  onSearchTab: true,
  query: 'oats',
  answeredWhileLoading: false,
  searchFailed: false,
};

describe('nutrition/search showCatalogLoadingBanner', () => {
  it('shows while the catalog loads, on the Search tab or with a query (K65 unchanged)', () => {
    expect(showCatalogLoadingBanner({ ...base, status: 'loading', query: '' })).toBe(true);
    expect(
      showCatalogLoadingBanner({ ...base, status: 'loading', answeredWhileLoading: null }),
    ).toBe(true);
    expect(
      showCatalogLoadingBanner({ ...base, status: 'loading', onSearchTab: false, query: 'oats' }),
    ).toBe(true);
    expect(
      showCatalogLoadingBanner({ ...base, status: 'loading', onSearchTab: false, query: '' }),
    ).toBe(false);
  });

  it('stays once the catalog is ready while the answer on screen was asked before it loaded', () => {
    expect(showCatalogLoadingBanner({ ...base, answeredWhileLoading: true })).toBe(true);
    expect(
      showCatalogLoadingBanner({ ...base, onSearchTab: false, answeredWhileLoading: true }),
    ).toBe(true);
  });

  it('goes with the answer asked under the loaded catalog, a failed search, or a cleared box', () => {
    expect(showCatalogLoadingBanner(base)).toBe(false);
    expect(showCatalogLoadingBanner({ ...base, answeredWhileLoading: null })).toBe(false);
    expect(
      showCatalogLoadingBanner({ ...base, answeredWhileLoading: true, searchFailed: true }),
    ).toBe(false);
    expect(showCatalogLoadingBanner({ ...base, answeredWhileLoading: true, query: '' })).toBe(
      false,
    );
  });

  it('never shows for a catalog that failed to load, which never showed it', () => {
    expect(showCatalogLoadingBanner({ ...base, status: 'error', answeredWhileLoading: true })).toBe(
      false,
    );
    expect(showCatalogLoadingBanner({ ...base, status: 'error', query: '' })).toBe(false);
  });
});

describe('nutrition/search the shared notice rule (CATALOG-NOTICE)', () => {
  it('uses the first sentence of Add Food banner as its whole text', () => {
    expect(CATALOG_LOADING_SHORT_TEXT).toBe('Food database is loading…');
  });

  it('shows while loading, and once ready only while an answer from loading is on screen', () => {
    expect(showCatalogLoadingNotice('loading', false)).toBe(true);
    expect(showCatalogLoadingNotice('loading', true)).toBe(true);
    expect(showCatalogLoadingNotice('ready', true)).toBe(true);
    expect(showCatalogLoadingNotice('ready', false)).toBe(false);
  });

  it('never shows for a failed load, or before the status is known', () => {
    expect(showCatalogLoadingNotice('error', true)).toBe(false);
    expect(showCatalogLoadingNotice('unknown', true)).toBe(false);
    expect(showCatalogLoadingNotice('unknown', false)).toBe(false);
  });

  it('waits only for a non-empty query answered while loading that did not fail', () => {
    const answer = { query: 'oats', answeredWhileLoading: true, searchFailed: false };
    expect(answerAwaitsLoadedCatalog(answer)).toBe(true);
    expect(answerAwaitsLoadedCatalog({ ...answer, query: '' })).toBe(false);
    expect(answerAwaitsLoadedCatalog({ ...answer, searchFailed: true })).toBe(false);
    expect(answerAwaitsLoadedCatalog({ ...answer, answeredWhileLoading: false })).toBe(false);
    expect(answerAwaitsLoadedCatalog({ ...answer, answeredWhileLoading: null })).toBe(false);
  });

  it('reads a status whose live query has not answered as unknown', () => {
    expect(catalogNoticeStatus({ status: 'loading', resolved: false })).toBe('unknown');
    expect(catalogNoticeStatus({ status: 'loading', resolved: true })).toBe('loading');
    expect(catalogNoticeStatus({ status: 'ready' })).toBe('ready');
    expect(catalogNoticeStatus({ status: 'error', resolved: true })).toBe('error');
  });

  it('is the rule Add Food banner follows once a query is typed', () => {
    for (const status of ['loading', 'ready', 'error'] as const) {
      for (const answeredWhileLoading of [true, false, null]) {
        const input = { ...base, status, answeredWhileLoading };
        expect(showCatalogLoadingBanner(input)).toBe(
          showCatalogLoadingNotice(status, answerAwaitsLoadedCatalog(input)),
        );
      }
    }
  });
});
