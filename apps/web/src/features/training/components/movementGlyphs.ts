/**
 * Castiron movement-pattern glyphs (UI-glyphs; PRD PL-9, ADR-0002 amendment of 2026-12-08).
 *
 * Sixteen small line drawings, one per movement, made for Castiron and licensed with the app
 * (AGPL-3.0-only, `docs/DATA_LICENSES.md`). Drawn by hand on the grid; nothing is copied or traced from an
 * icon set, a thumbnail or a photo.
 *
 * Grid and stroke follow the Lucide icons the app uses everywhere (lucide-react, design guide at
 * https://lucide.dev/guide/design/icon-design-guide), so a glyph sits beside them with the same weight:
 * a 24×24 `viewBox`, `fill="none"`, `stroke="currentColor"`, stroke width 2, round caps and joins, every
 * coordinate on a whole or half unit, every stroke at least 1 unit inside the canvas (coordinates 2..22),
 * and at least 2 units between separate elements.
 *
 * One figure canon for every glyph (units; from adult proportion charts scaled to a 15–16 unit standing
 * height): head a solid dot (`r` 1 under a 2-wide stroke, as Lucide's person icons draw it), neck 4 from the
 * head centre to the shoulder (a 1-unit gap, again as in Lucide's person icons), torso 5, upper arm 3,
 * forearm 3, thigh 4, shin 4; a straight standing leg is 8. No feet and no hands. Profile figures face
 * right; front views only where the movement happens in the frontal plane. The lowest point of the figure
 * or its equipment rests on y 22; the ground itself is not drawn. Each glyph shows the key position the
 * coaching cue names (the bottom of a squat, the floor start of a deadlift, the lockout of a bench press).
 *
 * Equipment is drawn one way everywhere: a barbell seen end-on is a plate circle (`r` 2.5), seen from the
 * front a bar with a 5-unit plate stroke at each end; a dumbbell is a 3-unit stroke across the hand; a
 * kettlebell a circle (`r` 1.5) hanging from the hand; a bench a pad line on two legs, drawn only when the
 * exercise is done on a bench; a cable a straight line from the hand to the edge of the canvas.
 *
 * Each glyph is data: path strings (`d`, one string per connected stroke group) and `[cx, cy, r]` circles.
 * {@link MovementGlyph} renders them as JSX and {@link movementGlyphMarkup} serializes them (tests, the
 * contact sheet). The whole SVG, tag included, stays within {@link MAX_GLYPH_MARKUP_BYTES}.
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

/** A path `d` string, or a circle `[cx, cy, r]`. */
export type GlyphShape = string | readonly [cx: number, cy: number, r: number];

/** Upper bound for one glyph's complete SVG markup (the spec allows 600 bytes for the body). */
export const MAX_GLYPH_MARKUP_BYTES = 600;

/** Lucide's grid: 24×24. */
export const GLYPH_VIEW_BOX = '0 0 24 24';
/** Lucide's stroke: 2 units at 24 px. */
export const GLYPH_STROKE_WIDTH = 2;

export const MOVEMENT_GLYPH_SHAPES: Readonly<Record<MovementGlyphId, readonly GlyphShape[]>> = {
  // Back squat, bottom position in profile: hip crease below the knee, shins leaning forward over the
  // mid-foot, torso inclined so the shoulders stay over the feet, arms reaching forward for balance.
  squat: ['M9 22L11 18.5L7 19L9.5 14.5H15.5', [10.5, 10.5, 1]],
  // Conventional deadlift, floor start seen from the front: bar against the shins with the plates on the
  // floor, arms straight and shoulder-width, torso foreshortened because the flat back leans over the bar,
  // legs hidden behind the bar (a profile view at this size hides the legs behind the plate instead).
  hinge: ['M8.5 19.5l1-6h5l1 6M12 13.5v3', 'M2.5 19.5h19M4.5 17v5M19.5 17v5', [12, 9.5, 1]],
  // Split squat or lunge, bottom position: front thigh level with the shin vertical, rear knee just off
  // the floor, torso upright over the hips.
  lunge: ['M15 22V18H11V13M11 18L9.5 21.5L6 20', [11, 9, 1]],
  // Bench press, lockout: lying on the bench, knees bent with the feet on the floor, arm vertical over
  // the shoulder holding the bar (seen end-on as its plate).
  horizontalPush: [
    'M4.5 22V17.5L8.5 16H13.5V12.5',
    [13.5, 10, 2.5],
    'M10 20h6M11 20v2M15 20v2',
    [17.5, 16, 1],
  ],
  // Dumbbell overhead press from the front, start position: upper arms just below shoulder height,
  // forearms vertical, the weights beside the head and ready to drive up over the mid-foot.
  verticalPush: ['M6.5 7v3l3-1h5l3 1V7M12 9v5M10 22l2-8 2 8', 'M5 7h3M16 7h3', [12, 5, 1]],
  // Seated cable row, finish: knees soft with the feet on the plate, torso upright, handle drawn to the
  // belly with the elbow behind the body, the cable running level to the stack in front.
  horizontalPull: ['M14 22L10 21H6V16L3.5 17.5H22', [6, 12, 1]],
  // Lat pulldown, seated (the seat left out, as in Lucide's person-sitting): elbow driven down to the
  // side, forearm vertical, the cable rising straight to the pulley overhead.
  verticalPull: ['M10 22L11 18H7V13L10 14L11.5 11V2', [7, 9, 1]],
  // Farmer's carry from the front: tall torso, arms straight at the sides angled out by the weights, a
  // kettlebell hanging from each hand, legs mid-stride.
  carry: [
    'M5.5 14l4-5h5l4 5M12 9v5M10 22l2-8 2 8',
    [5.5, 15.5, 1.5],
    [18.5, 15.5, 1.5],
    [12, 5, 1],
  ],
  // Forearm plank in profile: one straight line from the ankles through the hips to the shoulders,
  // upper arm vertical under the shoulder, forearm flat on the floor.
  core: ['M2.5 21.5L15.5 19V22H18.5', [19.5, 18, 1]],
  // Running, flight phase: knee driving forward, rear leg folded behind, arms swinging opposite the legs,
  // torso tipped slightly forward.
  conditioning: [
    'M4.5 17L8 19L10.5 16L14 18L13 22M6.5 14L8.5 12L11.5 11L13.5 13L15.5 11M11.5 11L10.5 16',
    [12.5, 7, 1],
  ],
  // Cobra (prone back extension): hips and legs on the floor, arm straight under the shoulder, chest
  // lifted and the head up.
  mobility: ['M3 22H11L14 18L15 22', [16.5, 14.5, 1]],
  // Dumbbell curl in profile at 90°: upper arm pinned to the side, forearm level, the dumbbell across the
  // hand.
  curl: ['M10 22V9M10 12h3', 'M13 10.5v3', [10, 5, 1]],
  // Cable triceps pushdown at 90°: upper arm pinned to the side, forearm level, the cable rising to the
  // high pulley.
  extension: ['M10 22V9M10 12h3l4-10', [10, 5, 1]],
  // Dumbbell lateral raise from the front, top: arms straight out at shoulder height, a dumbbell in each
  // hand.
  raise: ['M4 9h16M12 9v5M10 22l2-8 2 8', 'M4 7.5v3M20 7.5v3', [12, 5, 1]],
  // Seated leg extension, lockout: sitting tall on the bench, knee straight so the thigh and the shin
  // form one level line.
  legIsolation: ['M15 15.5H7L6 10.5', 'M4.5 19.5h6M5.5 19.5V22M9.5 19.5V22', [5.5, 6.5, 1]],
  // A barbell from the front: the neutral fallback for anything with no clear movement.
  generic: ['M2 12h20', 'M6 7v10M18 7v10'],
};

/** The complete `<svg>` markup of one glyph (decorative; no `<title>`). */
export function movementGlyphMarkup(id: MovementGlyphId, size?: number): string {
  const dimension = size === undefined ? '' : ` width="${String(size)}" height="${String(size)}"`;
  const body = MOVEMENT_GLYPH_SHAPES[id]
    .map((shape) =>
      typeof shape === 'string'
        ? `<path d="${shape}"/>`
        : `<circle cx="${String(shape[0])}" cy="${String(shape[1])}" r="${String(shape[2])}"/>`,
    )
    .join('');
  return (
    `<svg viewBox="${GLYPH_VIEW_BOX}"${dimension} fill="none" stroke="currentColor" ` +
    `stroke-width="${String(GLYPH_STROKE_WIDTH)}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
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
      // Calf raises too: a raised heel cannot be read at 20 px, and every calf exercise is lower-body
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
