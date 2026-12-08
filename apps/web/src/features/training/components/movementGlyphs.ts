/**
 * Castiron movement-pattern glyphs (UI-glyphs; PRD PL-9, ADR-0002 amendment of 2026-12-08).
 *
 * Sixteen small outline drawings, one per movement, made for Castiron and licensed with the app
 * (AGPL-3.0-only, `docs/DATA_LICENSES.md`). Drawn by hand on the grid; nothing is copied or traced from an
 * icon set, a thumbnail or a photo.
 *
 * Construction follows the Lucide icons the app uses everywhere (lucide-react, design guide at
 * https://lucide.dev/guide/design/icon-design-guide), so a glyph sits beside them with the same weight and
 * openness: a 24×24 `viewBox`, `fill="none"`, `stroke="currentColor"`, round caps and joins, outlines only
 * (no filled shape anywhere), every coordinate on a whole or half unit. The badge renders the stroke at 2 px
 * whatever the glyph size ({@link glyphStrokeWidth}, as lucide-react's `absoluteStrokeWidth` does), so the
 * 56 px header glyph is no heavier than the 32 px list glyph.
 *
 * Fill and spacing (redraw round 1, Kavin and the Neon review, 2026-12-08): every drawing fills the live
 * area, the 20×20 square from 2 to 22 that keeps the strokes 1 unit inside the canvas, with its larger
 * dimension 19 to 20 units, and is centred on the canvas (stroke-centre bounding box within half a unit of
 * 12, 12). Strokes that do not meet keep at least 3.7 units between their centre lines, a clear gap of 2 px
 * at the 32 px disc, with no exception for the neck; strokes that do meet do so at 30° or more. A ring never
 * comes closer to another stroke than that unless it touches it (a hand on a weight, a chin on the bar).
 * {@link GLYPH_SIZE_FOR_DISC} then puts the figure at 70 to 75 % of the disc diameter.
 *
 * One figure canon for every glyph: the head is an open ring of `r` 2 (a hole of 2.3 px at the 32 px disc)
 * whose centre sits at least 5.7 units from the shoulder, so 2 px of air separate it from the body; torso,
 * limbs and legs are single strokes. No feet and no hands. Profile figures face right; front views where the
 * movement reads best from the front. Each glyph shows the key position the coaching cue names (the bottom of
 * a squat, the lockout of a press).
 *
 * Equipment has one grammar, drawn as outlines: a dumbbell is an open ring of `r` 2 at the hand (a
 * kettlebell adds a 3-unit handle stroke on top, with the arm meeting the handle); a barbell seen end-on is a
 * plate ring of `r` 3; a barbell seen from the front is a bar with rounded-rectangle plates 4 wide (`rx` 2);
 * a pull-up bar is a plain bar; a bench or machine seat is the body line itself resting on one post with a
 * short base, drawn only when the exercise is done on it, so the lifter always rests on it; a cable is a
 * straight stroke from a short handle stroke across it at the hand to the weight stack, an upright stroke at
 * the edge of the live area.
 *
 * Each glyph is data: path strings (`d`, absolute `M L H V A Z` and relative `h v l` commands),
 * `[cx, cy, r]` rings and `[x, y, width, height]` rounded rectangles (`rx` 2). {@link MovementGlyph} renders
 * them as JSX and {@link movementGlyphMarkup} serializes them (tests, the contact sheet). The whole SVG, tag
 * included, stays within {@link MAX_GLYPH_MARKUP_BYTES}. The geometry rules above are enforced by the audit in
 * `movementGlyphAudit.ts`, run by `movementGlyphs.test.ts`.
 *
 * This file has only type imports, so Node can load it directly (the contact-sheet script does).
 */
import type { ExerciseRecord } from '../data';

/** The glyph ids, in the order the contact sheet shows them. */
export const MOVEMENT_GLYPH_IDS = [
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
  'curl',
  'extension',
  'raise',
  'legIsolation',
  'generic',
] as const;

export type MovementGlyphId = (typeof MOVEMENT_GLYPH_IDS)[number];

/** A path `d` string, an open ring `[cx, cy, r]` or a rounded rectangle `[x, y, width, height]` (`rx` 2). */
export type GlyphShape =
  | string
  | readonly [cx: number, cy: number, r: number]
  | readonly [x: number, y: number, width: number, height: number];

/** Corner radius of every rounded rectangle a glyph draws (plates, weights). */
export const GLYPH_RECT_RADIUS = 2;

/** Upper bound for one glyph's complete SVG markup (the spec allows 600 bytes for the body). */
export const MAX_GLYPH_MARKUP_BYTES = 600;

/** Lucide's grid: 24×24. */
export const GLYPH_VIEW_BOX = '0 0 24 24';
/** Lucide's stroke: 2 units on the 24 grid, which is 2 px at 24 px. */
export const GLYPH_STROKE_WIDTH = 2;

/** Disc sizes the badge supports (px): inline lists 32, rows 40, headers 56. */
export type GlyphBadgeSize = 32 | 40 | 56;

/**
 * Disc size → glyph size (px). A drawing 19 to 20 units across, plus its 2 px stroke, then measures 70 to
 * 75 % of the disc: 22.6 to 23.7 px in the 32 disc, 28.1 to 29.5 px in the 40 disc, 39.2 to 41.2 px in the 56
 * disc. The glyph box stays inside the disc's border, so nothing is clipped.
 */
export const GLYPH_SIZE_FOR_DISC: Readonly<Record<GlyphBadgeSize, number>> = {
  32: 26,
  40: 33,
  56: 47,
};

/**
 * Stroke width in grid units that renders as {@link GLYPH_STROKE_WIDTH} px at `size` px (lucide-react's
 * `absoluteStrokeWidth`), rounded to 3 decimals.
 */
export function glyphStrokeWidth(size: number): number {
  return Math.round(((GLYPH_STROKE_WIDTH * 24) / size) * 1000) / 1000;
}

export const MOVEMENT_GLYPH_SHAPES: Readonly<Record<MovementGlyphId, readonly GlyphShape[]>> = {
  // Back squat from the front, bottom position: the bar across the shoulders with a plate at each end, the
  // head above it, hips sunk low between knees pushed out over the feet.
  squat: [
    'M6 10H18M12 10V14.5L6.5 17.5L7 21.5M12 14.5L17.5 17.5L17 21.5',
    [2, 6.5, 4, 7],
    [18, 6.5, 4, 7],
    [12, 4, 2],
  ],
  // Romanian deadlift in profile, mid-hinge: shins near vertical with the knees soft, hips pushed back, a
  // flat back leaning well forward with the head on the line of the spine, the arm hanging straight down to
  // the barbell (end-on) at shin height, in front of the shins.
  hinge: ['M7 20.5L7.5 15.5L3 10.5L14.5 7V14.5', [14.5, 17.5, 3], [20, 5.5, 2]],
  // Lunge in profile, bottom position: front thigh level with the shin vertical, rear knee just off the
  // floor, torso upright with the hand on the hip.
  lunge: ['M12.5 10V15L19 15V21.5M12.5 15L8.5 20.5L4 21.5M12.5 10L7.5 12.5L12.5 15', [12.5, 4, 2]],
  // Bench press in profile, lockout: lying on the bench (the body line is the pad, on one post), knees bent
  // with the feet on the floor, the arm straight up under the barbell, seen end-on as one plate ring like
  // the deadlift's; the head clear of the bench end.
  horizontalPush: [
    'M2.5 21.5V17.5L5 14.5H14M13 14.5V8M9 14.5V20.5M7 20.5H11',
    [13, 5, 3],
    [20, 14.5, 2],
  ],
  // Dumbbell overhead press from the front, lockout: arms pressed up and out above the head in a Y, a
  // dumbbell in each hand at the top of the canvas (the lateral raise holds them at shoulder height).
  verticalPush: [
    'M4 6L7 13H17L20 6M12 13V17M9 21.5L12 17L15 21.5',
    [4, 4, 2],
    [20, 4, 2],
    [12, 7, 2],
  ],
  // Seated cable row in profile, finish: sitting tall with the legs out in front, the elbow pulled back
  // behind the torso, the forearm forward to the handle, the cable running level from the handle to the
  // weight stack upright at the right edge.
  horizontalPull: [
    'M7.5 11V20H17M7.5 11L2.5 14.5H11.5M11.5 12.5V16M11.5 14.5H21.5M21.5 9.5V20',
    [7.5, 5, 2],
  ],
  // Pull-up from the front, top position: chin over the bar (the head rests on it), hands wide on the bar,
  // elbows pulled down and out below it, torso and two legs hanging under the shoulders.
  verticalPull: [
    'M2.5 7H21.5M5.5 7L3 13.5L8 11.5H16L21 13.5L18.5 7M12 11.5V16L10 20.5M12 16L14 20.5',
    [12, 5.5, 2],
  ],
  // Farmer's carry from the front, walking: arms straight at the sides angled out by the weights, a
  // kettlebell (ring with its handle) in each hand, legs in stride.
  carry: [
    'M5 14.5L8 10H16L19 14.5M12 10v5M9 21.5l3-6.5 3 6.5M3.5 14.5h3M17.5 14.5h3',
    [5, 16.5, 2],
    [19, 16.5, 2],
    [12, 4, 2],
  ],
  // Forearm plank in profile, facing right like the other profiles: forearm flat on the floor, upper arm
  // vertical under the shoulder, one straight line from the shoulder to the feet, centred in the canvas.
  core: ['M21 18.5H16.5V12L2.5 18.5', [20, 7.5, 2]],
  // Running, flight phase: knee driving forward, rear leg kicking back, arms swinging opposite the legs,
  // torso tipped forward.
  conditioning: [
    'M3.5 17.5L7.5 18.5L10 15L15 16.5L13.5 21.5M10 15L12.5 9',
    'M5.5 12.5L8 9.5L12.5 9L16 12L20 9.5',
    [16, 4.5, 2],
  ],
  // Cobra (prone back extension) in profile: legs flat on the floor to the hip, the chest lifted from the
  // hip to the shoulder, the arm straight from the shoulder to the floor a little in front, the head up on
  // the line of the chest.
  mobility: ['M2.5 19.5H10L16 11L17.5 19.5', [19.5, 6, 2]],
  // Dumbbell curl in profile: the upper arm angled off the body to a flexed elbow, the forearm curling up,
  // the dumbbell at the hand.
  curl: ['M8 10V22M8 10L12 15L14.5 11', [16.5, 11, 2], [8, 4, 2]],
  // Overhead dumbbell triceps extension in profile, bottom position: the elbow pointing up beside and
  // behind the head, the forearm dropped behind it to the dumbbell, the head forward of the arm.
  extension: ['M13.5 10V22M13.5 10L10.5 2.5L7 8', [7, 10, 2], [17.5, 4.5, 2]],
  // Dumbbell lateral raise from the front, top: arms straight out at shoulder height, a dumbbell at each
  // hand.
  raise: ['M6 10h12M12 10V15M9.5 22l2.5-7 2.5 7', [4, 10, 2], [20, 10, 2], [12, 4, 2]],
  // Seated leg extension: sitting on the machine seat (the thigh line is the seat, on its post), the arm
  // bracing on the seat, the shin extended up to the ankle pad.
  legIsolation: ['M5.5 10L6 16H14L20 13M5.5 10L10 16V21.5M7.5 21.5h5', [20, 11, 2], [5, 4, 2]],
  // A dumbbell from the front, rounded plates on a short bar: the neutral fallback for anything with no
  // clear movement.
  generic: ['M2.5 12H5M9 12h6M19 12h2.5', [5, 6, 4, 12], [15, 6, 4, 12]],
};

/**
 * The complete `<svg>` markup of one glyph (decorative; no `<title>`). With a `size`, the stroke is
 * absolute: {@link glyphStrokeWidth} keeps it at 2 px at that size, as {@link MovementGlyph} does.
 */
export function movementGlyphMarkup(id: MovementGlyphId, size?: number): string {
  const dimension = size === undefined ? '' : ` width="${String(size)}" height="${String(size)}"`;
  const stroke = size === undefined ? GLYPH_STROKE_WIDTH : glyphStrokeWidth(size);
  const body = MOVEMENT_GLYPH_SHAPES[id]
    .map((shape) => {
      if (typeof shape === 'string') return `<path d="${shape}"/>`;
      const [a, b, c, d] = shape.map(String);
      return shape.length === 4
        ? `<rect x="${a}" y="${b}" width="${c}" height="${d}" rx="${String(GLYPH_RECT_RADIUS)}"/>`
        : `<circle cx="${a}" cy="${b}" r="${c}"/>`;
    })
    .join('');
  return (
    `<svg viewBox="${GLYPH_VIEW_BOX}"${dimension} fill="none" stroke="currentColor" ` +
    `stroke-width="${String(stroke)}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
  );
}

type GlyphInput = Pick<ExerciseRecord, 'movementPattern' | 'primaryMuscles' | 'trackingMode'>;

/** First primary muscle's glyph for an exercise with no movement pattern (a custom exercise). */
function glyphForFirstMuscle(
  muscle: GlyphInput['primaryMuscles'][number] | undefined,
): MovementGlyphId {
  switch (muscle) {
    case 'quadriceps':
      return 'squat';
    case 'glutes':
    case 'hamstrings':
    case 'lower-back':
      return 'hinge';
    case 'chest':
      return 'horizontalPush';
    case 'shoulders':
      return 'verticalPush';
    case 'lats':
      return 'verticalPull';
    case 'middle-back':
    case 'traps':
      return 'horizontalPull';
    case 'biceps':
    case 'forearms':
      return 'curl';
    case 'triceps':
      return 'extension';
    case 'abdominals':
      return 'core';
    case 'calves':
    case 'abductors':
    case 'adductors':
      return 'legIsolation';
    case 'neck':
    case undefined:
      return 'generic';
  }
}

/**
 * Which glyph draws an exercise. Pure and deterministic. Catalog exercises go by `movementPattern`
 * (isolation patterns by the first primary muscle); custom exercises (`movementPattern: null`) by tracking
 * mode, then by the first primary muscle.
 */
export function movementGlyphFor(exercise: GlyphInput): MovementGlyphId {
  const first = exercise.primaryMuscles[0];
  switch (exercise.movementPattern) {
    case 'squat':
      return 'squat';
    case 'hinge':
      return 'hinge';
    case 'lunge':
      return 'lunge';
    case 'horizontalPush':
      return 'horizontalPush';
    case 'verticalPush':
      return 'verticalPush';
    case 'horizontalPull':
      return 'horizontalPull';
    case 'verticalPull':
      return 'verticalPull';
    case 'isolationUpper':
      if (first === 'biceps' || first === 'forearms') return 'curl';
      return first === 'triceps' ? 'extension' : 'raise';
    case 'isolationLower':
      // Calf raises too: a raised heel cannot be read at list size, and every calf exercise is lower-body
      // isolation work.
      return 'legIsolation';
    case 'core':
      return 'core';
    case 'carry':
      return 'carry';
    case 'conditioning':
      return 'conditioning';
    case 'mobility':
      return 'mobility';
    case null:
      return exercise.trackingMode === 'distanceTime' ? 'conditioning' : glyphForFirstMuscle(first);
  }
}
