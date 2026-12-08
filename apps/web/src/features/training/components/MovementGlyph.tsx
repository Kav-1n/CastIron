/**
 * Movement-pattern glyph components (UI-glyphs; PRD PL-9).
 *
 * - `MovementGlyph`: the bare decorative SVG, a filled solid silhouette coloured only by `currentColor`
 *   (no stroke), so it follows the text colour in light, dark, increased contrast and forced colours.
 * - `ExerciseGlyphBadge`: the glyph centred in the round disc of the picked Graphite Grid look (a sunken disc
 *   with a 1 px border). The figure measures 65 to 75 % of the disc (`GLYPH_SIZE_FOR_DISC`). Decorative: the
 *   row or header it sits in names the exercise.
 *
 * The disc is sized in px, not rem, so it keeps its proportion to the px-sized glyph when the user zooms text
 * to 200 % (the rows around it reflow instead). Token classes only (`bg-surface-sunken`, `border-line`,
 * `text-fg`): the sunken fill and the default border set the disc apart from the raised list and the canvas
 * alike; UI-theme gives the tokens their lavender light and dark values and the badge follows. The drawings, sizes and the exercise → glyph mapping
 * are in `movementGlyphs.ts`.
 */
import {
  GLYPH_SIZE_FOR_DISC,
  GLYPH_VIEW_BOX,
  MOVEMENT_GLYPH_SHAPES,
  movementGlyphFor,
} from './movementGlyphs';
import type { GlyphBadgeSize, MovementGlyphId } from './movementGlyphs';
import type { ExerciseRecord } from '../data';

export type { GlyphBadgeSize } from './movementGlyphs';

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
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      data-glyph={glyph}
      className={className}
    >
      {MOVEMENT_GLYPH_SHAPES[glyph].map((shape, index) =>
        typeof shape === 'string' ? (
          <path key={`${String(index)}-${shape}`} d={shape} />
        ) : (
          <circle
            key={`${String(index)}-${shape.join(',')}`}
            cx={shape[0]}
            cy={shape[1]}
            r={shape[2]}
          />
        ),
      )}
    </svg>
  );
}

const DISC_CLASS_FOR_SIZE: Readonly<Record<GlyphBadgeSize, string>> = {
  32: 'h-[32px] w-[32px]',
  40: 'h-[40px] w-[40px]',
  56: 'h-[56px] w-[56px]',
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
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-surface-sunken text-fg ${DISC_CLASS_FOR_SIZE[size]}${className ? ` ${className}` : ''}`}
    >
      <MovementGlyph glyph={glyph} size={GLYPH_SIZE_FOR_DISC[size]} />
    </span>
  );
}
