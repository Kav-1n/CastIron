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
  GLYPH_SIZE_FOR_DISC,
  MAX_GLYPH_MARKUP_BYTES,
  MOVEMENT_GLYPH_IDS,
  MOVEMENT_GLYPH_SHAPES,
  glyphStrokeWidth,
  movementGlyphFor,
  movementGlyphMarkup,
  type MovementGlyphId,
} from './movementGlyphs';
import {
  LIVE_MAX,
  LIVE_MIN,
  MIN_EXTENT,
  RECT_RADIUS,
  auditGlyph,
  glyphSpacingIssues,
} from './movementGlyphAudit';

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

// Geometry audit (Kavin's quality bar, tightened in redraw round 1 and after the Neon review): the rules
// live in `movementGlyphAudit.ts` (clean nodes on the half-unit grid inside 2..22; rings of r 2 or more;
// rounded rectangles of 4×4 or more; segment-level spacing of 3.7 units between strokes that do not meet,
// across subpaths and with no exception for a ring that touches some other stroke; joints of 30° or more;
// a figure of 19 to 20 units centred on (12, 12)). The markup checks below add the house style: no fills,
// no colour literals, every rectangle rounded with rx 2.

/** House-style checks on serialized markup. */
function markupIssues(markup: string): string[] {
  const issues: string[] = [];
  for (const attribute of [
    'viewBox="0 0 24 24"',
    'fill="none"',
    'stroke="currentColor"',
    'stroke-linecap="round"',
    'stroke-linejoin="round"',
  ])
    if (!markup.includes(attribute)) issues.push(`missing ${attribute}`);
  for (const [fill] of markup.matchAll(/fill="[^"]*"/g))
    if (fill !== 'fill="none"') issues.push(`filled shape: ${fill}`);
  if (/#|rgb\(|hsl\(/i.test(markup)) issues.push('colour literal');
  for (const [rect] of markup.matchAll(/<rect [^>]*>/g))
    if (!rect.includes(` rx="${String(RECT_RADIUS)}"`))
      issues.push(`rect without rx="${String(RECT_RADIUS)}"`);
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
    const markup = movementGlyphMarkup(id);
    expect(markupIssues(markup)).toEqual([]);
    expect(markup).toContain('stroke-width="2"');
  });

  it('draws every glyph differently', () => {
    const markups = MOVEMENT_GLYPH_IDS.map((id) => movementGlyphMarkup(id));
    expect(new Set(markups).size).toBe(markups.length);
  });

  it('serializes an optional size with a stroke that stays 2 px', () => {
    expect(movementGlyphMarkup('squat', 40)).toContain('width="40" height="40"');
    expect(movementGlyphMarkup('squat', 48)).toContain('stroke-width="1"');
    expect(movementGlyphMarkup('squat', 26)).toContain('stroke-width="1.846"');
    // Without a size the svg tag has no width (the rects inside have their own).
    expect(/^<svg [^>]*>/.exec(movementGlyphMarkup('squat'))?.[0]).not.toContain(' width=');
  });

  it('keeps the stroke at 2 px at every disc size (absolute stroke width)', () => {
    expect(glyphStrokeWidth(24)).toBe(2);
    for (const size of Object.values(GLYPH_SIZE_FOR_DISC))
      expect(glyphStrokeWidth(size) * (size / 24)).toBeCloseTo(2, 2);
  });

  it('puts a 19 to 20 unit figure at 70 to 75 % of each disc', () => {
    for (const [disc, size] of Object.entries(GLYPH_SIZE_FOR_DISC)) {
      for (const extent of [MIN_EXTENT, LIVE_MAX - LIVE_MIN]) {
        const inkPx = (extent * size) / 24 + 2;
        expect(inkPx / Number(disc)).toBeGreaterThanOrEqual(0.7);
        expect(inkPx / Number(disc)).toBeLessThanOrEqual(0.75);
      }
      // The glyph box fits inside the disc's 1 px border.
      expect(size).toBeLessThanOrEqual(Number(disc) - 2);
    }
  });
});

describe('movement glyph geometry (Lucide outline construction on the 24 grid)', () => {
  it.each(MOVEMENT_GLYPH_IDS)('%s: clean nodes, open rings, fills the live area, centred', (id) => {
    expect(auditGlyph(MOVEMENT_GLYPH_SHAPES[id])).toEqual([]);
  });

  it.each(MOVEMENT_GLYPH_IDS)('%s: strokes touch or keep a clear gap', (id) => {
    expect(glyphSpacingIssues(MOVEMENT_GLYPH_SHAPES[id])).toEqual([]);
  });

  it('catches every fault class it audits for (negative fixtures)', () => {
    // Clean paths.
    expect(auditGlyph(['M4 4L4 4L8 8'])).toContain('repeated point (4, 4)');
    expect(auditGlyph(['M4 4h0.25'])).toContain('segment of 0.25 from (4, 4)');
    expect(auditGlyph(['M4 4L6 6L8 8'])).toContain('redundant node (6, 6)');
    expect(auditGlyph(['M1 4h4'])).toContain('(1, 4) outside 2..22');
    expect(auditGlyph(['M4.3 4h4'])).toContain('(4.3, 4) off the half-unit grid');
    expect(auditGlyph(['M4 4c1 1 2 2 3 3'])).toContain('unsupported command c');
    expect(auditGlyph(['M4 4A2 3 0 0 1 8 4'])).toContain('elliptical arc to (8, 4)');
    expect(auditGlyph(['M3 4A9 9 0 0 1 21 4'])).toContain('arc from (3, 4) leaves 2..22');
    // Open rings: r 2 or more (a 2.3 px hole at the 32 px disc); r 1.5 and r 0 fail.
    expect(auditGlyph([[3, 12, 2]])).toContain('ring (3, 12, 2) outside 2..22');
    expect(auditGlyph(['M2 12h20', [12, 12, 1.5]])).toEqual(['ring (12, 12, 1.5) radius under 2']);
    expect(auditGlyph(['M2 12h20', [10, 5, 0]])).toContain('ring (10, 5, 0) radius under 2');
    expect(auditGlyph(['M2 12h20', [12, 12, 2]])).toEqual([]);
    // Rounded rectangles: 4×4 or more, inside the live area.
    expect(auditGlyph(['M2 12h20', [4, 6, 3, 12]])).toEqual(['rect (4, 6, 3, 12) under 4×4']);
    expect(auditGlyph(['M2 12h20', [1, 6, 4, 12]])).toEqual(['rect (1, 6, 4, 12) outside 2..22']);
    expect(auditGlyph(['M2 12h20', [4, 6, 4, 12]])).toEqual([]);
    // Fill and balance.
    expect(auditGlyph(['M6 12h12'])).toContain('extent 12 under 19');
    expect(auditGlyph(['M2 4h19'])).toContain('centre (11.5, 4) off (12, 12)');
    // Markup: no fills, no colour literals, every rectangle rounded.
    const squat = movementGlyphMarkup('squat');
    expect(markupIssues(squat)).toEqual([]);
    expect(markupIssues(squat.replace('<circle', '<circle fill="currentColor"'))).toEqual([
      'filled shape: fill="currentColor"',
    ]);
    expect(markupIssues(squat.replace(' fill="none"', ''))).toEqual(['missing fill="none"']);
    expect(markupIssues(squat.replace('currentColor', '#000'))).toContain('colour literal');
    expect(squat).toContain('<rect');
    expect(markupIssues(squat.replace(' rx="2"', ''))).toEqual(['rect without rx="2"']);
    // Spacing between separate strokes: 3.5 fails, 3.7 or more passes, strokes that meet pass.
    expect(glyphSpacingIssues(['M4 4h4', 'M4 7.5h4'])).toEqual([
      'gap 3.5 between shape 0.0 and shape 1.0',
    ]);
    expect(glyphSpacingIssues(['M4 4h4', 'M4 8h4'])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h4', 'M8 4v4'])).toEqual([]);
    // Subpath granularity: two pieces of one path are measured like two shapes.
    expect(glyphSpacingIssues(['M4 4h4M4 7h4'])).toEqual(['gap 3 between shape 0.0 and shape 0.1']);
    expect(glyphSpacingIssues(['M4 4h4M4 8h4'])).toEqual([]);
    // Inside one stroke: the two sides of a narrow outline.
    expect(glyphSpacingIssues(['M4 6h4v12H4z'])).toEqual([]);
    expect(glyphSpacingIssues(['M4 6h3v12H4z'])).toEqual(['gap 3 between shape 0.1 and shape 0.3']);
    // Rings and rectangles against strokes.
    expect(glyphSpacingIssues(['M4 4h4', [6, 10, 2]])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h4', [6, 9, 2]])).toEqual([
      'gap 3 between shape 0.0 and shape 1',
    ]);
    expect(glyphSpacingIssues(['M2 12h20', [4, 6, 4, 4]])).toEqual([
      'gap 2 between shape 0.0 and shape 1',
    ]);
    expect(glyphSpacingIssues(['M2 12h20', [4, 4, 4, 4]])).toEqual([]);
    // A weight that touches the hand is still measured against the torso (the old curl fault: 1 unit).
    expect(glyphSpacingIssues(['M4 4v16', 'M14 10H9', [7, 10, 2]])).toEqual([
      'gap 1 between shape 0.0 and shape 2',
    ]);
    expect(glyphSpacingIssues(['M2 4v16', 'M14 10H9', [7, 10, 2]])).toEqual([
      'gap 3 between shape 0.0 and shape 2',
    ]);
    // Joints: two straight strokes that meet at under 30° fold into a wedge.
    expect(glyphSpacingIssues(['M4 4l10 2M4 4h10'])).toEqual([
      'joint of 11.31° between shape 0.0 and shape 0.1',
    ]);
    expect(glyphSpacingIssues(['M4 4l10 6M4 4h10'])).toEqual([]);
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
