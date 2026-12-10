import { describe, expect, it } from 'vitest';
import { showCatalogLoadingBanner, type CatalogBannerInput } from './catalogBanner';

const base: CatalogBannerInput = {
  status: 'ready',
  onSearchTab: true,
  query: 'oats',
  answeredWhileLoading: false,
  searchFailed: false,
};

describe('nutrition/add showCatalogLoadingBanner', () => {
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
