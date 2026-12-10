/**
 * When Add Food's Search shows "Food database is loading…" (K65, FIX-SEARCH-STALE).
 *
 * While the catalog loads, a query is answered from what the search index held then, often nothing. When the catalog
 * becomes ready the page asks again (K65), but that answer takes a debounce, a re-read of `catalogFoods` in the search
 * worker and the search itself. Until it lands, the answer on screen was computed before the database loaded, so the
 * banner stays: the banner and the new results then change in one commit, and "No local matches" is never shown on
 * its own for a query the loaded database can answer.
 */
import type { CatalogStatus } from '@/db';

export interface CatalogBannerInput {
  /** The catalog status now. */
  readonly status: CatalogStatus;
  /** The Search tab is the selected tab. */
  readonly onSearchTab: boolean;
  /** The trimmed query in the search box. */
  readonly query: string;
  /**
   * Whether the newest stored search answer was asked while the catalog was loading; null when there is none. A newer
   * query keeps this until its own answer lands, so the banner does not drop for a debounce and come back.
   */
  readonly answeredWhileLoading: boolean | null;
  /** The last search failed (its own warning shows instead). */
  readonly searchFailed: boolean;
}

/** True when the "Food database is loading…" banner should show above the search box. */
export function showCatalogLoadingBanner(input: CatalogBannerInput): boolean {
  if (!input.onSearchTab && input.query === '') return false;
  if (input.status === 'loading') return true;
  // Ready now, but the answer on screen predates it: keep the banner until the answer asked under the loaded catalog
  // arrives, the search fails, or the box is cleared. An `error` status never showed the banner, so nothing is kept.
  return (
    input.status === 'ready' &&
    input.query !== '' &&
    !input.searchFailed &&
    input.answeredWhileLoading === true
  );
}
