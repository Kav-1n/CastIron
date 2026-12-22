/**
 * "Search again" for one multi-add review row (D1 `screens/food.md` Route 3, no-match row state and food swap): a
 * search box prefilled with the row's food name and up to five local matches. Picking one swaps the row's food and
 * keeps the parsed amount. Runs on the same local search worker as the Search tab, so it works offline.
 */
import { useEffect, useEffectEvent, useState } from 'react';
import { buildSnapshot, defaultServing } from '@castiron/core/nutrition';
import type { EnergyUnit } from '@castiron/core/schema';
import { useCatalogStatus } from '@/db';
import { Button } from '@/ui/Button';
import { SearchInput } from '@/ui/TextField';
import { foodDetail } from '../components/FoodRow';
import { getSearchClient, type FoodHit } from '../search/client';
import { catalogNoticeStatus } from '../search/catalogBanner';
import { useCatalogSearchGateFor } from '../search/useCatalogSearchGate';
import { noMatchText } from './multiAdd';

/** Most candidates offered for one row. */
export const ROW_SEARCH_LIMIT = 5;
/** Copied as `DEBOUNCE_MS` in `e2e/catalog-notice.spec.ts`, which holds this timer: change both. */
const DEBOUNCE_MS = 150;
export const ROW_SEARCH_UNAVAILABLE_TEXT =
  "Search isn't available right now. Edit the line's text, or remove the line.";

export interface RowSearchProps {
  /** 1-based row number, for labels. */
  readonly row: number;
  readonly initialQuery: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onPick: (hit: FoodHit) => void;
  readonly onCancel: () => void;
  /**
   * Whether the answer on screen was asked while the catalog was loading, reported in the same update as the answer
   * (false on a failed search or an emptied box), so the review's one "Food database is loading…" notice changes in
   * the same commit as these results. A newer query keeps the last report until its own answer lands.
   */
  readonly onAnswerFromLoading?: (fromLoading: boolean) => void;
}

export function RowSearch({
  row,
  initialQuery,
  energyUnit,
  numbersLight,
  onPick,
  onCancel,
  onAnswerFromLoading,
}: RowSearchProps) {
  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState<{
    readonly text: string;
    readonly hits: readonly FoodHit[];
    /** Asked while the catalog was loading. */
    readonly whileLoading: boolean;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const catalog = useCatalogStatus();
  const { prepare } = useCatalogSearchGateFor(catalog);
  const catalogLoading = catalogNoticeStatus(catalog) === 'loading';
  // Read when a search is sent, so the search does not run again when the catalog goes from loading to error.
  const catalogIsLoading = useEffectEvent((): boolean => catalogLoading);
  const reportFromLoading = useEffectEvent((fromLoading: boolean): void => {
    onAnswerFromLoading?.(fromLoading);
  });
  // An empty box shows nothing; the last results stay visible while a new search is debounced.
  const hits = query.trim() === '' || failed ? null : (found?.hits ?? null);

  const changeQuery = (next: string): void => {
    setQuery(next);
    if (next.trim() !== '') return;
    // An answer asked while the catalog loaded never outlives its query, so a later query does not replay its
    // "No match" without the notice.
    if (found?.whileLoading === true) setFound(null);
    onAnswerFromLoading?.(false);
  };

  useEffect(() => {
    const text = query.trim();
    if (text === '') return undefined;
    let live = true;
    const timer = setTimeout(() => {
      const whileLoading = catalogIsLoading();
      const client = getSearchClient();
      prepare(client);
      client
        .search(text, { limit: ROW_SEARCH_LIMIT * 2 })
        .then((result) => {
          // null: a newer query replaced this one.
          if (!live || result === null) return;
          // A crashed or missing worker answers with no hits and sets `failed`; that is not "no match".
          if (client.failed) {
            setFailed(true);
            reportFromLoading(false);
            return;
          }
          setFound({
            text,
            hits: result.hits
              .filter((hit): hit is FoodHit => hit.kind !== 'meal')
              .slice(0, ROW_SEARCH_LIMIT),
            whileLoading,
          });
          reportFromLoading(whileLoading);
        })
        .catch(() => {
          // A rejected search is a failed one too (as on Add Food), so the notice does not wait for it.
          if (!live) return;
          setFailed(true);
          reportFromLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, prepare]);

  const label = `Search for line ${String(row)}`;
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle p-3">
      <SearchInput
        label={label}
        placeholder="Search foods"
        value={query}
        onChange={changeQuery}
        autoFocus
        onKeyDown={(event) => {
          if (event.key === 'Escape' && query === '') onCancel();
        }}
      />
      {failed ? (
        <p className="text-[length:var(--text-sm)] text-fg-muted" role="status">
          {ROW_SEARCH_UNAVAILABLE_TEXT}
        </p>
      ) : null}
      {hits !== null && hits.length === 0 ? (
        <p className="text-[length:var(--text-sm)] text-fg-muted" role="status">
          {noMatchText(found?.text ?? query.trim())}
        </p>
      ) : null}
      {hits !== null && hits.length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label={`Matches for line ${String(row)}`}>
          {hits.map((hit) => {
            const preview = buildSnapshot(hit.food, defaultServing(hit.food));
            return (
              <li key={hit.id}>
                <Button
                  variant="ghost"
                  size="sm"
                  fullWidth
                  className="justify-start text-left"
                  aria-label={`Use ${hit.food.name}${hit.food.brand ? `, ${hit.food.brand}` : ''} for line ${String(row)}`}
                  onPress={() => {
                    onPick(hit);
                  }}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium text-fg">{hit.food.name}</span>
                    {preview ? (
                      <span className="truncate text-[length:var(--text-xs)] text-fg-muted">
                        {foodDetail(preview, energyUnit, numbersLight)}
                      </span>
                    ) : null}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
