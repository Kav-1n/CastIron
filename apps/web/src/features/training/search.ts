/**
 * Main-thread instant exercise search with MiniSearch (B6a deliverable 3, PRD TR-1, PG-8).
 *
 * Loaded lazily inside training routes (never imported in the initial bundle).
 * Tokenizes with B2's `tokenizeSearchText` / `normalizeSearchText`, supports prefix and
 * 1-edit fuzzy matching over name + aliases, and filters by muscle, equipment, custom-only,
 * and active gym fit (`fitsGym`).
 */
import MiniSearch from 'minisearch';
import type { Equipment, Muscle } from '@castiron/core/schema';
import { normalizeSearchText, tokenizeSearchText } from '@castiron/core/text';
import { fitsGym, type GymLike } from '@castiron/core/training';
import { listAllExercises, type ExerciseRecord } from './data';

export interface ExerciseSearchFilters {
  readonly muscle?: Muscle | null;
  readonly equipment?: Equipment | null;
  readonly customOnly?: boolean;
  /** When non-null, keeps only exercises passing `fitsGym(ex, fitsGymProfile)`. */
  readonly fitsGym?: GymLike | null;
  /** Include archived custom exercises? Default `false` (archived leave search and pickers). */
  readonly includeArchived?: boolean;
  /** Optional recent exercise ids to rank first when query is empty. */
  readonly recentIds?: readonly string[];
}

interface IndexedExerciseDoc {
  readonly id: string;
  readonly name: string;
  readonly aliasesText: string;
}

export class ExerciseSearchIndex {
  private readonly mini: MiniSearch<IndexedExerciseDoc>;
  private readonly byId: Map<string, ExerciseRecord>;
  private readonly activeList: ExerciseRecord[];

  constructor(exercises: readonly ExerciseRecord[]) {
    this.mini = new MiniSearch<IndexedExerciseDoc>({
      fields: ['name', 'aliasesText'],
      idField: 'id',
      tokenize: tokenizeSearchText,
      processTerm: (term) => {
        const normalized = normalizeSearchText(term);
        return normalized.length > 0 ? normalized : null;
      },
      searchOptions: {
        boost: { name: 3, aliasesText: 2 },
        prefix: true,
        fuzzy: (term) => (term.length >= 3 ? 1 : false),
        combineWith: 'AND',
      },
    });

    this.byId = new Map();
    this.activeList = [];
    const docs: IndexedExerciseDoc[] = [];

    for (const ex of exercises) {
      this.byId.set(ex.id, ex);
      if (!ex.archived) {
        this.activeList.push(ex);
        docs.push({
          id: ex.id,
          name: ex.name,
          aliasesText: ex.aliases.join(' '),
        });
      }
    }

    this.activeList.sort((a, b) => a.name.localeCompare(b.name));
    this.mini.addAll(docs);
  }

  search(query: string, filters: ExerciseSearchFilters = {}): ExerciseRecord[] {
    const trimmed = normalizeSearchText(query);
    let candidates: ExerciseRecord[];

    if (trimmed.length === 0) {
      candidates = filters.includeArchived
        ? [...this.byId.values()].sort((a, b) => a.name.localeCompare(b.name))
        : this.activeList;
    } else {
      const hits = this.mini.search(trimmed);
      candidates = [];
      for (const hit of hits) {
        const ex = this.byId.get(String(hit.id));
        if (ex !== undefined) candidates.push(ex);
      }
    }

    const filtered = candidates.filter((ex) => matchesFilters(ex, filters));

    if (trimmed.length === 0 && filters.recentIds && filters.recentIds.length > 0) {
      const rank = new Map<string, number>();
      filters.recentIds.forEach((id, i) => {
        if (!rank.has(id)) rank.set(id, i);
      });
      return [...filtered].sort((a, b) => {
        const ra = rank.get(a.id);
        const rb = rank.get(b.id);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.name.localeCompare(b.name);
      });
    }

    return filtered;
  }
}

export function matchesFilters(ex: ExerciseRecord, filters: ExerciseSearchFilters): boolean {
  if (!filters.includeArchived && ex.archived) return false;
  if (filters.customOnly && !ex.isCustom) return false;
  if (filters.equipment != null && ex.equipment !== filters.equipment) return false;
  if (filters.muscle != null) {
    const hasMuscle =
      ex.primaryMuscles.includes(filters.muscle) || ex.secondaryMuscles.includes(filters.muscle);
    if (!hasMuscle) return false;
  }
  if (filters.fitsGym != null && !fitsGym(ex, filters.fitsGym)) {
    return false;
  }
  return true;
}

// Module-level cached index for `searchExercises` convenience export.
let cachedIndex: ExerciseSearchIndex | null = null;
let cachedSignature = '';

function signatureOf(exercises: readonly ExerciseRecord[]): string {
  // Fast signature covering count, custom edits/archives, and catalog ids.
  let hash = exercises.length;
  for (const ex of exercises) {
    if (ex.isCustom) {
      hash = (hash * 31 + ex.name.length + (ex.archived ? 1 : 0) + ex.aliases.length) | 0;
    }
  }
  return `${String(exercises.length)}:${String(hash)}:${exercises[0]?.id ?? ''}:${exercises.at(-1)?.id ?? ''}`;
}

/** Builds or reuses an `ExerciseSearchIndex` for a given exercise list. */
export function getExerciseSearchIndex(exercises: readonly ExerciseRecord[]): ExerciseSearchIndex {
  const sig = signatureOf(exercises);
  if (cachedIndex !== null && cachedSignature === sig) {
    return cachedIndex;
  }
  cachedIndex = new ExerciseSearchIndex(exercises);
  cachedSignature = sig;
  return cachedIndex;
}

/** Clears the cached index (for tests). */
export function resetExerciseSearchIndexForTests(): void {
  cachedIndex = null;
  cachedSignature = '';
}

/**
 * Searches the exercise library (catalog + live non-archived custom exercises) by query and filters.
 * Exported from `features/training/index.ts` for B6b and the add-exercise sheet.
 */
export async function searchExercises(
  query: string,
  filters: ExerciseSearchFilters = {},
  exercises?: readonly ExerciseRecord[],
): Promise<ExerciseRecord[]> {
  const source = exercises ?? (await listAllExercises());
  return getExerciseSearchIndex(source).search(query, filters);
}
