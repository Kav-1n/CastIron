// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  MOVEMENT_PATTERNS,
  MUSCLES,
  TRACKING_MODES,
  type MovementPattern,
  type Muscle,
  type TrackingMode,
} from '@castiron/core/schema';
import {
  MAX_GLYPH_MARKUP_BYTES,
  MOVEMENT_GLYPH_IDS,
  MOVEMENT_GLYPH_SHAPES,
  movementGlyphFor,
  movementGlyphMarkup,
  type MovementGlyphId,
} from './movementGlyphs';

interface NodeFs {
  readonly existsSync: (path: URL) => boolean;
  readonly readFileSync: (path: URL, encoding: 'utf8') => string;
}
const nodeFsSpecifier = 'node:' + 'fs';
const { existsSync, readFileSync } = (await import(nodeFsSpecifier)) as unknown as NodeFs;

function glyph(
  movementPattern: MovementPattern | null,
  primaryMuscles: readonly Muscle[],
  trackingMode: TrackingMode = 'weightReps',
): MovementGlyphId {
  return movementGlyphFor({ movementPattern, primaryMuscles, trackingMode });
}

const hasDrawing = (id: MovementGlyphId): boolean =>
  (MOVEMENT_GLYPH_IDS as readonly string[]).includes(id) && MOVEMENT_GLYPH_SHAPES[id].length > 0;

describe('movement glyph set', () => {
  it('has at most 17 ids, each with a drawing', () => {
    expect(MOVEMENT_GLYPH_IDS.length).toBeLessThanOrEqual(17);
    expect(new Set(MOVEMENT_GLYPH_IDS).size).toBe(MOVEMENT_GLYPH_IDS.length);
    for (const id of MOVEMENT_GLYPH_IDS) expect(hasDrawing(id)).toBe(true);
  });

  it.each(MOVEMENT_GLYPH_IDS)('%s: markup follows the house style and stays small', (id) => {
    const markup = movementGlyphMarkup(id);
    expect(markup).toContain('viewBox="0 0 32 32"');
    expect(markup).toContain('fill="none"');
    expect(markup).toContain('stroke="currentColor"');
    expect(markup).toContain('stroke-width="1.8"');
    expect(markup).toContain('stroke-linecap="round"');
    expect(markup).toContain('stroke-linejoin="round"');
    expect(markup).not.toMatch(/#|rgb\(|hsl\(/i);
    expect(Buffer.byteLength(markup)).toBeLessThanOrEqual(MAX_GLYPH_MARKUP_BYTES);
  });

  it('draws every glyph differently', () => {
    const markups = MOVEMENT_GLYPH_IDS.map((id) => movementGlyphMarkup(id));
    expect(new Set(markups).size).toBe(markups.length);
  });

  it('keeps every drawn coordinate inside the 32×32 box', () => {
    for (const id of MOVEMENT_GLYPH_IDS) {
      for (const shape of MOVEMENT_GLYPH_SHAPES[id]) {
        if (typeof shape !== 'string') {
          const [cx, cy, r] = shape;
          expect(cx - r).toBeGreaterThanOrEqual(0);
          expect(cy - r).toBeGreaterThanOrEqual(0);
          expect(cx + r).toBeLessThanOrEqual(32);
          expect(cy + r).toBeLessThanOrEqual(32);
        }
      }
    }
  });

  it('serializes an optional size', () => {
    expect(movementGlyphMarkup('squat', 40)).toContain('width="40" height="40"');
    expect(movementGlyphMarkup('squat')).not.toContain(' width=');
  });
});

describe('movementGlyphFor', () => {
  it('maps every movement pattern, with every first muscle, to a glyph that has a drawing', () => {
    for (const pattern of MOVEMENT_PATTERNS) {
      expect(hasDrawing(glyph(pattern, []))).toBe(true);
      for (const muscle of MUSCLES) expect(hasDrawing(glyph(pattern, [muscle]))).toBe(true);
    }
  });

  it('maps every muscle with no movement pattern, in every tracking mode, to a glyph that has a drawing', () => {
    for (const mode of TRACKING_MODES) {
      expect(hasDrawing(glyph(null, [], mode))).toBe(true);
      for (const muscle of MUSCLES) expect(hasDrawing(glyph(null, [muscle], mode))).toBe(true);
    }
  });

  it('gives each compound pattern, carry, core, conditioning and mobility its own glyph', () => {
    const own = [
      'squat',
      'hinge',
      'lunge',
      'horizontalPush',
      'verticalPush',
      'horizontalPull',
      'verticalPull',
      'carry',
      'core',
      'conditioning',
      'mobility',
    ] as const satisfies readonly MovementPattern[];
    for (const pattern of own) {
      expect(glyph(pattern, ['chest'])).toBe(pattern);
      expect(glyph(pattern, [])).toBe(pattern);
    }
  });

  it('draws isolationUpper by the first primary muscle', () => {
    expect(glyph('isolationUpper', ['biceps'])).toBe('curl');
    expect(glyph('isolationUpper', ['forearms'])).toBe('curl');
    expect(glyph('isolationUpper', ['triceps', 'chest'])).toBe('extension');
    expect(glyph('isolationUpper', ['shoulders'])).toBe('raise');
    expect(glyph('isolationUpper', ['chest'])).toBe('raise');
    expect(glyph('isolationUpper', [])).toBe('raise');
    // Only the first muscle counts.
    expect(glyph('isolationUpper', ['shoulders', 'biceps'])).toBe('raise');
  });

  it('draws isolationLower by the first primary muscle', () => {
    expect(glyph('isolationLower', ['calves'])).toBe('calfRaise');
    expect(glyph('isolationLower', ['quadriceps'])).toBe('legIsolation');
    expect(glyph('isolationLower', ['hamstrings'])).toBe('legIsolation');
    expect(glyph('isolationLower', ['abductors'])).toBe('legIsolation');
    expect(glyph('isolationLower', ['adductors'])).toBe('legIsolation');
    expect(glyph('isolationLower', [])).toBe('legIsolation');
  });

  it('draws a custom exercise (no pattern) by tracking mode, then by the first primary muscle', () => {
    const byMuscle: readonly [Muscle, MovementGlyphId][] = [
      ['quadriceps', 'squat'],
      ['glutes', 'hinge'],
      ['hamstrings', 'hinge'],
      ['lower-back', 'hinge'],
      ['chest', 'horizontalPush'],
      ['shoulders', 'verticalPush'],
      ['lats', 'verticalPull'],
      ['middle-back', 'horizontalPull'],
      ['traps', 'horizontalPull'],
      ['biceps', 'curl'],
      ['forearms', 'curl'],
      ['triceps', 'extension'],
      ['abdominals', 'core'],
      ['calves', 'calfRaise'],
      ['abductors', 'legIsolation'],
      ['adductors', 'legIsolation'],
      ['neck', 'generic'],
    ];
    expect(byMuscle.map(([muscle]) => muscle).sort()).toEqual([...MUSCLES].sort());
    for (const [muscle, expected] of byMuscle) expect(glyph(null, [muscle])).toBe(expected);
    expect(glyph(null, [])).toBe('generic');
    expect(glyph(null, ['chest', 'triceps'])).toBe('horizontalPush');
    // Distance and time work is conditioning whatever it trains.
    expect(glyph(null, ['chest'], 'distanceTime')).toBe('conditioning');
    expect(glyph(null, [], 'distanceTime')).toBe('conditioning');
    // Other tracking modes go by muscle.
    expect(glyph(null, ['abdominals'], 'time')).toBe('core');
    expect(glyph(null, ['quadriceps'], 'reps')).toBe('squat');
  });

  it('does not depend on anything but its three fields (pure, deterministic)', () => {
    const input = {
      movementPattern: 'isolationUpper',
      primaryMuscles: ['biceps'],
      trackingMode: 'weightReps',
    } as const;
    expect(movementGlyphFor(input)).toBe(movementGlyphFor({ ...input }));
    expect(movementGlyphFor({ ...input, movementPattern: null })).toBe('curl');
  });
});

interface CatalogRow {
  readonly id: string;
  readonly movementPattern: MovementPattern | null;
  readonly primaryMuscles: readonly Muscle[];
  readonly trackingMode: TrackingMode;
}

/** The fixture catalog `npm run data:ensure` builds; the committed fixture file when it has not run. */
function readFixtureCatalog(): readonly CatalogRow[] {
  const manifestUrl = new URL('../../../../public/data/manifest.json', import.meta.url);
  let file = new URL('../../../../../../tools/data/fixtures/exercises.json', import.meta.url);
  if (existsSync(manifestUrl)) {
    const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8')) as {
      readonly exercises: { readonly url: string };
    };
    const built = new URL(`../../../../public${manifest.exercises.url}`, import.meta.url);
    if (existsSync(built)) file = built;
  }
  return (JSON.parse(readFileSync(file, 'utf8')) as { readonly exercises: readonly CatalogRow[] })
    .exercises;
}

describe('fixture catalog', () => {
  it('draws every exercise with a glyph other than the generic fallback', () => {
    const catalog = readFixtureCatalog();
    expect(catalog.length).toBeGreaterThan(100);
    const generic = catalog.filter(
      (row) => glyph(row.movementPattern, row.primaryMuscles, row.trackingMode) === 'generic',
    );
    expect(generic.map((row) => row.id)).toEqual([]);
    const used = new Set(
      catalog.map((row) => glyph(row.movementPattern, row.primaryMuscles, row.trackingMode)),
    );
    // Most of the set is exercised by the catalog.
    expect(used.size).toBeGreaterThanOrEqual(12);
  });
});
