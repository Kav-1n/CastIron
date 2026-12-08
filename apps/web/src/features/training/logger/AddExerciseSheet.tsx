/**
 * Add Exercise & Swap Exercise sheet (PRD TR-1, TR-8, PG-8; B6a deliverables 3, 10, 21).
 *
 * - Header shows `GymSwitcher` when user has ≥ 2 gyms.
 * - `"Fits <gym>"` chip starts ON in a workout (remembered in memory for that workout by caller).
 * - Recent exercises appear first when query is empty in `'add'` mode.
 * - In `'replace'` mode (Swap sheet):
 *   - `"Suggested for <gym>"` calls `rankSubstitutes(target, lookup.values(), active, { limit: 8, minScore: SUBSTITUTE_MIN_SCORE, exclude, includeUnavailable })`.
 *   - Shows reason labels (`"Same movement"`, `"Same main muscles"`) and `"Needs …"` lines when unavailable.
 *   - `"Show all equipment"` reruns with `includeUnavailable: true`.
 *   - Shows `content.md` §6 empty state when no suggestions match.
 */
import { useMemo, useState } from 'react';
import {
  SUBSTITUTE_MIN_SCORE,
  fitsGym,
  missingFor,
  rankSubstitutes,
} from '@castiron/core/training';
import { useCatalogStatus } from '@/db';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { ToggleButton } from '@/ui/ToggleButton';
import { Sheet } from '@/ui/Dialog';
import { SearchInput } from '@/ui/TextField';
import { GymSwitcher } from '../components/GymSwitcher';
import {
  EQUIPMENT_LABELS,
  formatNeedsLine,
  GYM_COPY,
  MUSCLE_LABELS,
  SUBSTITUTE_REASON_LABELS,
  TRAINING_COPY,
} from '../copy';
import { useAllExercises, useRecentExerciseIds, type ExerciseRecord } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { getExerciseSearchIndex } from '../search';

export interface AddExerciseSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly mode: 'add' | 'replace';
  /** In `'replace'` mode, the exercise currently in the slot being replaced. */
  readonly targetExercise?: ExerciseRecord | null;
  /** Exercise IDs of other slots in the workout (excluded from swap suggestions). */
  readonly excludeIds?: readonly string[];
  /** Remembered in memory per workout (starts `true` during a workout). */
  readonly fitsOnly: boolean;
  readonly onFitsOnlyChange: (next: boolean) => void;
  readonly onPick: (exercise: ExerciseRecord) => void;
  readonly opener?: HTMLElement | null;
}

export function AddExerciseSheet({
  isOpen,
  onOpenChange,
  mode,
  targetExercise = null,
  excludeIds = [],
  fitsOnly,
  onFitsOnlyChange,
  onPick,
  opener,
}: AddExerciseSheetProps) {
  const catalogStatus = useCatalogStatus();
  const { exercises, byId } = useAllExercises();
  const recentIds = useRecentExerciseIds(8);
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();

  const openKey = isOpen ? `${mode}:${targetExercise?.id ?? ''}` : 'closed';
  const [prevOpenKey, setPrevOpenKey] = useState(openKey);
  const [query, setQuery] = useState('');
  const [showAllEquipment, setShowAllEquipment] = useState(false);

  if (prevOpenKey !== openKey) {
    setPrevOpenKey(openKey);
    if (isOpen) {
      setQuery('');
      setShowAllEquipment(false);
    }
  }

  const targetCandidate = useMemo(() => {
    if (mode !== 'replace' || !targetExercise) return null;
    return lookup.get(targetExercise.id) ?? null;
  }, [lookup, mode, targetExercise]);

  const suggestions = useMemo(() => {
    if (mode !== 'replace' || !targetCandidate) return [];
    return rankSubstitutes(targetCandidate, lookup.values(), activeGym, {
      limit: 8,
      minScore: SUBSTITUTE_MIN_SCORE,
      exclude: excludeIds,
      includeUnavailable: showAllEquipment,
    });
  }, [activeGym, excludeIds, lookup, mode, showAllEquipment, targetCandidate]);

  const searchResults = useMemo(() => {
    const index = getExerciseSearchIndex(exercises);
    return index
      .search(query, {
        fitsGym: fitsOnly ? activeGym : null,
        ...(mode === 'add' ? { recentIds } : {}),
      })
      .slice(0, 60);
  }, [activeGym, exercises, fitsOnly, mode, query, recentIds]);

  const title =
    mode === 'replace' && targetExercise ? `Replace ${targetExercise.name}` : 'Add exercise';

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      desktopMode="drawer"
      {...(opener !== undefined ? { opener } : {})}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <GymSwitcher />
          <ToggleButton isSelected={fitsOnly} onChange={onFitsOnlyChange}>
            {GYM_COPY.fitsGym(activeGym.name)}
          </ToggleButton>
        </div>

        {catalogStatus.status === 'loading' ? (
          <Banner variant="info">{TRAINING_COPY.catalogLoadingNotice}</Banner>
        ) : null}

        {mode === 'replace' && targetExercise ? (
          <section aria-labelledby="swap-suggested-heading" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                id="swap-suggested-heading"
                className="m-0 text-[length:var(--text-base)] font-semibold text-fg"
              >
                {GYM_COPY.suggestedFor(activeGym.name)}
              </h3>
              <ToggleButton isSelected={showAllEquipment} onChange={setShowAllEquipment}>
                {GYM_COPY.showAllEquipment}
              </ToggleButton>
            </div>

            {suggestions.length === 0 ? (
              <p className="m-0 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 text-[length:var(--text-sm)] text-fg-muted">
                {GYM_COPY.noSuggestions(activeGym.name, targetExercise.name)}
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle overflow-hidden rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-0">
                {suggestions.map((sug) => {
                  const ex = byId.get(sug.id);
                  if (!ex) return null;
                  const needs = sug.fits ? '' : formatNeedsLine(missingFor(ex, activeGym));
                  return (
                    <li key={sug.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onPick(ex);
                          onOpenChange(false);
                        }}
                        className="flex min-h-[56px] w-full flex-col items-start justify-center gap-0.5 px-3 py-2 text-left hover:bg-surface-interactive cursor-pointer"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-[length:var(--text-base)] font-medium text-fg">
                            {ex.name}
                          </span>
                          <span className="shrink-0 rounded-[var(--radius-full)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-accent-text">
                            {SUBSTITUTE_REASON_LABELS[sug.reason]}
                          </span>
                        </div>
                        <span className="text-[length:var(--text-xs)] text-fg-muted">
                          {EQUIPMENT_LABELS[ex.equipment]} ·{' '}
                          {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ')}
                        </span>
                        {needs ? (
                          <span className="text-[length:var(--text-xs)] text-warning-text">
                            {needs}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        <div className="flex flex-col gap-2">
          <SearchInput
            label="Search exercises"
            placeholder="Search by name or alias"
            value={query}
            onChange={setQuery}
          />

          {searchResults.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                No exercises match your search.
              </p>
              {fitsOnly ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onPress={() => {
                    onFitsOnlyChange(false);
                  }}
                >
                  {GYM_COPY.showAllEquipment}
                </Button>
              ) : null}
            </div>
          ) : (
            <ul
              aria-label="Exercises to pick"
              className="m-0 flex list-none flex-col divide-y divide-line-subtle overflow-hidden rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-0"
            >
              {searchResults.map((ex) => {
                const fits = fitsGym(ex, activeGym);
                const needs = fits ? '' : formatNeedsLine(missingFor(ex, activeGym));
                return (
                  <li key={ex.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onPick(ex);
                        onOpenChange(false);
                      }}
                      className="flex min-h-[56px] w-full flex-col items-start justify-center gap-0.5 px-3 py-2 text-left hover:bg-surface-interactive cursor-pointer"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[length:var(--text-base)] font-medium text-fg">
                          {ex.name}
                        </span>
                        <span className="shrink-0 rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
                          {EQUIPMENT_LABELS[ex.equipment]}
                        </span>
                      </div>
                      <span className="text-[length:var(--text-xs)] text-fg-muted">
                        {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ')}
                      </span>
                      {needs ? (
                        <span className="text-[length:var(--text-xs)] text-warning-text">
                          {needs}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
