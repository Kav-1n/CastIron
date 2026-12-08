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
  GLYPH_HEAD_RADIUS,
  GLYPH_SIZE_FOR_DISC,
  MAX_GLYPH_MARKUP_BYTES,
  MOVEMENT_GLYPH_IDS,
  MOVEMENT_GLYPH_SHAPES,
  movementGlyphFor,
  movementGlyphMarkup,
  type MovementGlyphId,
} from './movementGlyphs';
import {
  MAX_EXTENT,
  MIN_EXTENT,
  auditGlyph,
  glyphBounds,
  glyphSpacingIssues,
  isDisc,
} from './movementGlyphAudit';

interface NodeFs {
  readonly existsSync: (path: URL) => boolean;
  readonly readFileSync: (path: URL, encoding: 'utf8') => string;
}
interface NodeZlib {
  readonly gzipSync: (data: string, options: { readonly level: number }) => Uint8Array;
}
const nodeFsSpecifier = 'node:' + 'fs';
const nodeZlibSpecifier = 'node:' + 'zlib';
const { existsSync, readFileSync } = (await import(nodeFsSpecifier)) as unknown as NodeFs;
const { gzipSync } = (await import(nodeZlibSpecifier)) as unknown as NodeZlib;

function glyph(
  movementPattern: MovementPattern | null,
  primaryMuscles: readonly Muscle[],
  trackingMode: TrackingMode = 'weightReps',
): MovementGlyphId {
  return movementGlyphFor({ movementPattern, primaryMuscles, trackingMode });
}

// Geometry audit (redraw round 3, filled silhouettes): the rules live in `movementGlyphAudit.ts` (closed
// clockwise subpaths of straight lines and circular arcs, every node on the quarter-unit grid inside
// 1.5..22.5; parts that meet overlap with a solid core of 1 unit or more, parts that do not keep 1.5 units
// apart along every exposed stretch; a drawing of 18 to 20.5 units centred on (12, 12)). The markup checks below add the house style:
// solid `currentColor` fill, no stroke attribute, no other fill, no colour literal, a byte cap.

/** House-style checks on serialized markup. */
function markupIssues(markup: string): string[] {
  const issues: string[] = [];
  for (const attribute of ['viewBox="0 0 24 24"', 'fill="currentColor"'])
    if (!markup.includes(attribute)) issues.push(`missing ${attribute}`);
  for (const [fill] of markup.matchAll(/fill="[^"]*"/g))
    if (fill !== 'fill="currentColor"') issues.push(`other fill: ${fill}`);
  for (const [stroke] of markup.matchAll(/stroke[a-z-]*="[^"]*"/g))
    issues.push(`stroke: ${stroke}`);
  if (/#|rgb\(|hsl\(/i.test(markup)) issues.push('colour literal');
  for (const [tag] of markup.matchAll(/<([a-z]+)/g))
    if (!['<svg', '<path', '<circle'].includes(tag)) issues.push(`element ${tag}`);
  if (Buffer.byteLength(markup) > MAX_GLYPH_MARKUP_BYTES)
    issues.push(`${String(Buffer.byteLength(markup))} bytes`);
  return issues;
}

const hasDrawing = (id: MovementGlyphId): boolean =>
  (MOVEMENT_GLYPH_IDS as readonly string[]).includes(id) && MOVEMENT_GLYPH_SHAPES[id].length > 0;

describe('movement glyph set', () => {
  it('has 14 to 17 ids, each with a drawing', () => {
    expect(MOVEMENT_GLYPH_IDS.length).toBeGreaterThanOrEqual(14);
    expect(MOVEMENT_GLYPH_IDS.length).toBeLessThanOrEqual(17);
    expect(new Set(MOVEMENT_GLYPH_IDS).size).toBe(MOVEMENT_GLYPH_IDS.length);
    for (const id of MOVEMENT_GLYPH_IDS) expect(hasDrawing(id)).toBe(true);
  });

  it.each(MOVEMENT_GLYPH_IDS)('%s: markup follows the house style and stays small', (id) => {
    expect(markupIssues(movementGlyphMarkup(id))).toEqual([]);
    // The largest size the badge renders.
    expect(markupIssues(movementGlyphMarkup(id, GLYPH_SIZE_FOR_DISC[56]))).toEqual([]);
  });

  it('draws every glyph differently', () => {
    const markups = MOVEMENT_GLYPH_IDS.map((id) => movementGlyphMarkup(id));
    expect(new Set(markups).size).toBe(markups.length);
  });

  it('keeps the whole set under 3 KB gzipped', () => {
    const all = MOVEMENT_GLYPH_IDS.map((id) => movementGlyphMarkup(id)).join('');
    expect(gzipSync(all, { level: 9 }).length).toBeLessThanOrEqual(3 * 1024);
  });

  it('serializes an optional size', () => {
    expect(movementGlyphMarkup('squat', 40)).toContain('width="40" height="40"');
    expect(/^<svg [^>]*>/.exec(movementGlyphMarkup('squat'))?.[0]).not.toContain(' width=');
  });

  it('puts an 18 to 20.5 unit figure at 65 to 75 % of each disc', () => {
    for (const [disc, size] of Object.entries(GLYPH_SIZE_FOR_DISC)) {
      for (const extent of [MIN_EXTENT, MAX_EXTENT]) {
        const inkPx = (extent * size) / 24;
        expect(inkPx / Number(disc)).toBeGreaterThanOrEqual(0.65);
        expect(inkPx / Number(disc)).toBeLessThanOrEqual(0.75);
      }
      // The glyph box fits inside the disc's 1 px border.
      expect(size).toBeLessThanOrEqual(Number(disc) - 2);
    }
  });

  it.each(MOVEMENT_GLYPH_IDS.filter((id) => id !== 'generic'))(
    '%s: one figure canon (one path and one head disc of the canon radius)',
    (id) => {
      const shapes = MOVEMENT_GLYPH_SHAPES[id];
      const discs = shapes.filter(isDisc);
      expect(discs).toHaveLength(1);
      expect(discs[0]?.[2]).toBe(GLYPH_HEAD_RADIUS);
      expect(shapes.filter((shape) => !isDisc(shape))).toHaveLength(1);
    },
  );
});

describe('movement glyph geometry (filled silhouettes on the 24 grid)', () => {
  it.each(MOVEMENT_GLYPH_IDS)('%s: clean closed outlines, fills the canvas, centred', (id) => {
    expect(auditGlyph(MOVEMENT_GLYPH_SHAPES[id])).toEqual([]);
    const { x0, y0, x1, y1 } = glyphBounds(MOVEMENT_GLYPH_SHAPES[id]);
    expect(Math.max(x1 - x0, y1 - y0)).toBeGreaterThanOrEqual(MIN_EXTENT);
    expect(Math.max(x1 - x0, y1 - y0)).toBeLessThanOrEqual(MAX_EXTENT);
  });

  it.each(MOVEMENT_GLYPH_IDS)('%s: parts overlap properly or keep a clear gap', (id) => {
    expect(glyphSpacingIssues(MOVEMENT_GLYPH_SHAPES[id])).toEqual([]);
  });

  it('catches every fault class it audits for (negative fixtures)', () => {
    // A clean square of the right size passes.
    expect(auditGlyph(['M2 2h20v20h-20Z'])).toEqual([]);
    // Clean outlines.
    expect(auditGlyph(['M4 4L4 4L8 8Z'])).toContain('repeated point (4, 4)');
    expect(auditGlyph(['M4 4h0.25v4Z'])).toContain('segment of 0.25 from (4, 4)');
    expect(auditGlyph(['M4 4L6 6L8 8L4 8Z'])).toContain('redundant node (6, 6)');
    expect(auditGlyph(['M1 4h4v4Z'])).toContain('subpath 0 leaves 1.5..22.5');
    expect(auditGlyph(['M4.3 4h4v4Z'])).toContain('(4.3, 4) off the quarter-unit grid');
    expect(auditGlyph(['M4 4c1 1 2 2 3 3Z'])).toContain('unsupported command c');
    expect(auditGlyph(['M4 4A2 3 0 0 1 8 4Z'])).toContain('elliptical arc to (8, 4)');
    expect(auditGlyph(['M4 4h4v4'])).toContain('subpath from (4, 4) not closed');
    expect(auditGlyph(['M4 4h4v4ZL6 6'])).toContain('drawing after Z at (6, 6)');
    // One winding: a counter-clockwise subpath would cut a hole where it overlaps.
    expect(auditGlyph(['M4 4v4h4Z'])).toContain(
      'subpath 0 winds counter-clockwise (it would cut a hole)',
    );
    // Discs.
    expect(auditGlyph([[12.1, 12, 2.25]])).toContain(
      'disc (12.1, 12, 2.25) off the quarter-unit grid',
    );
    expect(auditGlyph([[12, 12, 0]])).toContain('disc (12, 12, 0) has no radius');
    expect(auditGlyph([[2, 12, 2.25]])).toContain('disc (2, 12, 2.25) outside 1.5..22.5');
    // Fill and balance.
    expect(auditGlyph(['M6 11h12v2h-12Z'])).toEqual(['extent 12 under 18']);
    expect(auditGlyph(['M1.5 1.5h21v2h-21Z'])).toContain('extent 21 over 20.5');
    expect(auditGlyph(['M2 4h19.5v2h-19.5Z'])).toEqual(['centre (11.75, 5) off (12, 12)']);
    // Markup: solid currentColor, no stroke, no other fill, no colour literal, no other element.
    const squat = movementGlyphMarkup('squat');
    expect(markupIssues(squat)).toEqual([]);
    expect(markupIssues(squat.replace('<circle', '<circle fill="none"'))).toEqual([
      'other fill: fill="none"',
    ]);
    expect(markupIssues(squat.replace('<path', '<path stroke="currentColor"'))).toEqual([
      'stroke: stroke="currentColor"',
    ]);
    expect(markupIssues(squat.replace(' fill="currentColor"', ''))).toEqual([
      'missing fill="currentColor"',
    ]);
    expect(markupIssues(squat.replace('<circle', '<rect'))).toEqual(['element <rect']);
    expect(markupIssues(squat.replace('<path', '<path style="color:#000"'))).toContain(
      'colour literal',
    );
    // Spacing between parts: 1.25 fails, 1.5 passes; touching or a hairline overlap fails, a 1 unit core
    // passes.
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', 'M4 7.25h4v2h-4Z'])).toEqual([
      'gap 1.25 between shape 0.0 and shape 1.0',
    ]);
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', 'M4 7.5h4v2h-4Z'])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', 'M4 6h4v2h-4Z'])).toEqual([
      'gap 0 between shape 0.0 and shape 1.0',
    ]);
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', 'M4 5.5h4v2h-4Z'])).toEqual([
      'hairline join (core 0.5) between shape 0.0 and shape 1.0',
    ]);
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', 'M4 5h4v2h-4Z'])).toEqual([]);
    // Subpath granularity: two pieces of one path are measured like two shapes.
    expect(glyphSpacingIssues(['M4 4h4v2h-4ZM4 7h4v2h-4Z'])).toEqual([
      'gap 1 between shape 0.0 and shape 0.1',
    ]);
    // A disc against a path.
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', [6, 8.75, 2]])).toEqual([
      'gap 0.75 between shape 0.0 and shape 1',
    ]);
    expect(glyphSpacingIssues(['M4 4h4v2h-4Z', [6, 9.75, 2.25]])).toEqual([]);
    // A hairline join or a narrow gap that lies wholly inside a third part never shows in the ink.
    expect(glyphSpacingIssues(['M4 4h8v8h-8Z', 'M6 6h2v2h-2Z', 'M7.5 6h2v2h-2Z'])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h2v2h-2Z', 'M7 4h2v2h-2Z', 'M5 4h3v2h-3Z'])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h2v2h-2Z', 'M7 4h2v2h-2Z'])).toEqual([
      'gap 1 between shape 0.0 and shape 1.0',
    ]);
    // A narrow gap is measured all along the outlines: a third part that covers one end of a slit does not
    // excuse the rest (round 3's horizontal pull passed with a 1.25 unit slit between cable and legs).
    expect(glyphSpacingIssues(['M4 4h12v2h-12Z', 'M4 7.25h12v2h-12Z', 'M14 3h3v8h-3Z'])).toEqual([
      'gap 1.25 between shape 0.0 and shape 1.0',
    ]);
    // Round 3's horizontal pull itself (e1090b3): its legs (subpath 3) ran 1.25 units under the cable
    // (subpath 4); the old check measured one place only, which lay inside the torso.
    expect(
      glyphSpacingIssues([
        'M9.5 13.75 9.25 16.75A2.25 2.25 0 0 1 4.75 16.5L5 13.25A2.25 2.25 0 0 1 9.5 13.75ZM7.5 14 3.75 14.75A1.25 1.25 0 0 1 3.25 12.25L7 11.5A1.25 1.25 0 0 1 7.5 14ZM3.25 12.25 7.5 12A1.25 1.25 0 0 1 7.75 14.5L3.5 14.75A1.25 1.25 0 0 1 3.25 12.25ZM7 15.25 16.75 15.25A1.25 1.25 0 0 1 16.75 17.75L7 17.75A1.25 1.25 0 0 1 7 15.25ZM7.5 12.5h13v1.5h-13ZM19.5 9.5h2.5v8.25h-2.5Z',
        [7.75, 7.25, 2.25],
      ]),
    ).toEqual(['gap 1.25 between shape 0.3 and shape 0.4']);
    // Only the mouth of a joint may show (round 5): a run of exposed gap that starts right where the gap goes
    // under the third part, opens out at every step (an armpit), stays at least 1 unit wide and runs at most
    // 2 units. A tapering notch passes; a slow taper, a parallel notch and a crack fail.
    expect(
      glyphSpacingIssues(['M4 4h5v2h-5Z', 'M4 6.75 9 7.5 9 9.5 4 8.75Z', 'M3 3h4.5v8h-4.5Z']),
    ).toEqual([]);
    expect(
      glyphSpacingIssues(['M4 4h5v2h-5Z', 'M4 6.75 9 7.25 9 9.25 4 8.75Z', 'M3 3h4.5v8h-4.5Z']),
    ).toEqual(['gap 1.104 between shape 0.0 and shape 1.0']);
    expect(glyphSpacingIssues(['M4 4h5v2h-5Z', 'M4 7.25h5v2h-5Z', 'M3 3h4.5v8h-4.5Z'])).toEqual([
      'gap 1.25 between shape 0.0 and shape 1.0',
    ]);
    expect(glyphSpacingIssues(['M4 4h5v2h-5Z', 'M4 7.25h5v2h-5Z', 'M3 3h3.5v8h-3.5Z'])).toEqual([
      'gap 1.25 between shape 0.0 and shape 1.0',
    ]);
    expect(glyphSpacingIssues(['M4 4h5v2h-5Z', 'M4 6.75h5v2h-5Z', 'M3 3h4.5v8h-4.5Z'])).toEqual([
      'gap 0.75 between shape 0.0 and shape 1.0',
    ]);
    // Neon re-review 4's counter-examples, which round 4's pair-wide check let through: (A) a parallel
    // 1.75 × 1 unit slit covered at one end; (B) an exposed 1 unit slit far from the place a third part
    // covers on the same pair.
    expect(glyphSpacingIssues(['M4 4h6v2h-6Z', 'M4 7h6v2h-6Z', 'M4 3h4.25v7h-4.25Z'])).toEqual([
      'gap 1 between shape 0.0 and shape 1.0',
    ]);
    expect(
      glyphSpacingIssues(['M3 4h11v2h-11Z', 'M3 7h2v2h7v-2h0.5v3.5h-9.5Z', 'M2.5 3h3.5v8h-3.5Z']),
    ).toEqual(['gap 1 between shape 0.0 and shape 1.0']);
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
    expect(glyph('isolationLower', ['calves'])).toBe('legIsolation');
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
      ['calves', 'legIsolation'],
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
