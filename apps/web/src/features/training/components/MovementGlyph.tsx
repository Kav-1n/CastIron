/**
 * Movement-pattern glyph components (UI-glyphs; PRD PL-9).
 *
 * - `MovementGlyph`: the bare decorative SVG, coloured only by `currentColor`.
 * - `ExerciseGlyphBadge`: the glyph centred in the round disc of the picked Graphite Grid look (a raised disc
 *   with a 1 px border, the glyph at 60 % of the disc, as in the mock's 40 px / 24 px). Decorative: the row or
 *   header it sits in names the exercise.
 *
 * Token classes only (`bg-surface-raised`, `border-line-subtle`, `text-fg`): UI-theme gives the tokens their
 * lavender light and dark values and the badge follows. The drawings and the exercise → glyph mapping are in
 * `movementGlyphs.ts`.
 */
import {
  GLYPH_STROKE_WIDTH,
  GLYPH_VIEW_BOX,
  MOVEMENT_GLYPH_SHAPES,
  movementGlyphFor,
} from './movementGlyphs';
import type { MovementGlyphId } from './movementGlyphs';
import type { ExerciseRecord } from '../data';

export interface MovementGlyphProps {
  readonly glyph: MovementGlyphId;
  /** Width and height in px. */
  readonly size?: number;
  readonly className?: string;
}

export function MovementGlyph({ glyph, size = 24, className }: MovementGlyphProps) {
  return (
    <svg
      viewBox={GLYPH_VIEW_BOX}
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={GLYPH_STROKE_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-glyph={glyph}
      className={className}
    >
      {MOVEMENT_GLYPH_SHAPES[glyph].map((shape) =>
        typeof shape === 'string' ? (
          <path key={shape} d={shape} />
        ) : (
          <circle key={shape.join(',')} cx={shape[0]} cy={shape[1]} r={shape[2]} />
        ),
      )}
    </svg>
  );
}

/** Disc sizes the badge supports (px): inline lists 32, rows 40, headers 56. */
export type GlyphBadgeSize = 32 | 40 | 56;

/** Disc size → glyph size: 60 % of the disc, as in the picked look (40 → 24). */
const GLYPH_SIZE_FOR_DISC: Readonly<Record<GlyphBadgeSize, number>> = { 32: 20, 40: 24, 56: 34 };

const DISC_CLASS_FOR_SIZE: Readonly<Record<GlyphBadgeSize, string>> = {
  32: 'h-8 w-8',
  40: 'h-10 w-10',
  56: 'h-14 w-14',
};

export interface ExerciseGlyphBadgeProps {
  readonly exercise: Pick<ExerciseRecord, 'movementPattern' | 'primaryMuscles' | 'trackingMode'>;
  readonly size?: GlyphBadgeSize;
  readonly className?: string;
}

export function ExerciseGlyphBadge({ exercise, size = 40, className }: ExerciseGlyphBadgeProps) {
  const glyph = movementGlyphFor(exercise);
  return (
    <span
      aria-hidden="true"
      data-testid="exercise-glyph-badge"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-line-subtle bg-surface-raised text-fg ${DISC_CLASS_FOR_SIZE[size]}${className ? ` ${className}` : ''}`}
    >
      <MovementGlyph glyph={glyph} size={GLYPH_SIZE_FOR_DISC[size]} />
    </span>
  );
}
