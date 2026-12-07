/**
 * Shared test support for the data layer: a clean database per test and small record builders. Test-only (the
 * folder is excluded from coverage).
 */
import Dexie from 'dexie';
import { closeChannels } from '../../lib/broadcast.ts';
import { resetLog } from '../../lib/log.ts';
import { resetBootSnapshot } from '../bootSnapshot.ts';
import { resetDiagnosticsForTests } from '../diagnostics.ts';
import { setForeignRetry } from '../housekeeping.ts';
import { closeDb, ensureMeta, getDb } from '../open.ts';
import {
  DB_NAME,
  type CastironDb,
  type CatalogExerciseRow,
  type CatalogFoodRow,
  type SyncIdentity,
} from '../schema.ts';
import { resetPersistenceRequest, type PutInput } from '../write.ts';

/** Closes every handle and deletes the database, then resets module state. */
export async function resetDatabase(extra: readonly Dexie[] = []): Promise<void> {
  for (const db of extra) db.close();
  closeDb();
  await Dexie.delete(DB_NAME);
  resetDiagnosticsForTests();
  resetBootSnapshot();
  resetPersistenceRequest();
  resetLog();
  setForeignRetry(null);
  closeChannels();
}

/** A fresh, open database with `meta.nodeId` and `meta.clock`. */
export async function freshDb(): Promise<CastironDb> {
  await resetDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  return db;
}

export const IDENTITY: SyncIdentity = {
  userId: '9b7e2a40-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
  username: 'lifter',
  dekGen: 1,
  deviceName: 'Test device',
  signedIn: true,
};

/** Stores `syncState.identity`, which makes writes enqueue. */
export async function signIn(db: CastironDb = getDb()): Promise<void> {
  await db.syncState.put({ key: 'identity', value: IDENTITY });
}

let counter = 0;

/** A deterministic, valid UUIDv4 for tests. */
export function testId(n: number = ++counter): string {
  const hex = n.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

export function water(
  overrides: Partial<PutInput<'waterLogs'>> = {},
  id: string = testId(),
): PutInput<'waterLogs'> {
  return {
    id,
    day: '2026-12-06',
    loggedAt: Date.parse('2026-12-06T12:00:00Z'),
    amount: { value: 500, unit: 'ml' },
    ...overrides,
  };
}

export function weight(
  value: number,
  overrides: Partial<PutInput<'bodyMetrics'>> = {},
  id: string = testId(),
): PutInput<'bodyMetrics'> {
  return {
    id,
    kind: 'weight',
    day: '2026-12-06',
    loggedAt: Date.parse('2026-12-06T07:00:00Z'),
    measure: { value, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
    ...overrides,
  };
}

/** Every row of every store, for "nothing changed" assertions. */
export async function dumpStores(
  db: CastironDb,
  stores: readonly string[],
): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const name of stores) out[name] = await db.table(name).toArray();
  return out;
}

/** A valid catalog food row (`key` is always `usda:<fdcId>`); see the parse check in catalog.test.ts. */
export function catalogFood(
  fdcId: number,
  overrides: Partial<CatalogFoodRow> = {},
): CatalogFoodRow {
  const key: CatalogFoodRow['key'] = `usda:${fdcId.toString()}` as CatalogFoodRow['key'];
  return {
    key,
    fdcId,
    source: 'foundation',
    name: `Food ${fdcId.toString()}`,
    aliases: [],
    category: null,
    basis: 'g',
    nutrients: { energyKcal: 100, proteinG: 10, fatG: 5, carbsG: 8, fiberG: 1 },
    portions: [],
    ...overrides,
  };
}

/** A valid catalog exercise row; see the parse check in catalog.test.ts. */
export function catalogExercise(
  id: string,
  overrides: Partial<CatalogExerciseRow> = {},
): CatalogExerciseRow {
  return {
    id,
    name: id.replace(/^fx:/, '').replace(/_/g, ' '),
    aliases: [],
    equipment: 'barbell',
    needs: [],
    loadType: 'barbell',
    trackingMode: 'weightReps',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: [],
    unilateral: false,
    anchor: null,
    kx: null,
    restClass: 'heavyCompound',
    defaultIncrement: { kg: 2.5, lb: 5 },
    bodyweightFraction: 0,
    instructions: ['Lift the weight.'],
    level: 'intermediate',
    mechanic: 'compound',
    force: 'push',
    ...overrides,
  };
}
