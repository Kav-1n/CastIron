/**
 * When a food search screen shows "Food database is loading…" (K65, FIX-SEARCH-STALE, CATALOG-NOTICE).
 *
 * While the catalog loads, a query is answered from what the search index held then, often nothing. When the catalog
 * becomes ready the screen asks again (K65), but that answer takes a debounce, a re-read of `catalogFoods` in the
 * search worker and the search itself. Until it lands, the answer on screen was computed before the database loaded,
 * so the notice stays: the notice and the new results then change in one commit, and "no match" is never shown on its
 * own for a query the loaded database can answer.
 *
 * Add Food's Search banner, the recipe and saved-meal food picker, and the Multi-Add review (with its "Search again"
 * box, and Ask AI's review built on it) all follow {@link showCatalogLoadingNotice}.
 */
import type { CatalogStatus } from '@/db';

/** The notice's own words: the first sentence of Add Food's banner, which adds what can still be done there. */
export const CATALOG_LOADING_SHORT_TEXT = 'Food database is loading…';

/**
 * The catalog status as a notice reads it: `unknown` until `meta.catalog`'s live query has answered, so a screen that
 * opens while a catalog is stored never flashes the notice for the one read it takes to find out.
 */
export type CatalogNoticeStatus = CatalogStatus | 'unknown';

/** {@link CatalogNoticeStatus} from `useCatalogStatus()` (mocks without `resolved` count as answered). */
export function catalogNoticeStatus(catalog: {
  readonly status: CatalogStatus;
  readonly resolved?: boolean;
}): CatalogNoticeStatus {
  return catalog.resolved === false ? 'unknown' : catalog.status;
}

export interface CatalogAnswerInput {
  /** The trimmed query in the search box. */
  readonly query: string;
  /**
   * Whether the newest stored search answer was asked while the catalog was loading; null when there is none. A newer
   * query keeps this until its own answer lands, so the notice does not drop for a debounce and come back.
   */
  readonly answeredWhileLoading: boolean | null;
  /** The last search failed (its own warning shows instead). */
  readonly searchFailed: boolean;
}

/** True when the answer on screen was asked before the catalog loaded and its replacement has not landed yet. */
export function answerAwaitsLoadedCatalog(input: CatalogAnswerInput): boolean {
  return input.query !== '' && !input.searchFailed && input.answeredWhileLoading === true;
}

/**
 * The one rule: the notice shows while the catalog loads, and once it is ready for as long as an answer asked while it
 * loaded is still on screen (`awaitingLoadedCatalog`). A catalog that failed to load never showed it, so nothing is
 * kept then; an `unknown` status shows nothing until it is known.
 */
export function showCatalogLoadingNotice(
  status: CatalogNoticeStatus,
  awaitingLoadedCatalog: boolean,
): boolean {
  return status === 'loading' || (status === 'ready' && awaitingLoadedCatalog);
}

export interface CatalogBannerInput extends CatalogAnswerInput {
  /** The catalog status now (Add Food passes `useCatalogStatus().status`, where `unknown` never occurs). */
  readonly status: CatalogNoticeStatus;
  /** The Search tab is the selected tab. */
  readonly onSearchTab: boolean;
}

/** True when Add Food's "Food database is loading…" banner should show above the search box. */
export function showCatalogLoadingBanner(input: CatalogBannerInput): boolean {
  // Off the Search tab with an empty box, nothing on the page searches, so the banner has nothing to explain.
  if (!input.onSearchTab && input.query === '') return false;
  return showCatalogLoadingNotice(input.status, answerAwaitsLoadedCatalog(input));
}
