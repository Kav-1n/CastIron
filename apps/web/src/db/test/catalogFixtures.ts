/**
 * Test-only data releases for the catalog loader: a manifest plus bundle files, hashed like B2's ETL, and a fake
 * same-origin server. The folder is excluded from coverage.
 */
import { MANIFEST_URL } from '../catalog.ts';
import type { CatalogExerciseRow, CatalogFoodRow } from '../schema.ts';
import { catalogExercise, catalogFood } from './helpers.ts';

export const TEST_COMMIT = '1932bd844ae839ec2d9bcdc95be43f49636ee0d4';
export const TEST_RELEASE = '2026-10-29';

export const FOODS_V1: readonly CatalogFoodRow[] = [catalogFood(1), catalogFood(2), catalogFood(3)];
export const EXERCISES_V1: readonly CatalogExerciseRow[] = [
  catalogExercise('fx:Back_Squat'),
  catalogExercise('fx:Bench_Press'),
];

export async function sha256(text: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
  );
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface ReleaseSpec {
  readonly foods?: readonly CatalogFoodRow[];
  readonly exercises?: readonly CatalogExerciseRow[];
  /** Replaces the foods bundle's bytes (the manifest hash follows unless `foodsSha` is set). */
  readonly foodsRaw?: string;
  readonly foodsSha?: string;
  readonly foodsCount?: number;
  readonly release?: string;
  readonly source?: 'full' | 'fixtures';
}

export interface ServedRelease {
  manifest: unknown;
  readonly files: Map<string, string>;
  readonly foodsUrl: string;
  readonly exercisesUrl: string;
}

/** The manifest and bundle files of one data release. */
export async function makeRelease(spec: ReleaseSpec = {}): Promise<ServedRelease> {
  const foodRows = spec.foods ?? FOODS_V1;
  const exerciseRows = spec.exercises ?? EXERCISES_V1;
  const foods =
    spec.foodsRaw ??
    JSON.stringify({ format: 1, release: TEST_RELEASE, count: foodRows.length, foods: foodRows });
  const exercises = JSON.stringify({
    format: 1,
    source: { repo: 'yuhonas/free-exercise-db', commit: TEST_COMMIT },
    count: exerciseRows.length,
    exercises: exerciseRows,
  });
  const foodsSha = spec.foodsSha ?? (await sha256(foods));
  const exercisesSha = await sha256(exercises);
  const release = spec.release ?? TEST_RELEASE;
  const foodsUrl = `/data/foods-generic.${foodsSha.slice(0, 8)}.json`;
  const exercisesUrl = `/data/exercises.${exercisesSha.slice(0, 8)}.json`;
  return {
    manifest: {
      format: 1,
      source: spec.source ?? 'fixtures',
      foods: { url: foodsUrl, sha256: foodsSha, count: spec.foodsCount ?? foodRows.length },
      exercises: { url: exercisesUrl, sha256: exercisesSha, count: exerciseRows.length },
      words: { url: '/data/words.0.json', sha256: 'b'.repeat(64), count: 7776 },
      blocklist: { url: '/data/blocklist.0.json', sha256: 'c'.repeat(64), count: 0 },
      upc: { release, shardCount: 1000, baseUrl: `/data/upc/${release}/` },
    },
    files: new Map([
      [foodsUrl, foods],
      [exercisesUrl, exercises],
    ]),
    foodsUrl,
    exercisesUrl,
  };
}

export interface FakeServer {
  readonly fetch: (url: string) => Promise<Response>;
  readonly requested: string[];
}

/** A fake same-origin server for one release; records every URL it was asked for. */
export function serveRelease(served: ServedRelease): FakeServer {
  const requested: string[] = [];
  return {
    requested,
    fetch: (url) => {
      requested.push(url);
      if (url === MANIFEST_URL)
        return Promise.resolve(new Response(JSON.stringify(served.manifest)));
      const body = served.files.get(url);
      return Promise.resolve(
        body === undefined ? new Response('', { status: 404 }) : new Response(body),
      );
    },
  };
}

export const noPause = (): Promise<void> => Promise.resolve();
