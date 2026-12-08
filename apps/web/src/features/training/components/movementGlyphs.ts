/**
 * Castiron movement-pattern glyphs (UI-glyphs; PRD PL-9, ADR-0002 amendment of 2026-12-08).
 *
 * Sixteen small pictograms, one per movement, drawn for Castiron and licensed with the app (AGPL-3.0-only,
 * `docs/DATA_LICENSES.md`). Drawn on the grid from the canon below; nothing is copied, traced or imitated
 * from an icon or pictogram set, a thumbnail or a photo.
 *
 * Style (redraw round 3, Kavin, 2026-12-08; poses redrawn in rounds 4 and 5): filled solid silhouettes, one
 * family. Each glyph is solid ink in `currentColor` (`fill="currentColor"`, no stroke anywhere), so it follows
 * the text colour in light, dark, increased contrast and forced colours. Only the movement glyphs use this
 * style; the app's icons stay Lucide outlines.
 *
 * One figure canon for every glyph: a solid round head of `r` 2.25 with a clear neck gap of at least 1.5
 * units above the torso; a solid capsule torso 4.5 units wide; arms and legs solid limbs 2.5 units thick
 * with round ends (upper arm 3.5, forearm 3.25, thigh 4.25 and shin 4.25 units before scaling). No faces,
 * hands or feet. Profile figures face right; front views where the movement reads best from the front. Each
 * glyph shows the key moment the coaching cue names (the bottom of a squat, the lockout of a press). Head,
 * neck gap, torso width and limb thickness are the same in every glyph; the segment lengths carry one length
 * scale per glyph (`k`, 0.95 to 1.18, noted beside each drawing) so that compact poses (a plank, a sphinx)
 * still fill most of the canvas without their limbs outgrowing the standing figures.
 *
 * Equipment has one grammar, drawn as solid shapes: a barbell is a bar 1.5 units thick with a tall plate at
 * each end; a dumbbell is a short handle 1.5 thick between two plates; a kettlebell is a flat-based bell under
 * an open handle, so a white window shows between hand and bell; a cable is a 1.5 line to a weight stack, or,
 * for the pushdown, straight up to the top pulley arm of a weight-stack column; a bench or machine seat is a
 * pad on a post (the leg-extension machine adds a base and an ankle roller), drawn only when the exercise is
 * done on it; a pull-up bar is a bar with short uprights at its ends. The hand overlaps the equipment it holds.
 *
 * Construction (enforced by the audit in `movementGlyphAudit.ts`, run by `movementGlyphs.test.ts`): straight
 * lines and circular arcs only, every node on the quarter-unit grid, every subpath closed and running
 * clockwise (nonzero fill, so overlapping parts stay solid); parts that meet overlap with a solid core of at
 * least 1 unit, parts that do not meet keep at least 1.5 units apart along every exposed stretch of their
 * outlines (1.75 px at the 32 px disc); the ink's larger dimension is 18 to 20.5 units, centred on (12, 12)
 * within half a unit, inside the padded canvas from 1.5 to 22.5. {@link GLYPH_SIZE_FOR_DISC} then puts the
 * figure at 65 to 75 % of the disc diameter (standing figures 72 to 75 %, compact poses down to about 66 %).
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
 * Disc size → glyph size (px), seven eighths of the disc. A drawing 18 to 20.5 units across then measures
 * 65 to 75 % of the disc: 21 to 23.9 px in the 32 disc, 26.3 to 29.9 px in the 40 disc, 36.8 to 41.9 px in
 * the 56 disc. The glyph box stays inside the disc's border, so nothing is clipped.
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
  // Kettlebell deadlift in profile, bottom: shins vertical, hips pushed back, a flat back tipped forward about
  // 30 degrees with the head leading, the arm straight down to the kettlebell in front of the shins (open
  // handle, a white gap between arm and legs). Length scale k 1.12.
  hinge: [
    'M11.25 11 8.75 12.5A2.25 2.25 0 0 1 6.5 8.5L9 7A2.25 2.25 0 0 1 11.25 11ZM12 7.75 16.75 13.5A1.25 1.25 0 0 1 15 15L10 9.25A1.25 1.25 0 0 1 12 7.75ZM8.75 10.5 8.5 20A1.25 1.25 0 0 1 6 20L6.25 10.5A1.25 1.25 0 0 1 8.75 10.5ZM14 14 18 14 18 19 16.75 19 16.75 15.5 15.25 15.5 15.25 19 14 19ZM14.5 22A2.5 2.5 0 1 1 17.5 22Z',
    [14.5, 4.5, 2.25],
  ],
  // Lunge in profile, bottom: front thigh level over the shin, rear knee just above the floor, torso upright,
  // the arm hanging at the side. Length scale k 1.18.
  lunge: [
    'M15.5 11.25 15.5 14.5A2.25 2.25 0 0 1 11 14.5L11 11.25A2.25 2.25 0 0 1 15.5 11.25ZM14.5 10.75 13.75 14.5 14.75 18A1.25 1.25 0 0 1 12.25 18.5L11.25 14.5 12 10.25A1.25 1.25 0 0 1 14.5 10.75ZM13.25 13.25 18.25 13.25A1.25 1.25 0 0 1 19.5 14.5L19.5 19.5A1.25 1.25 0 0 1 17 19.5L17 15.75 13.25 15.75A1.25 1.25 0 0 1 13.25 13.25ZM14.25 15 12 19.5A1.25 1.25 0 0 1 11 20.25L6.25 21A1.25 1.25 0 0 1 5.75 18.5L10 17.75 12.25 14A1.25 1.25 0 0 1 14.25 15Z',
    [13.25, 5, 2.25],
  ],
  // Bench press, lockout: lying on the bench (pad and post, the pad clear below the body) with the head to the
  // right, the arm straight up to a slim barbell seen side-on with its plates. Length scale k 1.18.
  horizontalPush: [
    'M12.75 16.25 9.5 16.25A2.25 2.25 0 0 1 9.5 11.75L12.75 11.75A2.25 2.25 0 0 1 12.75 16.25ZM12 14 12 6A1.25 1.25 0 0 1 14.5 6L14.5 14A1.25 1.25 0 0 1 12 14ZM9.5 15.25 5.75 15.25 5.25 19A1.25 1.25 0 0 1 2.75 19L3.25 14A1.25 1.25 0 0 1 4.5 12.75L9.5 12.75A1.25 1.25 0 0 1 9.5 15.25ZM8 17.75h7.25v1.5h-7.25ZM10.5 17.75h2.5v2.5h-2.5ZM7.25 5.25h12v1.5h-12ZM7.25 3.75h2v4.5h-2ZM17.25 3.75h2v4.5h-2Z',
    [19, 14, 2.25],
  ],
  // Dumbbell overhead press from the front, lockout: arms straight up and out in a Y, a dumbbell held level in
  // each hand, well above the head (the raise holds its arms level instead). Length scale k 0.99.
  verticalPush: [
    'M14.25 10.25 14.25 13A2.25 2.25 0 0 1 9.75 13L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM12.75 8.75 17.75 4.25A1.25 1.25 0 0 1 19.25 6.25L14.25 10.75A1.25 1.25 0 0 1 12.75 8.75ZM9.75 10.75 4.75 6.25A1.25 1.25 0 0 1 6.25 4.25L11.25 8.75A1.25 1.25 0 0 1 9.75 10.75ZM13.75 12.75 14.5 21.25A1.25 1.25 0 0 1 12.25 21.5L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 11.75 21.5A1.25 1.25 0 0 1 9.5 21.25L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM15.75 3 17.75 3 17.75 4.5 20.25 4.5 20.25 3 22.25 3 22.25 7.5 20.25 7.5 20.25 6 17.75 6 17.75 7.5 15.75 7.5ZM1.75 3 3.75 3 3.75 4.5 6.25 4.5 6.25 3 8.25 3 8.25 7.5 6.25 7.5 6.25 6 3.75 6 3.75 7.5 1.75 7.5Z',
    [12, 4, 2.25],
  ],
  // Seated cable row in profile, finish: sitting tall, the elbow pulled back past the torso, the hand at the
  // waist, the cable running level to the weight stack beyond the feet, clear of the legs. Length scale k 1.15.
  horizontalPull: [
    'M9.75 12.5 9.75 15.75A2.25 2.25 0 0 1 5.25 15.5L5.25 12.5A2.25 2.25 0 0 1 9.75 12.5ZM7.75 13 3.75 13.5A1.25 1.25 0 0 1 3.25 11L7.25 10.5A1.25 1.25 0 0 1 7.75 13ZM3.25 11 6.75 10.25A1.25 1.25 0 0 1 7.5 12.5L3.75 13.5A1.25 1.25 0 0 1 3.25 11ZM7.75 14.5 17 17.5A1.25 1.25 0 0 1 16.25 19.75L7 16.75A1.25 1.25 0 0 1 7.75 14.5ZM7.25 10.5h13.25v1.5h-13.25ZM19.5 7.5h2.5v12.5h-2.5Z',
    [7.75, 6.25, 2.25],
  ],
  // Pull-up from the front, top: the chin over the bar, hands wide on a bar with short uprights at its ends,
  // elbows down and out, legs hanging. Length scale k 0.99.
  verticalPull: [
    'M14.25 10.25 14.25 13A2.25 2.25 0 0 1 9.75 13L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM13 8.5 15.75 7.5 16.75 5A1.25 1.25 0 0 1 19 6L18 9A1.25 1.25 0 0 1 17.25 9.75L14 11A1.25 1.25 0 0 1 13 8.5ZM10 11 6.75 9.75A1.25 1.25 0 0 1 6 9L5 6A1.25 1.25 0 0 1 7.25 5L8.25 7.5 11 8.5A1.25 1.25 0 0 1 10 11ZM13.75 12.75 14.5 21.25A1.25 1.25 0 0 1 12.25 21.5L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 11.75 21.5A1.25 1.25 0 0 1 9.5 21.25L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM2 4.75h20v1.5h-20ZM2 4.75h1.5v6h-1.5ZM20.5 4.75h1.5v6h-1.5Z',
    [12, 4, 2.25],
  ],
  // Farmer's carry from the front: elbows out, forearms hanging straight down, an open-handle kettlebell in
  // each hand clear of the legs, so the outline drops straight down. Length scale k 0.96.
  carry: [
    'M14.25 10.25 14.25 13A2.25 2.25 0 0 1 9.75 13L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM14.5 8.75 17.25 10.25A1.25 1.25 0 0 1 17.75 11L18.75 14A1.25 1.25 0 0 1 16.25 14.75L15.5 12.25 13.25 10.75A1.25 1.25 0 0 1 14.5 8.75ZM11 10.75 8.5 12.25 7.75 14.75A1.25 1.25 0 0 1 5.25 14L6.25 11A1.25 1.25 0 0 1 6.75 10.25L9.75 8.75A1.25 1.25 0 0 1 11 10.75ZM13.5 13 13.5 21A1.25 1.25 0 0 1 11 21L11 13A1.25 1.25 0 0 1 13.5 13ZM13 13 13 21A1.25 1.25 0 0 1 10.5 21L10.5 13A1.25 1.25 0 0 1 13 13ZM15.75 14.25h3.5v4.75h-1v-3.25h-1.5v3.25h-1ZM16 22A2.5 2.5 0 1 1 19 22ZM4.75 14.25h3.5v4.75h-1v-3.25h-1.5v3.25h-1ZM5 22A2.5 2.5 0 1 1 8 22Z',
    [12, 4, 2.25],
  ],
  // Forearm plank in profile, facing right: a straight line from the toes on the floor up to the head, resting
  // on the forearm under the shoulder. Length scale k 1.
  core: [
    'M14.75 14 12.25 15A2.25 2.25 0 0 1 10.75 10.75L13.25 10A2.25 2.25 0 0 1 14.75 14ZM16 11.75 16 15.25A1.25 1.25 0 0 1 13.5 15.25L13.5 11.75A1.25 1.25 0 0 1 16 11.75ZM14.75 14 18 14A1.25 1.25 0 0 1 18 16.5L14.75 16.5A1.25 1.25 0 0 1 14.75 14ZM11.75 14 3.75 17A1.25 1.25 0 0 1 3 14.5L11 11.75A1.25 1.25 0 0 1 11.75 14Z',
    [19.5, 9, 2.25],
  ],
  // Running in profile, flight phase: front knee driven up, rear leg pushing back, the arm swinging forward and
  // up. Length scale k 1.18.
  conditioning: [
    'M15.5 11.25 14.5 14.5A2.25 2.25 0 0 1 10.25 13.25L11 10.25A2.25 2.25 0 0 1 15.5 11.25ZM13.75 8.75 17 9.25 18.75 7A1.25 1.25 0 0 1 20.75 8.25L18.5 11.5A1.25 1.25 0 0 1 17.25 12L13.25 11.25A1.25 1.25 0 0 1 13.75 8.75ZM14.25 11 11.5 13 12 16A1.25 1.25 0 0 1 9.5 16.5L8.75 12.5A1.25 1.25 0 0 1 9.25 11.25L12.75 9A1.25 1.25 0 0 1 14.25 11ZM12.75 12.75 17.5 14.5A1.25 1.25 0 0 1 18.25 16L17 20.75A1.25 1.25 0 0 1 14.5 20L15.5 16.5 12 15A1.25 1.25 0 0 1 12.75 12.75ZM13.5 14.5 10.5 18.75A1.25 1.25 0 0 1 9.25 19.25L4.25 18A1.25 1.25 0 0 1 5 15.5L9 16.5 11.5 13.25A1.25 1.25 0 0 1 13.5 14.5Z',
    [14.75, 4.75, 2.25],
  ],
  // Sphinx (low cobra) stretch in profile: legs and hips flat on the floor, the chest arched up on the forearm,
  // the upper arm upright, the head up. Length scale k 1.18.
  mobility: [
    'M17.5 15 15.5 17.75A2.25 2.25 0 0 1 12 14.75L14 12.25A2.25 2.25 0 0 1 17.5 15ZM17.5 13 17.5 17.25A1.25 1.25 0 0 1 15 17.25L15 13A1.25 1.25 0 0 1 17.5 13ZM16.25 16 20 16A1.25 1.25 0 0 1 20 18.5L16.25 18.5A1.25 1.25 0 0 1 16.25 16ZM14 17.5 4 18.5A1.25 1.25 0 0 1 3.75 16L13.75 15A1.25 1.25 0 0 1 14 17.5Z',
    [17.25, 7.75, 2.25],
  ],
  // Two-arm dumbbell curl from the front: elbows low beside the waist, forearms curled up and out in a V, a
  // dumbbell held level in each hand clear of the head. Length scale k 0.96.
  curl: [
    'M14.25 10.25 14.25 13A2.25 2.25 0 0 1 9.75 13L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM15 9 16 10.25 16.75 9.25A1.25 1.25 0 0 1 18.75 10.75L17 13.25A1.25 1.25 0 0 1 15 13.25L13 10.5A1.25 1.25 0 0 1 15 9ZM11 10.5 9 13.25A1.25 1.25 0 0 1 7 13.25L5.25 10.75A1.25 1.25 0 0 1 7.25 9.25L8 10.25 9 9A1.25 1.25 0 0 1 11 10.5ZM13.75 12.75 14.25 21A1.25 1.25 0 0 1 11.75 21L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 12.25 21A1.25 1.25 0 0 1 9.75 21L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM16 8.25h2v1h1.5v-1h2v3.5h-2v-1h-1.5v1h-2ZM8 11.75h-2v-1h-1.5v1h-2v-3.5h2v1h1.5v-1h2Z',
    [12, 4, 2.25],
  ],
  // Cable triceps pushdown in profile: the elbow pinned at the side, the forearm pressing down and forward on a
  // short bar, the cable running up to the top pulley arm of a weight-stack column. Length scale k 0.96.
  extension: [
    'M9 10.25 9 13A2.25 2.25 0 0 1 4.5 12.75L4.5 10.25A2.25 2.25 0 0 1 9 10.25ZM9.25 10 10 13.25A1.25 1.25 0 0 1 7.75 13.75L6.75 10.5A1.25 1.25 0 0 1 9.25 10ZM9.25 12.25 12.25 13.5A1.25 1.25 0 0 1 11.25 15.75L8.5 14.75A1.25 1.25 0 0 1 9.25 12.25ZM8 13 8 21A1.25 1.25 0 0 1 5.5 21L5.5 13A1.25 1.25 0 0 1 8 13ZM11 1.75h1.5v12.75h-1.5ZM11 1.75h8.5v1.5h-8.5ZM15.5 1.75h4v20.5h-4ZM10 13.75h3.5v1.5h-3.5Z',
    [7, 4, 2.25],
  ],
  // Dumbbell lateral raise from the front, top: arms straight out at shoulder height, a dumbbell held upright
  // in each hand. Length scale k 0.95.
  raise: [
    'M14.25 10.25 14.25 12.75A2.25 2.25 0 0 1 9.75 12.75L9.75 10.25A2.25 2.25 0 0 1 14.25 10.25ZM13 8.5 19.5 8.5A1.25 1.25 0 0 1 19.5 11L13 11A1.25 1.25 0 0 1 13 8.5ZM11 11 4.5 11A1.25 1.25 0 0 1 4.5 8.5L11 8.5A1.25 1.25 0 0 1 11 11ZM13.75 12.75 14.5 20.75A1.25 1.25 0 0 1 12 21L11.25 13A1.25 1.25 0 0 1 13.75 12.75ZM12.75 13 12 21A1.25 1.25 0 0 1 9.5 20.75L10.25 12.75A1.25 1.25 0 0 1 12.75 13ZM21.75 6.5 21.75 8.5 20.25 8.5 20.25 11 21.75 11 21.75 13 17.25 13 17.25 11 18.75 11 18.75 8.5 17.25 8.5 17.25 6.5ZM6.75 6.5 6.75 8.5 5.25 8.5 5.25 11 6.75 11 6.75 13 2.25 13 2.25 11 3.75 11 3.75 8.5 2.25 8.5 2.25 6.5Z',
    [12, 4, 2.25],
  ],
  // Seated leg extension in profile: sitting on the machine seat (a seat pad on a post and a base), the working
  // shin extended up under the ankle roller, the other leg hanging. Length scale k 1.18.
  legIsolation: [
    'M10.5 11 10.5 14.25A2.25 2.25 0 0 1 6 14.25L6 11A2.25 2.25 0 0 1 10.5 11ZM9.5 10.25 9.75 13.5 12.75 14.5A1.25 1.25 0 0 1 11.75 16.75L8.25 15.5A1.25 1.25 0 0 1 7.5 14.5L7 10.25A1.25 1.25 0 0 1 9.5 10.25ZM8.25 13 13 13 17.75 11.75A1.25 1.25 0 0 1 18.25 14.25L13.25 15.5 8.25 15.5A1.25 1.25 0 0 1 8.25 13ZM8.5 13 13.25 14A1.25 1.25 0 0 1 14.25 15.5L13.75 20.5A1.25 1.25 0 0 1 11.25 20.25L11.75 16.25 8 15.5A1.25 1.25 0 0 1 8.5 13ZM4.75 14.5h5.5v2.5h-5.5ZM6.5 16h2v5h-2ZM4.5 20h5v1.5h-5ZM16.75 13.75 15.75 10 17.5 9.5 18.5 13.25Z',
    [8.5, 4.75, 2.25],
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
