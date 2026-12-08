/**
 * Castiron movement-pattern glyphs (UI-glyphs; PRD PL-9, ADR-0002 amendment of 2026-12-08).
 *
 * Sixteen small pictograms, one per movement, drawn for Castiron and licensed with the app (AGPL-3.0-only,
 * `docs/DATA_LICENSES.md`). Drawn on the grid from the canon below; nothing is copied, traced or imitated
 * from an icon or pictogram set, a thumbnail or a photo.
 *
 * Style (redraw round 3, Kavin, 2026-12-08): filled solid silhouettes, one family. Each glyph is solid ink
 * in `currentColor` (`fill="currentColor"`, no stroke anywhere), so it follows the text colour in light,
 * dark, increased contrast and forced colours. Only the movement glyphs use this style; the app's icons stay
 * Lucide outlines.
 *
 * One figure canon for every glyph: a solid round head of `r` 2.25 with a clear neck gap of at least 1.5
 * units above the torso; a solid capsule torso 4.5 units wide; arms and legs solid limbs 2.5 units thick
 * with round ends (upper arm 3.5, forearm 3.25, thigh 4.25 and shin 4.25 units before scaling). No faces,
 * hands or feet. Profile figures face right; front views where the movement reads best from the front. Each
 * glyph shows the key moment the coaching cue names (the bottom of a squat, the lockout of a press). Head,
 * neck gap, torso width and limb thickness are the same in every glyph; the segment lengths carry one length
 * scale per glyph (`k`, 0.95 to 1.41, noted beside each drawing) so that compact poses (a plank, a cobra)
 * fill the canvas as fully as standing ones.
 *
 * Equipment has one grammar, drawn as solid shapes: a barbell is a bar 1.5 units thick with plates 2.5 wide
 * and 7 tall; a dumbbell is a short handle 1.5 thick between two plates 2 wide and 4.5 tall; a kettlebell is
 * a flat-based bell of `r` 2.5 under the hand; a cable is a 1.5 line to a weight stack or pulley block; a
 * bench or machine seat is a 1.5 pad on a 2.5 post, drawn only when the exercise is done on it; a pull-up
 * bar stands on two short uprights. The hand overlaps the equipment it holds.
 *
 * Construction (enforced by the audit in `movementGlyphAudit.ts`, run by `movementGlyphs.test.ts`): straight
 * lines and circular arcs only, every node on the quarter-unit grid, every subpath closed and running
 * clockwise (nonzero fill, so overlapping parts stay solid); parts that meet overlap with a solid core of at
 * least 1 unit, parts that do not meet keep at least 1.5 units apart (1.75 px at the 32 px disc); the ink's
 * larger dimension is 19.25 to 20.5 units, centred on (12, 12) within half a unit, inside the padded canvas
 * from 1.5 to 22.5. {@link GLYPH_SIZE_FOR_DISC} then puts the figure at 70 to 75 % of the disc diameter.
 *
 * Each glyph is data: one path string (absolute `M L A Z` and relative `h v` commands) and the head disc
 * `[cx, cy, r]`. {@link MovementGlyph} renders them as JSX and {@link movementGlyphMarkup} serializes them
 * (tests, the contact sheet). The whole SVG, tag included, stays within {@link MAX_GLYPH_MARKUP_BYTES}.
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

/** A filled path `d` string (closed, clockwise subpaths) or a filled disc `[cx, cy, r]`. */
export type GlyphShape = string | readonly [cx: number, cy: number, r: number];

/** Upper bound for one glyph's complete SVG markup at a given size, tag included. */
export const MAX_GLYPH_MARKUP_BYTES = 800;

/** The drawing grid: 24×24, like the app's icons. */
export const GLYPH_VIEW_BOX = '0 0 24 24';

/** Radius of every figure's head disc. */
export const GLYPH_HEAD_RADIUS = 2.25;

/** Disc sizes the badge supports (px): inline lists 32, rows 40, headers 56. */
export type GlyphBadgeSize = 32 | 40 | 56;

/**
 * Disc size → glyph size (px), seven eighths of the disc. A drawing 19.25 to 20.5 units across then
 * measures 70 to 75 % of the disc: 22.5 to 23.9 px in the 32 disc, 28.1 to 29.9 px in the 40 disc, 39.3 to
 * 41.9 px in the 56 disc. The glyph box stays inside the disc's border, so nothing is clipped.
 */
export const GLYPH_SIZE_FOR_DISC: Readonly<Record<GlyphBadgeSize, number>> = {
  32: 28,
  40: 35,
  56: 49,
};

export const MOVEMENT_GLYPH_SHAPES: Readonly<Record<MovementGlyphId, readonly GlyphShape[]>> = {
  // Back squat from the front, bottom position: the barbell across the shoulders with plates at both ends, the
  // hands holding it beside the head, hips sunk low between knees pushed out. Length scale k 1.
  squat: [
    'M14.25 11 14.25 13.75A2.25 2.25 0 0 1 9.75 13.75L9.75 11A2.25 2.25 0 0 1 14.25 11ZM13.25 9.25 15 9.75 14.75 8.5A1.25 1.25 0 0 1 17.25 8L17.5 11.25A1.25 1.25 0 0 1 16 12.75L12.75 11.75A1.25 1.25 0 0 1 13.25 9.25ZM11.25 11.75 8 12.75A1.25 1.25 0 0 1 6.5 11.25L6.75 8A1.25 1.25 0 0 1 9.25 8.5L9 9.75 10.75 9.25A1.25 1.25 0 0 1 11.25 11.75ZM13.25 12.75 16.75 14.75A1.25 1.25 0 0 1 17.5 16L17 20.25A1.25 1.25 0 0 1 14.5 20L14.75 16.5 12 14.75A1.25 1.25 0 0 1 13.25 12.75ZM12.25 14.75 9.25 16.5 9.5 20A1.25 1.25 0 0 1 7 20.25L6.5 16A1.25 1.25 0 0 1 7.25 14.75L11 12.75A1.25 1.25 0 0 1 12.25 14.75ZM2 9.25h20v1.5h-20ZM2 6.5h2.5v7h-2.5ZM19.5 6.5h2.5v7h-2.5Z',
    [12, 4.75, 2.25],
  ],
  // Kettlebell Romanian deadlift in profile, bottom: shins near vertical with the knees soft, hips pushed back,
  // a flat back tipped well forward, the arms hanging straight down to the kettlebell in front of the shins.
  // Length scale k 1.2.
  hinge: [
    'M12.25 10.25 9.75 12.25A2.25 2.25 0 0 1 6.75 9L9.25 6.75A2.25 2.25 0 0 1 12.25 10.25ZM12 8 15.25 15.5A1.25 1.25 0 0 1 13 16.5L9.5 9A1.25 1.25 0 0 1 12 8ZM9.5 10.5 10 15.75 9.75 20.75A1.25 1.25 0 0 1 7.25 20.75L7.5 15.75 7 10.75A1.25 1.25 0 0 1 9.5 10.5ZM12 19.5A2.5 2.5 0 1 1 16 19.5Z',
    [15.5, 4.5, 2.25],
  ],
  // Lunge in profile, bottom: front thigh level over the shin, rear knee just above the floor, torso upright,
  // the arm hanging at the side. Length scale k 1.37.
  lunge: [
    'M15.75 10.5 15.75 14.25A2.25 2.25 0 0 1 11.25 14.25L11.25 10.5A2.25 2.25 0 0 1 15.75 10.5ZM14.75 10 14 14.5 15 18.5A1.25 1.25 0 0 1 12.5 19L11.5 14.5 12.25 9.5A1.25 1.25 0 0 1 14.75 10ZM13.5 13 19.25 13A1.25 1.25 0 0 1 20.5 14.25L20.5 20A1.25 1.25 0 0 1 18 20L18 15.5 13.5 15.5A1.25 1.25 0 0 1 13.5 13ZM14.5 14.75 11.75 20A1.25 1.25 0 0 1 11 20.75L5.25 21.75A1.25 1.25 0 0 1 4.75 19.25L10 18.25 12.5 13.75A1.25 1.25 0 0 1 14.5 14.75Z',
    [13.5, 4.25, 2.25],
  ],
  // Bench press, lockout: lying on the bench (pad and post) with the head to the right, the arm straight up to
  // the barbell, seen side-on as a bar with its plates. Length scale k 1.31.
  horizontalPush: [
    'M13.5 17.75 10 17.75A2.25 2.25 0 0 1 10 13.25L13.5 13.25A2.25 2.25 0 0 1 13.5 17.75ZM12.5 15.5 12.5 6.75A1.25 1.25 0 0 1 15 6.75L15 15.5A1.25 1.25 0 0 1 12.5 15.5ZM9.5 16.75 5.5 15.5 4.75 19.75A1.25 1.25 0 0 1 2.25 19.25L3.25 13.75A1.25 1.25 0 0 1 4.75 12.75L10.25 14.25A1.25 1.25 0 0 1 9.5 16.75ZM8.75 16.75h7v1.5h-7ZM11 16.75h2.5v4h-2.5ZM7.75 6h12v1.5h-12ZM7.75 3.25h2.5v7h-2.5ZM17.25 3.25h2.5v7h-2.5Z',
    [19.75, 15.5, 2.25],
  ],
  // Dumbbell overhead press from the front, lockout: arms straight up and out in a Y, a dumbbell held level in
  // each hand, well above the head (the raise holds its arms level instead). Length scale k 0.99.
  verticalPush: [
    'M14.25 10.25 14.25 13A2.25 2.25 0 0 1 9.75 13L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM12.75 8.75 17.75 4.25A1.25 1.25 0 0 1 19.25 6.25L14.25 10.75A1.25 1.25 0 0 1 12.75 8.75ZM9.75 10.75 4.75 6.25A1.25 1.25 0 0 1 6.25 4.25L11.25 8.75A1.25 1.25 0 0 1 9.75 10.75ZM13.75 12.75 14.5 21.25A1.25 1.25 0 0 1 12.25 21.5L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 11.75 21.5A1.25 1.25 0 0 1 9.5 21.25L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM15.75 3 17.75 3 17.75 4.5 20.25 4.5 20.25 3 22.25 3 22.25 7.5 20.25 7.5 20.25 6 17.75 6 17.75 7.5 15.75 7.5ZM1.75 3 3.75 3 3.75 4.5 6.25 4.5 6.25 3 8.25 3 8.25 7.5 6.25 7.5 6.25 6 3.75 6 3.75 7.5 1.75 7.5Z',
    [12, 4, 2.25],
  ],
  // Seated cable row in profile, finish: sitting tall, the elbow pulled back past the torso, the hand at the
  // waist, the cable running level to the weight stack beyond the feet. Length scale k 1.14.
  horizontalPull: [
    'M9.5 13.75 9.25 16.75A2.25 2.25 0 0 1 4.75 16.5L5 13.25A2.25 2.25 0 0 1 9.5 13.75ZM7.5 14 3.75 14.75A1.25 1.25 0 0 1 3.25 12.25L7 11.5A1.25 1.25 0 0 1 7.5 14ZM3.25 12.25 7.5 12A1.25 1.25 0 0 1 7.75 14.5L3.5 14.75A1.25 1.25 0 0 1 3.25 12.25ZM7 15.25 16.75 15.25A1.25 1.25 0 0 1 16.75 17.75L7 17.75A1.25 1.25 0 0 1 7 15.25ZM7.5 12.5h13v1.5h-13ZM19.5 9.5h2.5v8.25h-2.5Z',
    [7.75, 7.25, 2.25],
  ],
  // Pull-up from the front, top: the chin over the bar, hands wide, elbows down and out, legs hanging; the bar
  // stands on two short uprights. Length scale k 0.96.
  verticalPull: [
    'M14.25 10.25 14.25 13A2.25 2.25 0 0 1 9.75 13L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM14 8.75 15.25 9.75 15.75 8.5A1.25 1.25 0 0 1 18.25 9.5L17 12.5A1.25 1.25 0 0 1 15 12.75L12.5 10.75A1.25 1.25 0 0 1 14 8.75ZM11.5 10.75 9 12.75A1.25 1.25 0 0 1 7 12.5L5.75 9.5A1.25 1.25 0 0 1 8.25 8.5L8.75 9.75 10 8.75A1.25 1.25 0 0 1 11.5 10.75ZM13.75 12.75 14 21A1.25 1.25 0 0 1 11.5 21L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 12.5 21A1.25 1.25 0 0 1 10 21L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM2 8.25h20v1.5h-20ZM2 4.25h1.5v5.5h-1.5ZM20.5 4.25h1.5v5.5h-1.5Z',
    [12, 4, 2.25],
  ],
  // Farmer's carry from the front, mid-stride: arms straight, angled out by a kettlebell in each hand, legs
  // apart. Length scale k 0.96.
  carry: [
    'M14.25 10.5 14.25 13.25A2.25 2.25 0 0 1 9.75 13.25L9.75 10.5A2.25 2.25 0 0 1 14.25 10.5ZM13.75 9 19 12.75A1.25 1.25 0 0 1 17.5 14.75L12.25 11A1.25 1.25 0 0 1 13.75 9ZM11.75 11 6.5 14.75A1.25 1.25 0 0 1 5 12.75L10.25 9A1.25 1.25 0 0 1 11.75 11ZM13.75 13 14.75 21A1.25 1.25 0 0 1 12.5 21.5L11.25 13.25A1.25 1.25 0 0 1 13.75 13ZM12.75 13.25 11.5 21.5A1.25 1.25 0 0 1 9.25 21L10.25 13A1.25 1.25 0 0 1 12.75 13.25ZM16.5 17.25A2.5 2.5 0 1 1 20.5 17.25ZM3.5 17.25A2.5 2.5 0 1 1 7.5 17.25Z',
    [12, 4.25, 2.25],
  ],
  // Forearm plank in profile, facing right: a straight line from heels to head, resting on the forearm, centred
  // on the canvas. Length scale k 0.98.
  core: [
    'M14.5 13.5 11.75 14A2.25 2.25 0 0 1 11 9.5L13.5 9A2.25 2.25 0 0 1 14.5 13.5ZM15.25 11.25 15.25 13.5 17.25 13.5A1.25 1.25 0 0 1 17.25 16L14 16A1.25 1.25 0 0 1 12.75 14.75L12.75 11.25A1.25 1.25 0 0 1 15.25 11.25ZM11.5 13 3.25 14.5A1.25 1.25 0 0 1 3 12L11.25 10.5A1.25 1.25 0 0 1 11.5 13Z',
    [20, 10.25, 2.25],
  ],
  // Running in profile, flight phase: front knee driven up, rear leg pushing back, the arm swinging forward and
  // up. Length scale k 1.25.
  conditioning: [
    'M15.5 10.75 14.5 14.25A2.25 2.25 0 0 1 10.25 13L11 9.75A2.25 2.25 0 0 1 15.5 10.75ZM13.75 8.25 17.25 9 19 6.25A1.25 1.25 0 0 1 21 7.75L18.75 11A1.25 1.25 0 0 1 17.5 11.5L13.25 10.75A1.25 1.25 0 0 1 13.75 8.25ZM14.25 10.5 11.25 12.5 11.75 15.75A1.25 1.25 0 0 1 9.25 16.25L8.75 12.25A1.25 1.25 0 0 1 9.25 11L12.75 8.5A1.25 1.25 0 0 1 14.25 10.5ZM12.75 12.5 17.75 14.25A1.25 1.25 0 0 1 18.5 15.75L17.25 20.75A1.25 1.25 0 0 1 14.75 20.25L15.75 16.25 12 14.75A1.25 1.25 0 0 1 12.75 12.5ZM13.5 14.25 10.25 18.75A1.25 1.25 0 0 1 9 19.25L3.75 17.75A1.25 1.25 0 0 1 4.5 15.25L8.75 16.5 11.25 12.75A1.25 1.25 0 0 1 13.5 14.25Z',
    [14.75, 4.25, 2.25],
  ],
  // Cobra stretch in profile: legs and hips on the floor, the chest lifted on a straight arm, the head up.
  // Length scale k 1.41.
  mobility: [
    'M19.5 12 17.25 15.25A2.25 2.25 0 0 1 13.75 12.75L16 9.5A2.25 2.25 0 0 1 19.5 12ZM19 10.75 18.75 20.25A1.25 1.25 0 0 1 16.25 20.25L16.5 10.75A1.25 1.25 0 0 1 19 10.75ZM15.5 15.25 9.5 15.5 3.5 15.5A1.25 1.25 0 0 1 3.5 13L9.5 13 15.5 12.75A1.25 1.25 0 0 1 15.5 15.25Z',
    [19.75, 5, 2.25],
  ],
  // Dumbbell curl in profile: the upper arm forward off the body, the forearm curling up, a dumbbell in the
  // hand. Length scale k 0.96.
  curl: [
    'M11.5 10.25 11.5 13A2.25 2.25 0 0 1 7 13L7 10.25A2.25 2.25 0 0 1 11.5 10.25ZM10 8.5 12.25 10 14.5 9.25A1.25 1.25 0 0 1 15.25 11.5L12.5 12.5A1.25 1.25 0 0 1 11.25 12.5L8.5 10.5A1.25 1.25 0 0 1 10 8.5ZM10.5 13 10.5 21A1.25 1.25 0 0 1 8 21L8 13A1.25 1.25 0 0 1 10.5 13ZM17.25 7.25 17.25 9.25 15.75 9.25 15.75 11.25 17.25 11.25 17.25 13.25 12.75 13.25 12.75 11.25 14.25 11.25 14.25 9.25 12.75 9.25 12.75 7.25Z',
    [9.25, 4, 2.25],
  ],
  // Cable triceps pushdown in profile: the elbow pinned at the side, the forearm pressing down and forward, the
  // cable running straight up to the pulley at the top. Length scale k 0.96.
  extension: [
    'M11.5 10.25 11.5 13A2.25 2.25 0 0 1 7 13L7 10.25A2.25 2.25 0 0 1 11.5 10.25ZM10.5 9 11.25 11.5 14.25 12.25A1.25 1.25 0 0 1 13.75 14.75L10 14A1.25 1.25 0 0 1 9 13L8 10A1.25 1.25 0 0 1 10.5 9ZM10.5 13 10.5 21A1.25 1.25 0 0 1 8 21L8 13A1.25 1.25 0 0 1 10.5 13ZM13.25 2h1.5v11.5h-1.5ZM13.25 2h4v2.5h-4Z',
    [9.25, 4, 2.25],
  ],
  // Dumbbell lateral raise from the front, top: arms straight out at shoulder height, a dumbbell held upright
  // in each hand. Length scale k 0.95.
  raise: [
    'M14.25 10.25 14.25 12.75A2.25 2.25 0 0 1 9.75 12.75L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM13 8.5 19.5 8.5A1.25 1.25 0 0 1 19.5 11L13 11A1.25 1.25 0 0 1 13 8.5ZM11 11 4.5 11A1.25 1.25 0 0 1 4.5 8.5L11 8.5A1.25 1.25 0 0 1 11 11ZM13.75 12.75 14.5 20.75A1.25 1.25 0 0 1 12 21L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 12 21A1.25 1.25 0 0 1 9.5 20.75L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM21.75 6.5 21.75 8.5 20.25 8.5 20.25 11 21.75 11 21.75 13 17.25 13 17.25 11 18.75 11 18.75 8.5 17.25 8.5 17.25 6.5ZM6.75 6.5 6.75 8.5 5.25 8.5 5.25 11 6.75 11 6.75 13 2.25 13 2.25 11 3.75 11 3.75 8.5 2.25 8.5 2.25 6.5Z',
    [12, 4, 2.25],
  ],
  // Seated leg extension in profile: sitting on the machine seat (pad and post), the shin extended up to the
  // square ankle pad. Length scale k 1.24.
  legIsolation: [
    'M10.25 11 10 14.25A2.25 2.25 0 0 1 5.5 14L5.75 10.5A2.25 2.25 0 0 1 10.25 11ZM9.25 9.75 10 13.75 12 17.25A1.25 1.25 0 0 1 9.75 18.5L7.75 14.75 6.75 10.25A1.25 1.25 0 0 1 9.25 9.75ZM7.75 13 12.75 13 17.25 10.75A1.25 1.25 0 0 1 18.25 13L13.25 15.5 7.75 15.5A1.25 1.25 0 0 1 7.75 13ZM5.25 14.5h7.75v1.5h-7.75ZM8.25 14.5h2.5v7.5h-2.5ZM15 10h2.5v2.5h-2.5Z',
    [8.5, 4.5, 2.25],
  ],
  // A dumbbell from the front, a short bar between two tall plates: the neutral fallback for anything with no
  // clear movement.
  generic: ['M2 11.25h20v1.5h-20ZM4 6h3.5v12h-3.5ZM16.5 6h3.5v12h-3.5Z'],
};

/** The complete `<svg>` markup of one glyph (decorative; no `<title>`), as {@link MovementGlyph} renders it. */
export function movementGlyphMarkup(id: MovementGlyphId, size?: number): string {
  const dimension = size === undefined ? '' : ` width="${String(size)}" height="${String(size)}"`;
  const body = MOVEMENT_GLYPH_SHAPES[id]
    .map((shape) =>
      typeof shape === 'string'
        ? `<path d="${shape}"/>`
        : `<circle cx="${String(shape[0])}" cy="${String(shape[1])}" r="${String(shape[2])}"/>`,
    )
    .join('');
  return `<svg viewBox="${GLYPH_VIEW_BOX}"${dimension} fill="currentColor">${body}</svg>`;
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
