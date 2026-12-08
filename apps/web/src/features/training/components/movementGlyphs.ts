/**
 * Castiron movement-pattern glyphs (UI-glyphs; PRD PL-9, ADR-0002 amendment of 2026-12-08).
 *
 * Seventeen small line drawings, one per movement, made for Castiron and licensed with the app
 * (AGPL-3.0-only, `docs/DATA_LICENSES.md`). Nothing here is copied or traced from an icon set, a
 * thumbnail or a photo.
 *
 * Style (matches the three mock glyphs of `design-directions/logger.html`): 32×32 `viewBox`,
 * `fill="none"`, `stroke="currentColor"`, stroke width 1.8, round caps and joins, geometric line art,
 * a small circle for a head. A figure faces right unless the movement needs otherwise.
 *
 * Each glyph is data: path strings (`d`) and `[cx, cy, r]` circles. {@link MovementGlyph} renders them as
 * JSX and {@link movementGlyphMarkup} serializes them (tests, the contact sheet). The whole SVG, tag
 * included, stays within {@link MAX_GLYPH_MARKUP_BYTES}.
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
  'calfRaise',
  'generic',
] as const;

export type MovementGlyphId = (typeof MOVEMENT_GLYPH_IDS)[number];

/** A path `d` string, or a circle `[cx, cy, r]`. */
export type GlyphShape = string | readonly [cx: number, cy: number, r: number];

/** Upper bound for one glyph's complete SVG markup (the spec allows 600 bytes for the body). */
export const MAX_GLYPH_MARKUP_BYTES = 600;

export const GLYPH_VIEW_BOX = '0 0 32 32';
export const GLYPH_STROKE_WIDTH = 1.8;

export const MOVEMENT_GLYPH_SHAPES: Readonly<Record<MovementGlyphId, readonly GlyphShape[]>> = {
  // Front view, bar across the shoulders with a plate at each end, knees out.
  squat: ['M5 9.5h22M6.5 7v5M25.5 7v5M16 9.5V18l-6.5 2 1 8M16 18l6.5 2-1 8', [16, 5.5, 2.2]],
  // Hips back, flat torso folded forward, arms hanging, plate at the shins.
  hinge: ['M8 17l13-4M8 17l2 5.5L8.5 28h5.5M21 13v8.5', [25, 11.5, 2.2], [21, 24.5, 3]],
  // Split stance, back knee low.
  lunge: ['M16 9v8l6 2v7h4M16 17l-5 6-4 4M16 11l-3 5', [16, 5.5, 2.2]],
  // Lying on a bench, bar over the chest (the plate is the bar seen end-on).
  horizontalPush: ['M9 16h12l4 5v6M14 16V9.5M5 21.5h16', [6, 16, 2.2], [14, 6.5, 2.8]],
  // Front view, bar overhead with a plate at each end.
  verticalPush: [
    'M6 5h20M7 3v4M25 3v4M10 5v6l1.5 3h9L22 11V5M16 14v8l-4 6M16 22l4 6',
    [16, 9.5, 2.2],
  ],
  // Seated, handle drawn in to the belly; the cable runs up to its pulley.
  horizontalPull: ['M20 10v12H7M20 12l4 3.5-9-1L6 10.5', [20, 5.5, 2.2], [4.5, 9.8, 1.5]],
  // Front view, hanging from a bar with wide straight arms.
  verticalPull: ['M5 4h22M9 4l4 9h6l4-9M16 14v8l-2 6M16 22l2 6', [16, 9.5, 2.2]],
  // A weight in each hand, walking.
  carry: [
    'M10.5 11h11M10.5 11v9M21.5 11v9M16 11v8l-1.5 9M16 19l1.5 9M8 20h5v5H8zM19 20h5v5h-5z',
    [16, 6, 2.2],
  ],
  // Forearm plank, body in one line.
  core: ['M10 18l17 8M10 18v8H4', [6.5, 14.5, 2.2]],
  // Running.
  conditioning: [
    'M13 18l4-8M17 11l4 3 3-3M17 11l-4 1-2 4M13 18l6 3-1 7M13 18l-4 6-5-2',
    [19, 6, 2.2],
  ],
  // Standing quad stretch: heel drawn up to the seat by the hand.
  mobility: ['M16 9v9v9h4M16 18l1 5-7-3M16 11l-4 5-2 4', [16, 5.5, 2.2]],
  // Elbow flexion: forearm rising, dumbbell at the hand.
  curl: ['M8 7v12l13-9M18 5l5 10M16.5 6l3-1.5M21.5 16l3-1.5', [8, 4.5, 2.2]],
  // Elbow extension: cable pushdown, forearm swinging down from the elbow.
  extension: ['M9 7v8l9 9M25 5l-7 19M14.5 24.5H22', [9, 4.5, 2.2], [25, 3.5, 1.5]],
  // Arms out to the sides with a dumbbell in each hand.
  raise: ['M5 11h22M4 8v6M28 8v6M16 11v9l-3 8M16 20l3 8', [16, 6, 2.2]],
  // Knee extension: seated, shin swinging up from the dashed rest position.
  legIsolation: ['M10 9v10h11l7-6M21 19v8M24 26a8 8 0 0 0 4-9', [10, 5.5, 2.2]],
  // Heel lifted, arrow up.
  calfRaise: ['M12 9v10v6l7 3.5M5 29h22M25 22V12m-3.5 3.5L25 12l3.5 3.5', [12, 5.5, 2.2]],
  // A dumbbell: the neutral fallback.
  generic: ['M10 16h12M7 12v8M10 10v12M22 10v12M25 12v8'],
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
      return 'calfRaise';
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
      return first === 'calves' ? 'calfRaise' : 'legIsolation';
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
