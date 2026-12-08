/**
 * "Search again" for one multi-add review row (D1 `screens/food.md` Route 3, no-match row state and food swap): a
 * search box prefilled with the row's food name and up to five local matches. Picking one swaps the row's food and
 * keeps the parsed amount. Runs on the same local search worker as the Search tab, so it works offline.
 */
import { useEffect, useState } from 'react';
import { buildSnapshot, defaultServing } from '@castiron/core/nutrition';
import type { EnergyUnit } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { SearchInput } from '@/ui/TextField';
import { foodDetail } from '../components/FoodRow';
import { getSearchClient, type FoodHit } from '../search/client';
import { useCatalogSearchGate } from '../search/useCatalogSearchGate';
import { noMatchText } from './multiAdd';

/** Most candidates offered for one row. */
export const ROW_SEARCH_LIMIT = 5;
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
}

export function RowSearch({
  row,
  initialQuery,
  energyUnit,
  numbersLight,
  onPick,
  onCancel,
}: RowSearchProps) {
  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState<{
    readonly text: string;
    readonly hits: readonly FoodHit[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const { prepare } = useCatalogSearchGate();
  // An empty box shows nothing; the last results stay visible while a new search is debounced.
  const hits = query.trim() === '' || failed ? null : (found?.hits ?? null);

  useEffect(() => {
    const text = query.trim();
    if (text === '') return undefined;
    let live = true;
    const timer = setTimeout(() => {
      const client = getSearchClient();
      prepare(client);
      void client.search(text, { limit: ROW_SEARCH_LIMIT * 2 }).then((result) => {
        // null: a newer query replaced this one.
        if (!live || result === null) return;
        // A crashed or missing worker answers with no hits and sets `failed`; that is not "no match".
        if (client.failed) {
          setFailed(true);
          return;
        }
        setFound({
          text,
          hits: result.hits
            .filter((hit): hit is FoodHit => hit.kind !== 'meal')
            .slice(0, ROW_SEARCH_LIMIT),
        });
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
        onChange={setQuery}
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
