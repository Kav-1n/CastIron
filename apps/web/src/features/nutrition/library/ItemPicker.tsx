/**
 * Adds a food to a recipe or saved meal, or changes the amount of one already there. A sheet with two steps: search
 * (the same local worker as the Add Food screen, so it works offline) and the amount (the shared serving fields, so the
 * grams, household units and live preview behave as everywhere else). It owns no write: `onSubmit` receives the
 * snapshot and the parent puts it in its draft.
 *
 * Saved meals are never offered (a meal holds foods, not meals), and `excludeKeys` keeps a recipe out of its own
 * ingredient list.
 */
import { useEffect, useEffectEvent, useState, type SyntheticEvent } from 'react';
import {
  buildSnapshot,
  defaultServing,
  snapshotLoggable,
  type LoggableFood,
  type ServingChoice,
} from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot, SnapshotItem } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { useCatalogStatus } from '@/db';
import { SearchInput } from '@/ui/TextField';
import { ServingFields, useServingDraft } from '../add/ServingFields';
import { ProvenancePill } from '../components/ProvenancePill';
import { foodDetail } from '../components/FoodRow';
import { getSearchClient, type FoodHit } from '../search/client';
import { catalogNoticeStatus, showCatalogLoadingBanner } from '../search/catalogBanner';
import { CatalogLoadingNotice } from '../search/CatalogLoadingNotice';
import { useCatalogSearchGateFor } from '../search/useCatalogSearchGate';
import { LIBRARY_COPY } from './copy';

/** Copied as `DEBOUNCE_MS` in `e2e/catalog-notice.spec.ts`, which holds this timer: change both. */
const DEBOUNCE_MS = 150;
const RESULT_LIMIT = 8;

interface Picked {
  readonly food: LoggableFood;
  readonly choice: ServingChoice;
}

export interface ItemPickerProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly excludeKeys?: readonly string[];
  /** An item whose amount is being changed (skips the search step). */
  readonly editing: SnapshotItem | null;
  readonly opener?: HTMLElement | null;
  readonly onSubmit: (snapshot: NutritionSnapshot) => void;
}

/** The food and amount of an item already in a list, or null for a quick add (nothing to re-scale). */
export function pickedFromItem(item: SnapshotItem): Picked | null {
  const food = snapshotLoggable(item);
  if (!food) return null;
  return { food, choice: { qty: item.qty, unit: item.unit, portionLabel: item.portionLabel } };
}

function Search({
  query,
  onQueryChange,
  excludeKeys,
  energyUnit,
  numbersLight,
  onPick,
}: {
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly excludeKeys: readonly string[];
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onPick: (picked: Picked) => void;
}) {
  const [found, setFound] = useState<{
    readonly text: string;
    readonly hits: readonly FoodHit[];
    /** Asked while the catalog was loading: once it is ready, the notice stays until a newer answer lands. */
    readonly whileLoading: boolean;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const catalog = useCatalogStatus();
  // A query answered while the catalog loaded runs again when it is ready (K65).
  const { prepare } = useCatalogSearchGateFor(catalog);
  const status = catalogNoticeStatus(catalog);
  const text = query.trim();
  // An answer asked while the catalog loaded never outlives its query: once the box is empty it is forgotten, so a
  // later query neither brings the notice back nor replays the old "No foods match" (same as Add Food's Search).
  if (text === '' && found?.whileLoading === true) setFound(null);
  const excluded = excludeKeys.join('|');
  const hits = text === '' || failed ? null : (found?.hits ?? null);
  // Read when a search is sent, so the search does not run again when the catalog goes from loading to error.
  const catalogIsLoading = useEffectEvent((): boolean => status === 'loading');
  const notice = showCatalogLoadingBanner({
    status,
    onSearchTab: true,
    query: text,
    answeredWhileLoading: found === null ? null : found.whileLoading,
    searchFailed: failed,
  });

  useEffect(() => {
    if (text === '') return undefined;
    let live = true;
    const timer = setTimeout(() => {
      const whileLoading = catalogIsLoading();
      const client = getSearchClient();
      prepare(client);
      client
        .search(text, { limit: RESULT_LIMIT * 3 })
        .then((result) => {
          // null: a newer query replaced this one.
          if (!live || result === null) return;
          if (client.failed) {
            setFailed(true);
            return;
          }
          setFound({
            text,
            hits: result.hits
              .filter(
                (hit): hit is FoodHit =>
                  hit.kind !== 'meal' && !excluded.split('|').includes(hit.id),
              )
              .slice(0, RESULT_LIMIT),
            whileLoading,
          });
        })
        .catch(() => {
          // A rejected search is a failed one too (as on Add Food), so the notice does not wait for it.
          if (live) setFailed(true);
        });
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, excluded, prepare]);

  return (
    <div className="flex flex-col gap-3">
      <SearchInput
        label={LIBRARY_COPY.pickerSearch}
        value={query}
        onChange={onQueryChange}
        autoFocus
      />
      {/* Below the box, so it never moves the field being typed in; above the answer it qualifies. */}
      {notice ? <CatalogLoadingNotice /> : null}
      {failed ? (
        <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {LIBRARY_COPY.pickerFailed}
        </p>
      ) : null}
      {hits !== null && hits.length === 0 ? (
        <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {LIBRARY_COPY.pickerNoResults}
        </p>
      ) : null}
      {hits !== null && hits.length > 0 ? (
        <ul
          aria-label={LIBRARY_COPY.pickerSearch}
          className="m-0 flex list-none flex-col gap-1 p-0"
        >
          {hits.map((hit) => {
            const preview = buildSnapshot(hit.food, defaultServing(hit.food));
            return (
              <li key={hit.id}>
                <Button
                  variant="ghost"
                  fullWidth
                  className="h-auto justify-start py-2 text-left"
                  onPress={() => {
                    onPick({ food: hit.food, choice: defaultServing(hit.food) });
                  }}
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-medium text-fg">{hit.food.name}</span>
                      <ProvenancePill source={hit.food.source} />
                    </span>
                    {hit.food.brand ? (
                      <span className="break-words text-[length:var(--text-xs)] text-fg-muted">
                        {hit.food.brand}
                      </span>
                    ) : null}
                    {preview ? (
                      <span className="text-[length:var(--text-xs)] text-fg-muted">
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
    </div>
  );
}

function Amount({
  picked,
  isEditing,
  energyUnit,
  numbersLight,
  onBack,
  onSubmit,
}: {
  readonly picked: Picked;
  readonly isEditing: boolean;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onBack: () => void;
  readonly onSubmit: (snapshot: NutritionSnapshot) => void;
}) {
  const draft = useServingDraft(picked.food, picked.choice);
  const [showErrors, setShowErrors] = useState(false);
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    // The sheet is portalled, but React still bubbles this submit to the editor's own <form> around it.
    event.stopPropagation();
    if (!draft.snapshot) {
      setShowErrors(true);
      return;
    }
    onSubmit(draft.snapshot);
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label={picked.food.name}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 text-[length:var(--text-base)] font-semibold break-words text-fg">
          {picked.food.name}
        </h3>
        <ProvenancePill source={picked.food.source} />
      </div>
      <ServingFields
        draft={draft}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        showErrors={showErrors || draft.qtyText !== ''}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onPress={onBack}>
          {isEditing ? LIBRARY_COPY.cancel : LIBRARY_COPY.pickerBack}
        </Button>
        <Button type="submit" variant="primary">
          {isEditing ? LIBRARY_COPY.pickerUpdate : LIBRARY_COPY.pickerAdd}
        </Button>
      </div>
    </form>
  );
}

function Body({
  editing,
  excludeKeys,
  energyUnit,
  numbersLight,
  onSubmit,
  onCancel,
}: {
  readonly editing: SnapshotItem | null;
  readonly excludeKeys: readonly string[];
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onSubmit: (snapshot: NutritionSnapshot) => void;
  readonly onCancel: () => void;
}) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Picked | null>(() =>
    editing ? pickedFromItem(editing) : null,
  );
  if (picked === null) {
    return (
      <Search
        query={query}
        onQueryChange={setQuery}
        excludeKeys={excludeKeys}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        onPick={setPicked}
      />
    );
  }
  return (
    <Amount
      picked={picked}
      isEditing={editing !== null}
      energyUnit={energyUnit}
      numbersLight={numbersLight}
      onBack={() => {
        if (editing) onCancel();
        else setPicked(null);
      }}
      onSubmit={onSubmit}
    />
  );
}

export function ItemPicker({
  isOpen,
  onOpenChange,
  title,
  energyUnit,
  numbersLight,
  excludeKeys = [],
  editing,
  opener,
  onSubmit,
}: ItemPickerProps) {
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={title} opener={opener ?? null}>
      <Body
        editing={editing}
        excludeKeys={excludeKeys}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        onSubmit={(snapshot) => {
          onSubmit(snapshot);
          onOpenChange(false);
        }}
        onCancel={() => {
          onOpenChange(false);
        }}
      />
    </Sheet>
  );
}
