/**
 * Browser entry for the Chromium search performance E2E (`e2e/nutrition-search-perf.spec.ts`). The spec bundles this
 * file on demand into an IIFE named `castironSearchPerf` and loads it on a routed page of the app's origin, so it
 * never ships in the app bundle. `run(null)` measures the synthetic 13,600-food catalog; `run(foods)` measures the
 * given catalog rows (the served bundle), with queries derived from their names.
 */
import type { CatalogFood } from '@castiron/core/schema';
import {
  PERF_QUERY_COUNT,
  perfQueries,
  runSearchPerf,
  syntheticCatalog,
  type SearchPerfResult,
} from './perf';

export function run(
  foods: readonly CatalogFood[] | null,
  queryCount: number = PERF_QUERY_COUNT,
): Promise<SearchPerfResult> {
  const catalog = foods ?? syntheticCatalog();
  return runSearchPerf(
    catalog,
    perfQueries(
      catalog.map((food) => food.name),
      queryCount,
    ),
  );
}
