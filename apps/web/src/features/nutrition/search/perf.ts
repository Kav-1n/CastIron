/**
 * Food search performance harness (B5a, spec: p95 < 50 ms over ≥ 200 mixed queries on a 13,600-food catalog in a
 * real browser). It builds a deterministic synthetic catalog, derives mixed queries (prefixes, whole words,
 * multi-word, typos, diacritics, case) from any list of food names, and times the real {@link FoodSearchEngine}
 * with an in-memory source. Nothing here ships: only tests and the Chromium E2E entry (`perfEntry.ts`) import it.
 */
import type { CatalogFood } from '@castiron/core/schema';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- test-only harness: it times the worker's engine in-process and never ships in the app bundle.
import { FoodSearchEngine, type SearchSource } from '@/workers/search.worker';

/** The catalog size the spec measures against (USDA generic foods, ADR 0005). */
export const PERF_CATALOG_SIZE = 13_600;

/** Queries timed by default (the spec asks for at least 200). */
export const PERF_QUERY_COUNT = 240;

/** Untimed queries run first so the JIT has warmed up before measuring. */
export const PERF_WARMUP_COUNT = 20;

/** A small, fast, seeded PRNG (mulberry32): the same seed gives the same catalog and queries everywhere. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
}

const BASES = [
  'chicken',
  'beef',
  'pork',
  'turkey',
  'salmon',
  'tuna',
  'cod',
  'shrimp',
  'rice',
  'oats',
  'quinoa',
  'barley',
  'yogurt',
  'cheese',
  'milk',
  'butter',
  'apple',
  'banana',
  'orange',
  'pear',
  'grapes',
  'mango',
  'spinach',
  'broccoli',
  'carrot',
  'tomato',
  'onion',
  'garlic',
  'potato',
  'sweet potato',
  'bread',
  'pasta',
  'noodles',
  'egg',
  'tofu',
  'lentils',
  'chickpeas',
  'black beans',
  'almonds',
  'peanuts',
  'walnuts',
  'avocado',
  'mushrooms',
  'strawberries',
  'blueberries',
  'jalapeño',
  'crème fraîche',
  'açaí',
  'pâté',
  'piña colada',
] as const;

const FORMS = [
  'breast',
  'thigh',
  'fillet',
  'slices',
  'flakes',
  'sauce',
  'salad',
  'soup',
  'stew',
  'sandwich',
  'bar',
  'powder',
  'spread',
  'juice',
  'chips',
  'patty',
] as const;

const MODIFIERS = [
  'raw',
  'cooked',
  'boiled',
  'roasted',
  'grilled',
  'fried',
  'baked',
  'canned',
  'frozen',
  'dried',
  'smoked',
  'steamed',
  'with salt',
  'without salt',
  'low fat',
  'whole',
  'skinless',
  'unsweetened',
  'sweetened',
  'enriched',
] as const;

const CATEGORIES = [
  'Poultry Products',
  'Beef Products',
  'Finfish and Shellfish Products',
  'Cereal Grains and Pasta',
  'Dairy and Egg Products',
  'Fruits and Fruit Juices',
  'Vegetables and Vegetable Products',
  'Legumes and Legume Products',
  'Nut and Seed Products',
  'Baked Products',
] as const;

const SOURCES: readonly CatalogFood['source'][] = ['sr', 'foundation', 'fndds'];

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A deterministic catalog of `size` generic foods shaped like the shipped bundle's rows. */
export function syntheticCatalog(size: number = PERF_CATALOG_SIZE, seed = 0x5eed): CatalogFood[] {
  const random = seededRandom(seed);
  const foods: CatalogFood[] = [];
  for (let index = 0; index < size; index += 1) {
    const base = pick(random, BASES);
    const form = pick(random, FORMS);
    const first = pick(random, MODIFIERS);
    const second = pick(random, MODIFIERS);
    const parts = [capitalize(base), form, first];
    if (second !== first && random() < 0.6) parts.push(second);
    const aliases = random() < 0.5 ? [base, `${first} ${base}`] : [];
    const proteinG = round1(random() * 30);
    const carbsG = round1(random() * 70);
    const fatG = round1(random() * 25);
    const fdcId = 1_000_000 + index;
    foods.push({
      key: `usda:${fdcId}`,
      fdcId,
      source: pick(random, SOURCES),
      name: parts.join(', '),
      aliases,
      category: pick(random, CATEGORIES),
      basis: 'g',
      nutrients: {
        energyKcal: Math.round(proteinG * 4 + carbsG * 4 + fatG * 9),
        proteinG,
        carbsG,
        fatG,
      },
      portions: [],
    });
  }
  return foods;
}

/** Strips diacritics, as a user typing on a plain keyboard would ("jalapeño" → "jalapeno"). */
export function plainLetters(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** One typo: drops, doubles or swaps a letter of a word of 4 or more letters. */
export function typo(word: string, random: () => number): string {
  if (word.length < 4) return word;
  const at = 1 + Math.floor(random() * (word.length - 2));
  const kind = Math.floor(random() * 3);
  if (kind === 0) return word.slice(0, at) + word.slice(at + 1);
  if (kind === 1) return word.slice(0, at) + (word[at] ?? '') + word.slice(at);
  return word.slice(0, at - 1) + (word[at] ?? '') + (word[at - 1] ?? '') + word.slice(at + 1);
}

function wordsOf(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= 3);
}

/**
 * `count` mixed queries drawn from `names`: 2–4 letter prefixes (search-as-you-type), whole words, two-word
 * queries, one-typo words, diacritics typed plainly, and upper-case words, in a fixed rotation.
 */
export function perfQueries(
  names: readonly string[],
  count: number = PERF_QUERY_COUNT,
  seed = 0xc0ffee,
): string[] {
  const random = seededRandom(seed);
  const pool = names.map(wordsOf).filter((words) => words.length > 0);
  if (pool.length === 0) throw new Error('perfQueries needs names with words');
  const accented = [...new Set(pool.flat().filter((word) => plainLetters(word) !== word))];
  const queries: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const words = pick(random, pool);
    const word = pick(random, words);
    switch (index % 6) {
      case 0:
        queries.push(word.slice(0, 2 + Math.floor(random() * 3)));
        break;
      case 1:
        queries.push(word);
        break;
      case 2:
        queries.push(words.length > 1 ? `${word} ${pick(random, words)}` : word);
        break;
      case 3:
        queries.push(typo(word, random));
        break;
      case 4:
        queries.push(plainLetters(accented.length > 0 ? pick(random, accented) : word));
        break;
      default:
        queries.push(word.toUpperCase());
    }
  }
  return queries;
}

/** The value at fraction `p` (0–1) of ascending `sorted`, by nearest rank. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(p * sorted.length)));
  return sorted[rank - 1] ?? 0;
}

export interface SearchPerfResult {
  readonly foods: number;
  readonly queries: number;
  /** Building the index from the in-memory catalog, in ms. */
  readonly buildMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly meanMs: number;
}

/** An in-memory search source holding only catalog foods. */
export function memorySource(foods: readonly CatalogFood[]): SearchSource {
  return {
    listCatalogFoods: () => Promise.resolve(foods),
    listCustomFoods: () => Promise.resolve([]),
    listRecipes: () => Promise.resolve([]),
    listSavedMeals: () => Promise.resolve([]),
    getFoodCache: () => Promise.resolve(undefined),
  };
}

/** Builds the real search index over `foods` and times each query with the app's default options. */
export async function runSearchPerf(
  foods: readonly CatalogFood[],
  queries: readonly string[],
  now: () => number = () => performance.now(),
): Promise<SearchPerfResult> {
  const engine = new FoodSearchEngine(memorySource(foods));
  const started = now();
  await engine.init();
  const buildMs = now() - started;
  for (const query of queries.slice(0, PERF_WARMUP_COUNT)) engine.search(query);
  const times = queries.map((query) => {
    const start = now();
    engine.search(query);
    return now() - start;
  });
  const sorted = [...times].sort((a, b) => a - b);
  const total = times.reduce((sum, time) => sum + time, 0);
  return {
    foods: engine.size(),
    queries: times.length,
    buildMs,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted.at(-1) ?? 0,
    meanMs: times.length === 0 ? 0 : total / times.length,
  };
}
