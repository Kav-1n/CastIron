/**
 * Geometry audit for the filled movement glyphs (test support for `movementGlyphs.test.ts`; the app never
 * imports it). It enforces the construction rules in the header of `movementGlyphs.ts` (redraw round 3,
 * filled silhouettes; round 4 tightened the gap check and lowered the fill floor for floor poses; round 5
 * made the joint-mouth allowance local to each exposed run):
 *
 * - clean outlines: straight lines and circular arcs only (`M L H V A Z`, absolute or relative); every
 *   subpath closed with `Z`; no repeated or redundant node; no segment under {@link MIN_SEGMENT} units;
 *   every node, arc radius, disc centre and disc radius on the quarter-unit grid (offset outlines of
 *   diagonal limbs need the quarter unit to keep one limb thickness; a half-unit grid would vary it by up
 *   to 0.7 units); all ink inside the padded canvas {@link LIVE_MIN}..{@link LIVE_MAX};
 * - one winding: every subpath of a path runs clockwise on screen, so where two parts of one path overlap
 *   the fill (nonzero) stays solid instead of cutting a hole;
 * - spacing between parts (each subpath of a path and each disc is a part): two parts either keep a clear
 *   gap of at least {@link MIN_GAP} units (1.75 px at the 32 px disc), or overlap properly, with a solid core
 *   at least {@link MIN_JOIN} units across inside both (no hairline join, no parts that merely touch); the
 *   gap is measured all along both outlines, and only where a third part covers it is a narrow place
 *   hidden (round 4), apart from the mouth of a joint: a short exposed run that starts at the cover and
 *   opens out at every step (round 5; see {@link MAX_NOTCH} and {@link MIN_WIDEN});
 * - fill and balance: the ink's larger dimension is {@link MIN_EXTENT} to {@link MAX_EXTENT} units (18 units
 *   lets a compact floor pose fill about 66 % of the disc where a standing pose fills 72 to 75 %) and its
 *   bounding box is centred on (12, 12) within half a unit.
 *
 * Stroke attributes are a markup rule, checked on the serialized SVG in `movementGlyphs.test.ts`.
 *
 * This file has only type imports, so Node can load it directly (the draft and contact-sheet scripts do).
 */
import type { GlyphShape } from './movementGlyphs';

export type Point = readonly [number, number];

/** The padded canvas: 1.5 units of padding inside the 24 grid. */
export const LIVE_MIN = 1.5;
export const LIVE_MAX = 22.5;
export const MIN_EXTENT = 18;
export const MAX_EXTENT = 20.5;
/** Node grid: a quarter unit. */
export const GRID = 0.25;
export const MIN_SEGMENT = 0.5;
/** Clear gap between parts that do not join: 1.5 units is 1.75 px at the 32 px disc (28 px glyph). */
export const MIN_GAP = 1.5;
/** Width of the solid core where two parts join: 1 unit is 1.17 px at the 32 px disc. */
export const MIN_JOIN = 1;
/**
 * Longest exposed run of a narrow joint notch (the mouth where two limbs run into the torso): 2 units is
 * 2.3 px at the 32 px disc. A longer narrow run is a slit and fails.
 */
export const MAX_NOTCH = 2;
/**
 * How fast a joint notch must open away from the cover: its width grows by at least 0.1 unit per unit along
 * the outline at every sample (a parallel slit does not grow, so it fails).
 */
export const MIN_WIDEN = 0.1;
const EPS = 1e-9;
const ORIGIN: Point = [0, 0];

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);
const pt = ([x, y]: Point): string => `(${fmt(x)}, ${fmt(y)})`;
const onGrid = (n: number): boolean => Math.abs(n / GRID - Math.round(n / GRID)) < EPS;
const inside = (n: number): boolean => n >= LIVE_MIN - EPS && n <= LIVE_MAX + EPS;
const distance = (p: Point, q: Point): number => Math.hypot(p[0] - q[0], p[1] - q[1]);

export const isDisc = (shape: GlyphShape): shape is readonly [number, number, number] =>
  typeof shape !== 'string';

/** Points along a circular arc (SVG endpoint form, rx = ry), about every 0.1 unit, end included. */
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
  return Array.from({ length: n }, (_, k): Point => {
    const t = t1 + (dt * (k + 1)) / n;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}

function discPoints(cx: number, cy: number, r: number): Point[] {
  return Array.from({ length: 96 }, (_, k): Point => {
    const t = (k / 96) * 2 * Math.PI;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}

interface Subpath {
  /** The nodes as written (arc ends included), for the node checks. */
  readonly nodes: Point[];
  /** The outline flattened to a polygon (arcs sampled). */
  readonly polygon: Point[];
  /** Arc radii, for the grid check. */
  readonly radii: number[];
  closed: boolean;
}

interface ParsedPath {
  readonly subpaths: Subpath[];
  readonly issues: string[];
}

/** Parses the commands the glyphs use (M L H V A Z, absolute and relative). */
export function parsePath(d: string): ParsedPath {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  const parsed: ParsedPath = { subpaths: [], issues: [] };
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
    const current = parsed.subpaths.at(-1);
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? at[0] : 0;
    const oy = rel ? at[1] : 0;
    let next: Point;
    switch (cmd.toUpperCase()) {
      case 'M':
        if (current && !current.closed) parsed.issues.push(`subpath from ${pt(start)} not closed`);
        at = [num() + ox, num() + oy];
        start = at;
        parsed.subpaths.push({ nodes: [at], polygon: [at], radii: [], closed: false });
        cmd = rel ? 'l' : 'L';
        continue;
      case 'Z':
        if (current) current.closed = true;
        at = start;
        continue;
      case 'H':
        next = [num() + ox, at[1]];
        current?.polygon.push(next);
        break;
      case 'V':
        next = [at[0], num() + oy];
        current?.polygon.push(next);
        break;
      case 'A': {
        const rx = num();
        const ry = num();
        num(); // x-axis rotation: irrelevant for a circular arc
        const large = num() === 1;
        const sweep = num() === 1;
        next = [num() + ox, num() + oy];
        if (rx !== ry) parsed.issues.push(`elliptical arc to ${pt(next)}`);
        current?.radii.push(rx);
        current?.polygon.push(...arcPoints(at, next, rx, large, sweep));
        break;
      }
      default:
        next = [num() + ox, num() + oy];
        current?.polygon.push(next);
    }
    if (current?.closed) parsed.issues.push(`drawing after Z at ${pt(next)}`);
    current?.nodes.push(next);
    at = next;
  }
  const last = parsed.subpaths.at(-1);
  if (last && !last.closed) parsed.issues.push(`subpath from ${pt(start)} not closed`);
  return parsed;
}

/** Twice the signed area of a polygon; positive is clockwise on screen (y down). */
function signedArea(polygon: readonly Point[]): number {
  let sum = 0;
  polygon.forEach((p, k) => {
    const q = polygon[(k + 1) % polygon.length] ?? p;
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return sum;
}

interface Part {
  readonly label: string;
  readonly polygon: readonly Point[];
}

function partsOf(shapes: readonly GlyphShape[]): Part[] {
  const parts: Part[] = [];
  shapes.forEach((shape, si) => {
    if (isDisc(shape)) {
      parts.push({ label: `shape ${String(si)}`, polygon: discPoints(...shape) });
      return;
    }
    parsePath(shape).subpaths.forEach(({ polygon }, n) => {
      parts.push({ label: `shape ${String(si)}.${String(n)}`, polygon });
    });
  });
  return parts;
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

function edges(polygon: readonly Point[]): (readonly [Point, Point])[] {
  return polygon.map((p, k) => [p, polygon[(k + 1) % polygon.length] ?? p] as const);
}

function contains(polygon: readonly Point[], p: Point): boolean {
  let hit = false;
  for (const [a, b] of edges(polygon))
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
    )
      hit = !hit;
  return hit;
}

function boundaryDistance(polygon: readonly Point[], p: Point): number {
  let best = Infinity;
  for (const [a, b] of edges(polygon)) best = Math.min(best, pointToSegment(p, a, b));
  return best;
}

function bounds(points: readonly Point[]): readonly [number, number, number, number] {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Whether two parts overlap (an edge crossing, or one inside the other). */
function overlap(p: Part, q: Part): boolean {
  for (const [a, b] of edges(p.polygon))
    for (const [c, d] of edges(q.polygon)) if (segmentsCross(a, b, c, d)) return true;
  return contains(q.polygon, p.polygon[0] ?? ORIGIN) || contains(p.polygon, q.polygon[0] ?? ORIGIN);
}

/** The point of segment a-b nearest to p. */
function nearest(p: Point, a: Point, b: Point): Point {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
  );
  return [a[0] + t * dx, a[1] + t * dy];
}

/** Spacing of the outline samples the gap check measures from: an eighth of a unit. */
const SAMPLE_STEP = 0.125;

/** Points along the outline of a polygon, at most {@link SAMPLE_STEP} apart. */
function outlineSamples(polygon: readonly Point[]): Point[] {
  return edges(polygon).flatMap(([a, b]) => {
    const n = Math.max(1, Math.ceil(distance(a, b) / SAMPLE_STEP));
    return Array.from({ length: n }, (_, k): Point => [
      a[0] + ((b[0] - a[0]) * k) / n,
      a[1] + ((b[1] - a[1]) * k) / n,
    ]);
  });
}

/** Whether p lies inside the polygon or on its outline. */
function covers(polygon: readonly Point[], p: Point): boolean {
  return contains(polygon, p) || boundaryDistance(polygon, p) < 1e-6;
}

/** What one outline sample sees across the gap: clear, narrow but covered by a third part, or narrow and exposed. */
const CLEAR = 0;
const COVERED = 1;
const EXPOSED = 2;
type SampleKind = typeof CLEAR | typeof COVERED | typeof EXPOSED;

/**
 * The narrow gap between two parts that do not overlap, if it shows. Every outline point of one part is
 * measured to the other part, walking along the outline; a place narrower than {@link MIN_GAP} is hidden
 * when the middle of its narrowest crossing lies inside (or on) a third part, and exposed otherwise. Each
 * unbroken run of exposed places along an outline is tolerated only as the mouth of a joint (round 5): a
 * notch where two limbs run into the torso, like an armpit, so the run must
 * - start right where the narrow gap goes under a third part (contiguous with a covered crossing),
 * - end where the gap opens to {@link MIN_GAP} or more,
 * - widen at every step away from the cover (by at least {@link MIN_WIDEN} per unit along the outline),
 * - stay at least {@link MIN_JOIN} wide and run no more than {@link MAX_NOTCH} units.
 * A parallel slit, a slit covered at both ends, a narrow gap a third part covers somewhere else on the same
 * pair, an uncovered narrow gap and a crack under {@link MIN_JOIN} all fail.
 *
 * Returns the narrowest exposed width of a failing run, otherwise undefined.
 */
function exposedGap(p: Part, q: Part, others: readonly Part[]): number | undefined {
  const [px0, py0, px1, py1] = bounds(p.polygon);
  const [qx0, qy0, qx1, qy1] = bounds(q.polygon);
  if (Math.max(qx0 - px1, px0 - qx1, qy0 - py1, py0 - qy1) >= MIN_GAP) return undefined;
  let failing = Infinity;
  for (const [from, to] of [
    [p, q],
    [q, p],
  ] as const) {
    const toEdges = edges(to.polygon);
    const samples = outlineSamples(from.polygon);
    const kind: SampleKind[] = [];
    const width: number[] = [];
    const mid: Point[] = [];
    for (const v of samples) {
      let d = Infinity;
      let n = ORIGIN;
      for (const [a, b] of toEdges) {
        const m = nearest(v, a, b);
        const dm = distance(v, m);
        if (dm < d) [d, n] = [dm, m];
      }
      const centre: Point = [(v[0] + n[0]) / 2, (v[1] + n[1]) / 2];
      width.push(d);
      mid.push(centre);
      if (d >= MIN_GAP - EPS) kind.push(CLEAR);
      else kind.push(others.some((o) => covers(o.polygon, centre)) ? COVERED : EXPOSED);
    }
    const count = samples.length;
    const start = kind.findIndex((k) => k !== EXPOSED);
    if (start < 0) {
      failing = Math.min(failing, ...width);
      continue;
    }
    // Walk the closed outline once from a sample that is not exposed, collecting runs of exposed samples.
    for (let step = 1; step <= count; step += 1) {
      const at = (start + step) % count;
      if (kind[at] !== EXPOSED || kind[(at - 1 + count) % count] === EXPOSED) continue;
      const run: number[] = [];
      let next = at;
      while (kind[next] === EXPOSED) {
        run.push(next);
        next = (next + 1) % count;
      }
      const before = kind[(at - 1 + count) % count];
      const after = kind[next];
      const fromCover = before === COVERED && after === CLEAR;
      const toCover = before === CLEAR && after === COVERED;
      const order = toCover ? [...run].reverse() : run;
      const widths = order.map((i) => width[i] ?? 0);
      const narrowest = Math.min(...widths);
      let length = 0;
      let widens = true;
      for (let k = 1; k < order.length; k += 1) {
        const a = mid[order[k - 1] ?? 0] ?? ORIGIN;
        const b = mid[order[k] ?? 0] ?? ORIGIN;
        const stretch = distance(a, b);
        length += stretch;
        if ((widths[k] ?? 0) - (widths[k - 1] ?? 0) < MIN_WIDEN * stretch - EPS) widens = false;
      }
      const mouth =
        (fromCover || toCover) &&
        widens &&
        narrowest >= MIN_JOIN - EPS &&
        length <= MAX_NOTCH + EPS;
      if (!mouth) failing = Math.min(failing, narrowest);
    }
  }
  return failing === Infinity ? undefined : failing;
}

/**
 * Width of the widest disc that fits inside both parts (sampled every 0.05 unit), and whether the whole
 * overlap lies inside a third part (then the join is hidden in solid ink and cannot read as a hairline).
 */
function joinCore(
  p: Part,
  q: Part,
  others: readonly Part[],
): { readonly core: number; readonly hidden: boolean } {
  const [px0, py0, px1, py1] = bounds(p.polygon);
  const [qx0, qy0, qx1, qy1] = bounds(q.polygon);
  const [x0, y0, x1, y1] = [
    Math.max(px0, qx0),
    Math.max(py0, qy0),
    Math.min(px1, qx1),
    Math.min(py1, qy1),
  ];
  let best = 0;
  let samples = 0;
  let hidden = true;
  for (let x = x0; x <= x1 + EPS; x += 0.05)
    for (let y = y0; y <= y1 + EPS; y += 0.05) {
      const at: Point = [x, y];
      if (!contains(p.polygon, at) || !contains(q.polygon, at)) continue;
      samples += 1;
      best = Math.max(
        best,
        2 * Math.min(boundaryDistance(p.polygon, at), boundaryDistance(q.polygon, at)),
      );
      if (best >= MIN_JOIN) return { core: best, hidden: false };
      if (hidden && !others.some((o) => contains(o.polygon, at))) hidden = false;
    }
  return { core: best, hidden: hidden && samples > 0 };
}

/**
 * Spacing issues: parts that neither keep the gap nor join with a solid core. A thin overlap is exempt
 * when a third part covers all of it, and a narrow gap only where a third part covers it (two arms that
 * meet inside the torso, two legs whose gap at the hip is filled by the pelvis): the ink there is solid,
 * so nothing thin shows. The gap is measured all along the two outlines, so the part of a narrow gap that
 * runs out from under the third part is still caught.
 */
export function glyphSpacingIssues(shapes: readonly GlyphShape[]): string[] {
  const issues: string[] = [];
  const parts = partsOf(shapes);
  parts.forEach((p, i) => {
    const others = (q: Part): Part[] => parts.filter((o) => o !== p && o !== q);
    parts.slice(i + 1).forEach((q) => {
      if (overlap(p, q)) {
        const { core, hidden } = joinCore(p, q, others(q));
        if (core < MIN_JOIN - EPS && !hidden)
          issues.push(`hairline join (core ${fmt(core)}) between ${p.label} and ${q.label}`);
        return;
      }
      const d = exposedGap(p, q, others(q));
      if (d !== undefined) issues.push(`gap ${fmt(d)} between ${p.label} and ${q.label}`);
    });
  });
  return issues;
}

/** Bounding box of the ink. */
export function glyphBounds(shapes: readonly GlyphShape[]): {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
} {
  const [x0, y0, x1, y1] = bounds(partsOf(shapes).flatMap((part) => part.polygon));
  return { x0, y0, x1, y1 };
}

/** Node, disc, winding, bounds and balance issues of one glyph. */
export function auditGlyph(shapes: readonly GlyphShape[]): string[] {
  const issues: string[] = [];
  for (const shape of shapes) {
    if (isDisc(shape)) {
      const [cx, cy, r] = shape;
      const label = `disc (${[cx, cy, r].map(fmt).join(', ')})`;
      if (![cx, cy, r].every(onGrid)) issues.push(`${label} off the quarter-unit grid`);
      if (r <= 0) issues.push(`${label} has no radius`);
      else if (![cx - r, cx + r, cy - r, cy + r].every(inside))
        issues.push(`${label} outside ${fmt(LIVE_MIN)}..${fmt(LIVE_MAX)}`);
      continue;
    }
    const { subpaths, issues: parseIssues } = parsePath(shape);
    issues.push(...parseIssues);
    subpaths.forEach(({ nodes, polygon, radii }, n) => {
      for (const r of radii)
        if (!onGrid(r)) issues.push(`arc radius ${fmt(r)} off the quarter-unit grid`);
      if (!polygon.every(([x, y]) => inside(x) && inside(y)))
        issues.push(`subpath ${String(n)} leaves ${fmt(LIVE_MIN)}..${fmt(LIVE_MAX)}`);
      if (signedArea(polygon) < 0)
        issues.push(`subpath ${String(n)} winds counter-clockwise (it would cut a hole)`);
      // The closing segment counts like any other: back to the first node.
      const ring =
        nodes.length > 1 && distance(nodes.at(-1) ?? ORIGIN, nodes[0] ?? ORIGIN) > EPS
          ? [...nodes, nodes[0] ?? ORIGIN]
          : nodes;
      ring.forEach((p, k) => {
        if (!onGrid(p[0]) || !onGrid(p[1])) issues.push(`${pt(p)} off the quarter-unit grid`);
        const prev = ring[k - 1];
        if (prev === undefined) return;
        const length = distance(p, prev);
        if (length < EPS) issues.push(`repeated point ${pt(p)}`);
        else if (length < MIN_SEGMENT - EPS)
          issues.push(`segment of ${fmt(length)} from ${pt(prev)}`);
        const before = ring[k - 2];
        if (before === undefined || length < EPS) return;
        const cross =
          (prev[0] - before[0]) * (p[1] - prev[1]) - (prev[1] - before[1]) * (p[0] - prev[0]);
        const dot =
          (prev[0] - before[0]) * (p[0] - prev[0]) + (prev[1] - before[1]) * (p[1] - prev[1]);
        if (Math.abs(cross) < EPS && dot > 0) issues.push(`redundant node ${pt(prev)}`);
      });
    });
  }
  if (issues.some((issue) => issue.startsWith('unsupported'))) return issues;
  const { x0, y0, x1, y1 } = glyphBounds(shapes);
  const extent = Math.max(x1 - x0, y1 - y0);
  if (extent < MIN_EXTENT - 0.01) issues.push(`extent ${fmt(extent)} under ${String(MIN_EXTENT)}`);
  if (extent > MAX_EXTENT + 0.01) issues.push(`extent ${fmt(extent)} over ${String(MAX_EXTENT)}`);
  const centre: Point = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (Math.abs(centre[0] - 12) > 0.5 || Math.abs(centre[1] - 12) > 0.5)
    issues.push(`centre ${pt(centre)} off (12, 12)`);
  return issues;
}
