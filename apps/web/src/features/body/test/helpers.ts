/**
 * Test support for the Body feature: a clean fake-indexeddb database per test and small record builders.
 * Test-only (the folder is excluded from coverage).
 */
import type { LengthUnit, MassUnit, TableRecord } from '@castiron/core/schema';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { closeDb, deleteDatabase, ensureMeta, getDb, put, type CastironDb } from '@/db';

/** Closes the handle, deletes the database and opens an empty one with its meta rows. */
export async function freshDb(): Promise<CastironDb> {
  closeDb();
  await deleteDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  return db;
}

let counter = 0;

/** A valid, unique UUIDv4. */
export function uuid(): string {
  counter += 1;
  const hex = counter.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

/** The fields `put('bodyMetrics', …)` takes for a weigh-in in kilograms. */
export function weighInFields(
  day: string,
  value: number,
  overrides: Partial<{
    id: string;
    unit: MassUnit;
    excludeFromTrend: boolean;
    note: string;
    loggedAt: number;
  }> = {},
) {
  return {
    id: overrides.id ?? uuid(),
    kind: 'weight' as const,
    day,
    loggedAt: overrides.loggedAt ?? Date.parse(`${day}T07:00:00Z`),
    measure: { value, unit: overrides.unit ?? 'kg' },
    note: overrides.note ?? '',
    excludeFromTrend: overrides.excludeFromTrend ?? false,
  };
}

export function waistFields(day: string, value: number, unit: LengthUnit = 'cm') {
  return {
    id: uuid(),
    kind: 'waist' as const,
    day,
    loggedAt: Date.parse(`${day}T07:00:00Z`),
    measure: { value, unit },
    note: '',
    excludeFromTrend: false,
  };
}

export async function putWeighIn(
  day: string,
  value: number,
  overrides: Parameters<typeof weighInFields>[2] = {},
) {
  return put('bodyMetrics', weighInFields(day, value, overrides));
}

/** Writes the settings row with Numbers-light, units and profile overrides. */
export async function putSettings(options: {
  readonly numbersLight?: boolean;
  readonly mass?: MassUnit;
  readonly length?: LengthUnit;
  readonly profile?: Partial<TableRecord<'settings'>['profile']>;
}) {
  const base = structuredClone(SETTINGS_DEFAULTS);
  await put('settings', {
    id: SINGLETON_IDS.settings,
    ...base,
    units: {
      ...base.units,
      ...(options.mass ? { mass: options.mass } : {}),
      ...(options.length ? { length: options.length } : {}),
    },
    wellbeing: { ...base.wellbeing, numbersLight: options.numbersLight ?? false },
    profile: { ...base.profile, ...options.profile },
  });
}

/**
 * Stand-in for a stored image. jsdom's Blob can't be structured-cloned into fake-indexeddb (the same limit
 * `db/hooks.test.tsx` documents), so a typed array plays the Blob; the stores never decode it.
 */
export function fakeJpeg(size = 8): Blob {
  const bytes = new Uint8Array(size);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  return bytes as unknown as Blob;
}

/**
 * jsdom has no canvas 2D context, and uPlot (the chart) draws on a timer after mount. This stand-in accepts every
 * drawing call, so the chart code runs without an "unhandled error" and the accessible table is what tests read.
 */
export function stubCanvas(): void {
  const context = new Proxy(
    {},
    {
      get: (_target, property) =>
        property === 'measureText' ? () => ({ width: 0 }) : () => undefined,
      set: () => true,
    },
  );
  // Assigned, not stubbed with `vi.stubGlobal`, so it survives `vi.unstubAllGlobals()` for uPlot's late timers.
  Object.assign(globalThis, {
    Path2D: class {
      moveTo() {}
      lineTo() {}
      closePath() {}
      rect() {}
      arc() {}
      bezierCurveTo() {}
      addPath() {}
    },
  });
  HTMLCanvasElement.prototype.getContext = (() =>
    context) as unknown as HTMLCanvasElement['getContext'];
}
