/**
 * Geometry audit for the movement glyphs (test support for `movementGlyphs.test.ts`; the app never imports
 * it). It enforces the construction rules in the header of `movementGlyphs.ts`, tightened after the Neon
 * review of redraw round 1:
 *
 * - clean paths: straight lines and circular arcs only (`M L H V A Z`, absolute or relative); no repeated
 *   or redundant node; no segment under 0.5 units; every node on the half-unit grid; everything inside the
 *   live area 2..22;
 * - open rings: a ring has `r` of at least 2, which leaves a hole of 2.3 px at the 32 px disc, so no head or
 *   weight renders as a dot (a radius of 0 or less fails too);
 * - rounded rectangles (`[x, y, w, h]`, drawn with `rx` 2): at least 4 by 4, so the corners never meet;
 * - spacing at segment granularity: every pair of segments, rings and rectangles, inside one path or across
 *   shapes, either meets (a shared node, a touch, a crossing) or keeps {@link MIN_CENTRE_GAP} between centre
 *   lines: a clear gap of 2 px at the smallest disc, with no exception for heads; two straight segments that
 *   meet do so at {@link MIN_JOINT_ANGLE} or more, so a fold never fills in;
 * - fill and balance: the drawing's larger dimension is at least {@link MIN_EXTENT} units and its bounding box
 *   is centred on (12, 12) within half a unit.
 *
 * This file has only type imports, so Node can load it directly (the draft and contact-sheet scripts do).
 */
import type { GlyphShape } from './movementGlyphs';

export type Point = readonly [number, number];

export const LIVE_MIN = 2; // Lucide's stroke half-width 1 + 1 unit of padding
export const LIVE_MAX = 22;
export const MIN_EXTENT = 19;
export const MIN_RING_RADIUS = 2;
export const MIN_RECT_SIDE = 4;
/** Rounding of every rectangle the glyphs draw (`rx`). */
export const RECT_RADIUS = 2;
/**
 * Centre-line distance between strokes that do not meet: 3.7 units is a clear gap of 2 px at the 32 px disc
 * (26 px glyph, 2 px stroke: 3.7 × 26 / 24 − 2 = 2.01 px), and more at the larger discs.
 */
export const MIN_CENTRE_GAP = 3.7;
/** Smallest angle between two straight segments that meet. */
export const MIN_JOINT_ANGLE = 30;
const TOUCH = 0.05;
const ORIGIN: Point = [0, 0];

interface Piece {
  readonly label: string;
  /** A straight segment is two points; an arc, a ring or a rectangle is sampled finely. */
  readonly points: readonly Point[];
  /** Whether the piece is one straight segment (joint angles are checked between those). */
  readonly straight: boolean;
}

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);
const pt = ([x, y]: Point): string => `(${fmt(x)}, ${fmt(y)})`;
const onHalfGrid = (n: number): boolean => Number.isInteger(n * 2);
const inside = (n: number): boolean => n >= LIVE_MIN - 1e-9 && n <= LIVE_MAX + 1e-9;
const distance = (p: Point, q: Point): number => Math.hypot(p[0] - q[0], p[1] - q[1]);

export const isRing = (shape: GlyphShape): shape is readonly [number, number, number] =>
  typeof shape !== 'string' && shape.length === 3;
export const isRect = (shape: GlyphShape): shape is readonly [number, number, number, number] =>
  typeof shape !== 'string' && shape.length === 4;

/** Points along a circular arc (SVG endpoint form, rx = ry), about every 0.1 unit. */
function arcPoints(a: Point, b: Point, radius: number, large: boolean, sweep: boolean): Point[] {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const half = distance(a, b) / 2;
  const r = Math.max(radius, half);
  const h = Math.sqrt(Math.max(0, r * r - half * half));
  const ux = -(b[1] - a[1]) / (2 * half || 1);
  const uy = (b[0] - a[0]) / (2 * half || 1);
  const sign = large === sweep ? -1 : 1;
  const cx = mx + sign * h * ux;
  const cy = my + sign * h * uy;
  const t1 = Math.atan2(a[1] - cy, a[0] - cx);
  let dt = Math.atan2(b[1] - cy, b[0] - cx) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const n = Math.max(8, Math.ceil((Math.abs(dt) * r) / 0.1));
  return Array.from({ length: n + 1 }, (_, k): Point => {
    const t = t1 + (dt * k) / n;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}

function ringPoints(cx: number, cy: number, r: number): Point[] {
  return Array.from({ length: 97 }, (_, k): Point => {
    const t = (k / 96) * 2 * Math.PI;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}

/** The outline of a rectangle with `rx` {@link RECT_RADIUS}, sampled (corners every 0.1 unit). */
function rectPoints(x: number, y: number, w: number, h: number): Point[] {
  const r = Math.min(RECT_RADIUS, w / 2, h / 2);
  const corner = (cx: number, cy: number, from: number): Point[] =>
    Array.from({ length: 9 }, (_, k): Point => {
      const t = from + (k / 8) * (Math.PI / 2);
      return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
    });
  const points = [
    ...corner(x + w - r, y + r, -Math.PI / 2),
    ...corner(x + w - r, y + h - r, 0),
    ...corner(x + r, y + h - r, Math.PI / 2),
    ...corner(x + r, y + r, Math.PI),
  ];
  return [...points, points[0] ?? [x, y]];
}

interface ParsedPath {
  /** Nodes per subpath, for the node checks. */
  readonly subpaths: Point[][];
  /** Pieces per subpath: the stroke's points, and whether it is an arc. */
  readonly pieces: { points: Point[]; arc: boolean }[][];
  readonly issues: string[];
}

/** Parses the commands the glyphs use (M L H V A Z, absolute and relative). */
export function parsePath(d: string): ParsedPath {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  const parsed: ParsedPath = { subpaths: [], pieces: [], issues: [] };
  let cmd = '';
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  let i = 0;
  const num = (): number => Number(tokens[i++]);
  while (i < tokens.length) {
    const token = tokens[i] ?? '';
    if (/[A-Za-z]/.test(token)) {
      cmd = token;
      i += 1;
      if (!'MLHVAZmlhvaz'.includes(cmd)) {
        parsed.issues.push(`unsupported command ${cmd}`);
        return parsed;
      }
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? at[0] : 0;
    const oy = rel ? at[1] : 0;
    let next: Point;
    let points: Point[];
    switch (cmd.toUpperCase()) {
      case 'M':
        at = [num() + ox, num() + oy];
        start = at;
        parsed.subpaths.push([at]);
        parsed.pieces.push([]);
        cmd = rel ? 'l' : 'L';
        continue;
      case 'Z':
        next = start;
        points = [at, next];
        break;
      case 'H':
        next = [num() + ox, at[1]];
        points = [at, next];
        break;
      case 'V':
        next = [at[0], num() + oy];
        points = [at, next];
        break;
      case 'A': {
        const rx = num();
        const ry = num();
        num(); // x-axis rotation: irrelevant for a circular arc
        const large = num() === 1;
        const sweep = num() === 1;
        next = [num() + ox, num() + oy];
        if (rx !== ry) parsed.issues.push(`elliptical arc to ${pt(next)}`);
        points = arcPoints(at, next, rx, large, sweep);
        break;
      }
      default:
        next = [num() + ox, num() + oy];
        points = [at, next];
    }
    parsed.pieces.at(-1)?.push({ points, arc: points.length > 2 });
    parsed.subpaths.at(-1)?.push(next);
    at = next;
  }
  return parsed;
}

function piecesOf(shapes: readonly GlyphShape[]): Piece[] {
  const pieces: Piece[] = [];
  shapes.forEach((shape, si) => {
    const label = `shape ${String(si)}`;
    if (isRing(shape)) {
      pieces.push({ label, points: ringPoints(...shape), straight: false });
    } else if (isRect(shape)) {
      pieces.push({ label, points: rectPoints(...shape), straight: false });
    } else if (typeof shape === 'string') {
      parsePath(shape)
        .pieces.flat()
        .forEach(({ points, arc }, n) => {
          pieces.push({ label: `${label}.${String(n)}`, points, straight: !arc });
        });
    }
  });
  return pieces;
}

function pointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point): number =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Distance between the centre lines of two pieces (0 when they touch or cross). */
function pieceDistance(p: Piece, q: Piece): number {
  let best = Infinity;
  for (let i = 1; i < p.points.length; i += 1) {
    const a = p.points[i - 1] ?? ORIGIN;
    const b = p.points[i] ?? a;
    for (let j = 1; j < q.points.length; j += 1) {
      const c = q.points[j - 1] ?? ORIGIN;
      const d = q.points[j] ?? c;
      if (segmentsCross(a, b, c, d)) return 0;
      best = Math.min(
        best,
        pointToSegment(a, c, d),
        pointToSegment(b, c, d),
        pointToSegment(c, a, b),
        pointToSegment(d, a, b),
      );
    }
  }
  return best;
}

/**
 * Angle in degrees between two straight segments that meet, measured from the meeting point (a shared end,
 * or the end of one on the other), or null when they do not meet that way (a crossing is not a joint).
 */
function jointAngle(p: Piece, q: Piece): number | null {
  const [a, b] = [p.points[0] ?? ORIGIN, p.points[1] ?? ORIGIN];
  const [c, d] = [q.points[0] ?? ORIGIN, q.points[1] ?? ORIGIN];
  const angle = (o: Point, u: Point, v: Point): number => {
    const t =
      ((u[0] - o[0]) * (v[0] - o[0]) + (u[1] - o[1]) * (v[1] - o[1])) /
      (distance(o, u) * distance(o, v) || 1);
    return (Math.acos(Math.max(-1, Math.min(1, t))) * 180) / Math.PI;
  };
  for (const [o, u] of [
    [a, b],
    [b, a],
  ] as const)
    for (const [o2, v] of [
      [c, d],
      [d, c],
    ] as const)
      if (distance(o, o2) < TOUCH) return angle(o, u, v);
  // The end of one segment on the other one's interior (a T or a Y): the smaller angle on either side.
  for (const [o, u, s, t] of [
    [a, b, c, d],
    [b, a, c, d],
    [c, d, a, b],
    [d, c, a, b],
  ] as const)
    if (pointToSegment(o, s, t) < TOUCH) return Math.min(angle(o, u, s), angle(o, u, t));
  return null;
}

/** Spacing issues: pieces that neither meet nor keep the gap, and joints that fold too tight. */
export function glyphSpacingIssues(shapes: readonly GlyphShape[]): string[] {
  const issues: string[] = [];
  const pieces = piecesOf(shapes);
  pieces.forEach((p, i) => {
    pieces.slice(i + 1).forEach((q) => {
      const d = pieceDistance(p, q);
      if (d < TOUCH) {
        if (!p.straight || !q.straight) return; // a hand on a weight, a ring resting on a stroke
        const joint = jointAngle(p, q);
        if (joint !== null && joint < MIN_JOINT_ANGLE - 1e-9)
          issues.push(`joint of ${fmt(joint)}° between ${p.label} and ${q.label}`);
        return;
      }
      if (d < MIN_CENTRE_GAP - 1e-9) issues.push(`gap ${fmt(d)} between ${p.label} and ${q.label}`);
    });
  });
  return issues;
}

/** Bounding box of the stroke centre lines. */
export function glyphBounds(shapes: readonly GlyphShape[]): {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
} {
  const all = piecesOf(shapes).flatMap((piece) => piece.points);
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Node, ring, rectangle, bounds and balance issues of one glyph. */
export function auditGlyph(shapes: readonly GlyphShape[]): string[] {
  const issues: string[] = [];
  for (const shape of shapes) {
    if (isRing(shape)) {
      const [cx, cy, r] = shape;
      if (![cx, cy, r].every(onHalfGrid))
        issues.push(`ring ${pt([cx, cy])} off the half-unit grid`);
      if (r < MIN_RING_RADIUS)
        issues.push(
          `ring (${fmt(cx)}, ${fmt(cy)}, ${fmt(r)}) radius under ${String(MIN_RING_RADIUS)}`,
        );
      else if (!inside(cx - r) || !inside(cx + r) || !inside(cy - r) || !inside(cy + r))
        issues.push(`ring (${fmt(cx)}, ${fmt(cy)}, ${fmt(r)}) outside 2..22`);
      continue;
    }
    if (isRect(shape)) {
      const [x, y, w, h] = shape;
      const label = `rect (${[x, y, w, h].map(fmt).join(', ')})`;
      if (![x, y, w, h].every(onHalfGrid)) issues.push(`${label} off the half-unit grid`);
      if (w < MIN_RECT_SIDE || h < MIN_RECT_SIDE)
        issues.push(`${label} under ${String(MIN_RECT_SIDE)}×${String(MIN_RECT_SIDE)}`);
      if (![x, x + w, y, y + h].every(inside)) issues.push(`${label} outside 2..22`);
      continue;
    }
    const { subpaths, pieces, issues: parseIssues } = parsePath(shape);
    issues.push(...parseIssues);
    for (const run of pieces)
      for (const { points, arc } of run)
        if (arc && !points.every(([x, y]) => inside(x) && inside(y)))
          issues.push(`arc from ${pt(points[0] ?? ORIGIN)} leaves 2..22`);
    for (const points of subpaths) {
      points.forEach((p, k) => {
        if (!onHalfGrid(p[0]) || !onHalfGrid(p[1])) issues.push(`${pt(p)} off the half-unit grid`);
        if (!inside(p[0]) || !inside(p[1])) issues.push(`${pt(p)} outside 2..22`);
        const prev = points[k - 1];
        if (prev === undefined) return;
        const length = distance(p, prev);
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
  if (issues.some((issue) => issue.startsWith('unsupported'))) return issues;
  const { x0, y0, x1, y1 } = glyphBounds(shapes);
  const extent = Math.max(x1 - x0, y1 - y0);
  if (extent < MIN_EXTENT - 1e-9) issues.push(`extent ${fmt(extent)} under ${String(MIN_EXTENT)}`);
  const centre: Point = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (Math.abs(centre[0] - 12) > 0.5 || Math.abs(centre[1] - 12) > 0.5)
    issues.push(`centre ${pt(centre)} off (12, 12)`);
  return issues;
}
