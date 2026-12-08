/**
 * Movement-pattern glyph components (UI-glyphs; PRD PL-9).
 *
 * - `MovementGlyph`: the bare decorative SVG, coloured only by `currentColor`. Its stroke renders at 2 px
 *   whatever the size, like a Lucide icon with `absoluteStrokeWidth`.
 * - `ExerciseGlyphBadge`: the glyph centred in the round disc of the picked Graphite Grid look (a sunken disc
 *   with a 1 px border). The figure measures 70 to 75 % of the disc (`GLYPH_SIZE_FOR_DISC`). Decorative: the
 *   row or header it sits in names the exercise.
 *
 * The disc is sized in px, not rem, so it keeps its proportion to the px-sized glyph when the user zooms text
 * to 200 % (the rows around it reflow instead). Token classes only (`bg-surface-sunken`, `border-line`,
 * `text-fg`): the sunken fill and the default border set the disc apart from the raised list and the canvas
 * alike; UI-theme gives the tokens their lavender light and dark values and the badge follows. The drawings, sizes and the exercise → glyph mapping
 * are in `movementGlyphs.ts`.
 */
import {
  GLYPH_RECT_RADIUS,
  GLYPH_SIZE_FOR_DISC,
  GLYPH_VIEW_BOX,
  MOVEMENT_GLYPH_SHAPES,
  glyphStrokeWidth,
  movementGlyphFor,
} from './movementGlyphs';
import type { GlyphBadgeSize, MovementGlyphId } from './movementGlyphs';
import type { ExerciseRecord } from '../data';

export type { GlyphBadgeSize } from './movementGlyphs';

export interface MovementGlyphProps {
  readonly glyph: MovementGlyphId;
  /** Width and height in px. The stroke stays 2 px at any size. */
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
      strokeWidth={glyphStrokeWidth(size)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-glyph={glyph}
      className={className}
    >
      {MOVEMENT_GLYPH_SHAPES[glyph].map((shape, index) => {
        if (typeof shape === 'string') return <path key={`${String(index)}-${shape}`} d={shape} />;
        const key = `${String(index)}-${shape.join(',')}`;
        return shape.length === 4 ? (
          <rect
            key={key}
            x={shape[0]}
            y={shape[1]}
            width={shape[2]}
            height={shape[3]}
            rx={GLYPH_RECT_RADIUS}
          />
        ) : (
          <circle key={key} cx={shape[0]} cy={shape[1]} r={shape[2]} />
        );
      })}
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
