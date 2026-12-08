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
  type GlyphShape,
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

// ---------------------------------------------------------------------------------------------------
// Geometry audit (Kavin's quality bar for the glyphs): straight lines and circles only, no repeated or
// redundant nodes, no tiny segments, half-unit coordinates, 1 unit of padding, and separate elements
// either joined or at least 2 units apart (1 unit for the head dot, as in Lucide's person icons).

type Point = readonly [number, number];
interface Segment {
  readonly a: Point;
  readonly b: Point;
}
const STROKE = 2;
const PAD_MIN = 2; // stroke half-width 1 + 1 unit of padding
const PAD_MAX = 22;

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);
const pt = ([x, y]: Point): string => `(${fmt(x)}, ${fmt(y)})`;
const onHalfGrid = (n: number): boolean => Number.isInteger(n * 2);
const inside = (n: number): boolean => n >= PAD_MIN && n <= PAD_MAX;

/** Parses the commands the glyphs use (M L H V, absolute and relative) into segments. */
function parsePath(d: string): { segments: Segment[]; subpaths: Point[][]; issues: string[] } {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  const segments: Segment[] = [];
  const subpaths: Point[][] = [];
  const issues: string[] = [];
  let cmd = '';
  let at: Point = [0, 0];
  let i = 0;
  const num = (): number => Number(tokens[i++]);
  while (i < tokens.length) {
    const token = tokens[i] ?? '';
    if (/[A-Za-z]/.test(token)) {
      cmd = token;
      i += 1;
      if (!'MLHVmlhv'.includes(cmd)) {
        issues.push(`unsupported command ${cmd}`);
        return { segments, subpaths, issues };
      }
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? at[0] : 0;
    const oy = rel ? at[1] : 0;
    let next: Point;
    switch (cmd.toUpperCase()) {
      case 'M':
        at = [num() + ox, num() + oy];
        subpaths.push([at]);
        cmd = rel ? 'l' : 'L';
        continue;
      case 'H':
        next = [num() + ox, at[1]];
        break;
      case 'V':
        next = [at[0], num() + oy];
        break;
      default:
        next = [num() + ox, num() + oy];
    }
    segments.push({ a: at, b: next });
    subpaths.at(-1)?.push(next);
    at = next;
  }
  return { segments, subpaths, issues };
}

function auditGlyph(shapes: readonly GlyphShape[]): string[] {
  const issues: string[] = [];
  for (const shape of shapes) {
    if (typeof shape !== 'string') {
      const [cx, cy, r] = shape;
      if (![cx, cy, r].every(onHalfGrid))
        issues.push(`circle ${pt([cx, cy])} off the half-unit grid`);
      if (!inside(cx - r) || !inside(cx + r) || !inside(cy - r) || !inside(cy + r))
        issues.push(`circle (${fmt(cx)}, ${fmt(cy)}, ${fmt(r)}) outside 2..22`);
      continue;
    }
    const { subpaths, issues: parseIssues } = parsePath(shape);
    issues.push(...parseIssues);
    for (const points of subpaths) {
      points.forEach((p, k) => {
        if (!onHalfGrid(p[0]) || !onHalfGrid(p[1])) issues.push(`${pt(p)} off the half-unit grid`);
        if (!inside(p[0]) || !inside(p[1])) issues.push(`${pt(p)} outside 2..22`);
        const prev = points[k - 1];
        if (prev === undefined) return;
        const length = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        if (length === 0) issues.push(`repeated point ${pt(p)}`);
        else if (length < 0.5) issues.push(`segment of ${fmt(length)} from ${pt(prev)}`);
        const before = points[k - 2];
        if (before === undefined || length === 0) return;
        const cross =
          (prev[0] - before[0]) * (p[1] - prev[1]) - (prev[1] - before[1]) * (p[0] - prev[0]);
        const dot =
          (prev[0] - before[0]) * (p[0] - prev[0]) + (prev[1] - before[1]) * (p[1] - prev[1]);
        if (Math.abs(cross) < 1e-9 && dot > 0) issues.push(`redundant node ${pt(prev)}`);
      });
    }
  }
  return issues;
}

function pointToSegment(p: Point, { a, b }: Segment): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segmentsCross(s: Segment, t: Segment): boolean {
  const side = (p: Point, q: Point, r: Point): number =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return (
    side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < 0 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < 0
  );
}

function segmentToSegment(s: Segment, t: Segment): number {
  if (segmentsCross(s, t)) return 0;
  return Math.min(
    pointToSegment(s.a, t),
    pointToSegment(s.b, t),
    pointToSegment(t.a, s),
    pointToSegment(t.b, s),
  );
}

type Circle = readonly [number, number, number];

function circleToSegment([cx, cy, r]: Circle, s: Segment): number {
  const near = pointToSegment([cx, cy], s);
  const far = Math.max(Math.hypot(s.a[0] - cx, s.a[1] - cy), Math.hypot(s.b[0] - cx, s.b[1] - cy));
  if (r < near) return near - r;
  return r > far ? r - far : 0;
}

function circleToCircle([x1, y1, r1]: Circle, [x2, y2, r2]: Circle): number {
  const d = Math.hypot(x2 - x1, y2 - y1);
  if (d >= r1 + r2) return d - r1 - r2;
  return d <= Math.abs(r1 - r2) ? Math.abs(r1 - r2) - d : 0;
}

/** Distance between the centre lines of two shapes. */
function shapeDistance(p: GlyphShape, q: GlyphShape): number {
  if (typeof p !== 'string' && typeof q !== 'string') return circleToCircle(p, q);
  if (typeof p !== 'string' || typeof q !== 'string') {
    const circle = typeof p === 'string' ? (q as Circle) : p;
    const path = typeof p === 'string' ? p : (q as string);
    return Math.min(...parsePath(path).segments.map((s) => circleToSegment(circle, s)));
  }
  const ps = parsePath(p).segments;
  const qs = parsePath(q).segments;
  return Math.min(...ps.flatMap((s) => qs.map((t) => segmentToSegment(s, t))));
}

const isHeadDot = (shape: GlyphShape): boolean => typeof shape !== 'string' && shape[2] <= 1;

function glyphSpacingIssues(shapes: readonly GlyphShape[]): string[] {
  const issues: string[] = [];
  shapes.forEach((p, i) => {
    shapes.slice(i + 1).forEach((q, k) => {
      const d = shapeDistance(p, q);
      if (d < 1e-9) return; // joined (a hand on a bar, a body on its equipment)
      const gap = d - STROKE;
      const need = isHeadDot(p) || isHeadDot(q) ? 1 : 2;
      if (gap < need - 1e-9)
        issues.push(`gap ${fmt(gap)} between shapes ${String(i)} and ${String(i + k + 1)}`);
    });
  });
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
    expect(markup).toContain('viewBox="0 0 24 24"');
    expect(markup).toContain('fill="none"');
    expect(markup).toContain('stroke="currentColor"');
    expect(markup).toContain('stroke-width="2"');
    expect(markup).toContain('stroke-linecap="round"');
    expect(markup).toContain('stroke-linejoin="round"');
    expect(markup).not.toMatch(/#|rgb\(|hsl\(/i);
    expect(Buffer.byteLength(markup)).toBeLessThanOrEqual(MAX_GLYPH_MARKUP_BYTES);
  });

  it('draws every glyph differently', () => {
    const markups = MOVEMENT_GLYPH_IDS.map((id) => movementGlyphMarkup(id));
    expect(new Set(markups).size).toBe(markups.length);
  });

  it('serializes an optional size', () => {
    expect(movementGlyphMarkup('squat', 40)).toContain('width="40" height="40"');
    expect(movementGlyphMarkup('squat')).not.toContain(' width=');
  });
});

describe('movement glyph geometry (Lucide grid: 24×24, stroke 2, 1 unit of padding)', () => {
  it.each(MOVEMENT_GLYPH_IDS)(
    '%s: clean nodes on the half-unit grid inside the padded canvas',
    (id) => {
      expect(auditGlyph(MOVEMENT_GLYPH_SHAPES[id])).toEqual([]);
    },
  );

  it.each(MOVEMENT_GLYPH_IDS)('%s: separate elements touch or keep their distance', (id) => {
    expect(glyphSpacingIssues(MOVEMENT_GLYPH_SHAPES[id])).toEqual([]);
  });

  it('catches the faults it audits for', () => {
    expect(auditGlyph(['M4 4L4 4L8 8'])).toContain('repeated point (4, 4)');
    expect(auditGlyph(['M4 4h0.25'])).toContain('segment of 0.25 from (4, 4)');
    expect(auditGlyph(['M4 4L6 6L8 8'])).toContain('redundant node (6, 6)');
    expect(auditGlyph(['M1 4h4'])).toContain('(1, 4) outside 2..22');
    expect(auditGlyph(['M4.3 4h4'])).toContain('(4.3, 4) off the half-unit grid');
    expect(auditGlyph(['M4 4c1 1 2 2 3 3'])).toContain('unsupported command c');
    expect(auditGlyph([[3, 12, 2]])).toContain('circle (3, 12, 2) outside 2..22');
    expect(glyphSpacingIssues(['M4 4h4', 'M4 6.5h4'])).toEqual(['gap 0.5 between shapes 0 and 1']);
    expect(glyphSpacingIssues(['M4 4h4', 'M8 4v4'])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h4', [6, 8, 1]])).toEqual([]);
    expect(glyphSpacingIssues(['M4 4h4', [6, 7.5, 1]])).toEqual(['gap 0.5 between shapes 0 and 1']);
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
