/**
 * Lazy-loaded SVG body canvas for `MuscleMap` (`components.md` §4.8).
 *
 * Kept in a dedicated chunk with `bodyArt.ts` so the vendored anatomical paths only download
 * when a muscle map renders.
 */
import { useState, type KeyboardEvent } from 'react';
import type { Muscle } from '@castiron/core/schema';
import { MUSCLE_LABELS } from '../../copy';
import { BODY_ART, type MuscleArtPart } from './bodyArt';
import { MUSCLE_MAP_FIGURE_STYLE, MUSCLE_MAP_ROW_STYLE, MUSCLE_MAP_SVG_STYLE } from './layout';
import './MuscleMap.css';

export interface MuscleMapCanvasProps {
  readonly mode: 'roles' | 'heat';
  readonly primarySet: ReadonlySet<Muscle>;
  readonly secondarySet: ReadonlySet<Muscle>;
  readonly heat: Readonly<Partial<Record<Muscle, number>>>;
  readonly selectedMuscle: Muscle | null;
  readonly onSelectMuscle?: ((muscle: Muscle) => void) | undefined;
  /** True only when interactive AND not nested inside an `aria-hidden="true"` container. */
  readonly keyboardInteractive: boolean;
}

const HEAT_FILLS = [
  'var(--muscle-0)',
  'var(--muscle-1)',
  'var(--muscle-2)',
  'var(--muscle-3)',
  'var(--muscle-4)',
] as const;

const LANDMARK_SLUGS = new Set(['head', 'hair', 'hands', 'feet', 'knees', 'ankles']);

function heatTier(value: number): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 0.25) return 1;
  if (value < 0.5) return 2;
  if (value < 0.75) return 3;
  return 4;
}

interface PartPresentation {
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly roleAttr?: 'base' | 'idle' | 'primary' | 'secondary';
  readonly heatAttr?: '0' | '1' | '2' | '3' | '4';
}

function getPartPresentation(
  part: MuscleArtPart,
  mode: 'roles' | 'heat',
  primarySet: ReadonlySet<Muscle>,
  secondarySet: ReadonlySet<Muscle>,
  heat: Readonly<Partial<Record<Muscle, number>>>,
  selectedMuscle: Muscle | null,
): PartPresentation {
  const { muscle, slug } = part;

  if (muscle === null) {
    const isHeadOrHair = slug === 'head' || slug === 'hair';
    const isHeatUncatalogedBody = mode === 'heat' && !LANDMARK_SLUGS.has(slug);
    return {
      fill: isHeatUncatalogedBody ? 'var(--muscle-0)' : 'var(--muscle-map-base)',
      stroke: isHeadOrHair ? 'var(--muscle-stroke)' : 'var(--muscle-map-seam)',
      strokeWidth: isHeadOrHair ? 1.15 : 0.7,
      roleAttr: 'base',
    };
  }

  const isSelected = selectedMuscle === muscle;

  if (mode === 'heat') {
    const tier = heatTier(heat[muscle] ?? 0);
    return {
      fill: HEAT_FILLS[tier],
      stroke: isSelected ? 'var(--focus-ring)' : 'var(--muscle-stroke)',
      strokeWidth: isSelected ? 2.5 : tier >= 3 ? 1.05 : 0.75,
      heatAttr: String(tier) as '0' | '1' | '2' | '3' | '4',
    };
  }

  if (primarySet.has(muscle)) {
    return {
      fill: 'var(--muscle-map-primary)',
      stroke: isSelected ? 'var(--focus-ring)' : 'var(--surface-raised)',
      strokeWidth: isSelected ? 2.5 : 1.0,
      roleAttr: 'primary',
    };
  }

  if (secondarySet.has(muscle)) {
    return {
      fill: 'var(--muscle-map-secondary)',
      stroke: isSelected ? 'var(--focus-ring)' : 'var(--surface-raised)',
      strokeWidth: isSelected ? 2.5 : 1.0,
      roleAttr: 'secondary',
    };
  }

  return {
    fill: 'var(--muscle-map-base)',
    stroke: isSelected ? 'var(--focus-ring)' : 'var(--muscle-map-seam)',
    strokeWidth: isSelected ? 2.5 : 0.75,
    roleAttr: 'idle',
  };
}

export function MuscleMapCanvas({
  mode,
  primarySet,
  secondarySet,
  heat,
  selectedMuscle,
  onSelectMuscle,
  keyboardInteractive,
}: MuscleMapCanvasProps) {
  const [hoveredMuscle, setHoveredMuscle] = useState<Muscle | null>(null);
  const [focusedMuscle, setFocusedMuscle] = useState<Muscle | null>(null);

  const highlightedMuscles = new Set<Muscle>();
  if (selectedMuscle !== null) highlightedMuscles.add(selectedMuscle);
  if (onSelectMuscle !== undefined) {
    if (hoveredMuscle !== null) highlightedMuscles.add(hoveredMuscle);
    if (focusedMuscle !== null) highlightedMuscles.add(focusedMuscle);
  }

  const renderPart = (part: MuscleArtPart, view: 'front' | 'back') => {
    const style = getPartPresentation(part, mode, primarySet, secondarySet, heat, selectedMuscle);
    const { muscle } = part;
    const isSelected = muscle !== null && selectedMuscle === muscle;
    const isInteractive = muscle !== null && onSelectMuscle !== undefined;
    const isKeyboardTarget = isInteractive && keyboardInteractive;

    const handleKeyDown = isKeyboardTarget
      ? (event: KeyboardEvent<SVGGElement>) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelectMuscle(muscle);
          }
        }
      : undefined;

    return (
      <g
        key={part.id}
        data-muscle-part={part.id}
        data-muscle={muscle ?? undefined}
        data-muscle-role={style.roleAttr}
        data-muscle-heat={style.heatAttr}
        data-muscle-selected={isSelected ? 'true' : undefined}
        data-interactive={isInteractive ? 'true' : undefined}
        role={isKeyboardTarget ? 'button' : undefined}
        tabIndex={isKeyboardTarget ? 0 : undefined}
        aria-label={
          isKeyboardTarget
            ? `${MUSCLE_LABELS[muscle]} (${view === 'front' ? 'front' : 'back'})`
            : undefined
        }
        aria-pressed={isKeyboardTarget ? isSelected : undefined}
        onClick={
          isInteractive
            ? () => {
                onSelectMuscle(muscle);
              }
            : undefined
        }
        onMouseEnter={
          isInteractive
            ? () => {
                setHoveredMuscle(muscle);
              }
            : undefined
        }
        onMouseLeave={
          isInteractive
            ? () => {
                setHoveredMuscle((prev) => (prev === muscle ? null : prev));
              }
            : undefined
        }
        onFocus={
          isKeyboardTarget
            ? () => {
                setFocusedMuscle(muscle);
              }
            : undefined
        }
        onBlur={
          isKeyboardTarget
            ? () => {
                setFocusedMuscle((prev) => (prev === muscle ? null : prev));
              }
            : undefined
        }
        onKeyDown={handleKeyDown}
      >
        {part.paths.map((d, index) => (
          <path
            key={index}
            d={d}
            fill={style.fill}
            stroke={style.stroke}
            strokeWidth={style.strokeWidth}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    );
  };

  const renderFigure = (view: 'front' | 'back') => {
    const viewArt = BODY_ART[view];
    const overlayParts =
      highlightedMuscles.size === 0
        ? []
        : viewArt.parts.filter(
            (part) => part.muscle !== null && highlightedMuscles.has(part.muscle),
          );

    return (
      <figure style={MUSCLE_MAP_FIGURE_STYLE}>
        <svg
          viewBox={viewArt.viewBox}
          className="muscle-map-svg"
          style={MUSCLE_MAP_SVG_STYLE}
          aria-hidden={keyboardInteractive ? undefined : 'true'}
          focusable={keyboardInteractive ? undefined : 'false'}
        >
          {viewArt.parts.map((part) => renderPart(part, view))}
          <path
            data-muscle-outline="true"
            d={viewArt.outline}
            fill="none"
            stroke="var(--muscle-stroke)"
            strokeWidth={1.35}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          {overlayParts.length > 0 ? (
            <g data-muscle-focus-overlay="true" pointerEvents="none">
              {overlayParts.map((part) =>
                part.paths.map((d, index) => (
                  <path
                    key={`halo-${part.id}-${String(index)}`}
                    data-muscle-focus-halo="true"
                    d={d}
                    fill="none"
                    stroke="var(--muscle-map-halo)"
                    strokeWidth={4.75}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )),
              )}
              {overlayParts.map((part) =>
                part.paths.map((d, index) => (
                  <path
                    key={`ring-${part.id}-${String(index)}`}
                    data-muscle-focus-ring="true"
                    d={d}
                    fill="none"
                    stroke="var(--muscle-map-ring)"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )),
              )}
            </g>
          ) : null}
        </svg>
        <figcaption className="text-[length:var(--text-xs)] font-medium text-fg-muted">
          {view === 'front' ? 'Front' : 'Back'}
        </figcaption>
      </figure>
    );
  };

  return (
    <div style={MUSCLE_MAP_ROW_STYLE}>
      {renderFigure('front')}
      {renderFigure('back')}
    </div>
  );
}
