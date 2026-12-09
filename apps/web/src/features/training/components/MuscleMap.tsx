/**
 * Front + back anatomical MuscleMap SVG (`components.md` §4.8, ADR-0006 §4).
 *
 * - Uses vendored male body art from `react-native-body-highlighter` v3.2.0 (MIT) in a lazy chunk
 *   (`muscle-map/MuscleMapCanvas.tsx` + `muscle-map/bodyArt.ts`) with a container-sized placeholder
 *   matching the loaded figure geometry so loading causes zero layout shift (CLS = 0).
 * - Covers all 17 `MUSCLES` of ARCHITECTURE §4.8 (mapping `obliques` into `abdominals`, grouping
 *   teres major with `lats`, splitting `upper-back` into `lats` and infraspinatus/teres minor
 *   `middle-back`, and splitting `gluteal` into `abductors` / gluteus medius and `glutes` / gluteus
 *   maximus).
 * - Two modes:
 *   1. `roles` (default): highlights `primary` (`--muscle-primary`, warm red) and `secondary`
 *      (`--muscle-secondary`, lighter orange/yellow) on a neutral grey body (`--muscle-body`) with
 *      no hatching or patterns, paired with a visible text legend.
 *   2. `heat`: 0–1 intensity per muscle on the warm sequential `--muscle-0..4` ramp, paired with a
 *      compact colour key unless `showLegend={false}`.
 * - Forced-colors (`@media (forced-colors: active)`) renders with OS system colours (`Canvas`,
 *   `CanvasText`, `Highlight`, `GrayText`, `LinkText`) and shape/stroke-weight cues.
 */
import { Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MUSCLES, type Muscle } from '@castiron/core/schema';
import { retryableLazy } from '@/lib/quietLazy';
import { CHUNK_FAILED_MUSCLE_MAP } from '../chunkCopy';
import { MUSCLE_LABELS } from '../copy';
import { ChunkCardBoundary } from './ChunkCardBoundary';
import {
  MUSCLE_MAP_FIGURE_STYLE,
  MUSCLE_MAP_ROW_STYLE,
  MUSCLE_MAP_STAGE_STYLE,
  MUSCLE_MAP_SVG_STYLE,
} from './muscle-map/layout';
import './MuscleMapLegend.css';

export interface MuscleMapProps {
  readonly mode?: 'roles' | 'heat';
  /** Highlighted primary muscles when `mode === 'roles'`. */
  readonly primary?: readonly Muscle[];
  /** Highlighted secondary muscles when `mode === 'roles'`. */
  readonly secondary?: readonly Muscle[];
  /** Normalized 0–1 heat per muscle when `mode === 'heat'`. */
  readonly heat?: Readonly<Partial<Record<Muscle, number>>>;
  /** Optional currently selected muscle (for interactive heatmaps). */
  readonly selectedMuscle?: Muscle | null;
  /** Optional click/keyboard handler for interactive muscle selection. */
  readonly onSelectMuscle?: (muscle: Muscle) => void;
  /** Show visible text legend below the SVG (default `true`). */
  readonly showLegend?: boolean;
  readonly className?: string;
}

/**
 * `retryableLazy` (K57): a failed canvas chunk is held while the page unloads (WebKit cancels the download on
 * navigation) and otherwise rethrows after the grace period. The `ChunkCardBoundary` that the `MuscleMap` export puts
 * around the whole figure catches it, so every user of this component (routine editor, logger, exercise detail, finish summary, volume detail) keeps
 * its page and shows a "Couldn't load the muscle map" message with Try again, which imports the canvas again. The
 * training host (`hosts.tsx`) has its own boundary for the case where this module's own chunk fails.
 */
const LazyMuscleMapCanvas = retryableLazy(() =>
  import('./muscle-map/MuscleMapCanvas').then((mod) => ({ default: mod.MuscleMapCanvas })),
);

/**
 * Reserves the figure stage height (SVG + `0.375rem` gap + `1.125rem` Front/Back caption) so the
 * inline failure fallback swaps back to the canvas with zero layout shift (K57-M1, K86, MM-1N F1).
 * The legend renders outside `ChunkCardBoundary` in both states so wrapped legends and 200% text
 * never shift the content below.
 */
export const MUSCLE_MAP_STAGE_MIN_HEIGHT = `calc(${String(MUSCLE_MAP_SVG_STYLE.height)} + 1.5rem)`;

const HEAT_SWATCH_TOKENS = [
  'var(--muscle-0)',
  'var(--muscle-1)',
  'var(--muscle-2)',
  'var(--muscle-3)',
  'var(--muscle-4)',
] as const;

const SWATCH_BASE_CLASS = [
  'inline-block h-3.5 w-3.5 shrink-0 rounded-[3px]',
  'border border-[var(--muscle-stroke)]',
].join(' ');

const PRIMARY_SWATCH_CLASS = `${SWATCH_BASE_CLASS} bg-[var(--muscle-primary)]`;
const SECONDARY_SWATCH_CLASS = `${SWATCH_BASE_CLASS} bg-[var(--muscle-secondary)]`;

const HEAT_LEGEND_CLASS = [
  'flex flex-wrap items-center justify-center',
  'gap-x-2 gap-y-1 text-[length:var(--text-xs)] text-fg-muted',
].join(' ');

function MuscleMapFiguresPlaceholder() {
  return (
    <div aria-hidden="true" data-muscle-map-placeholder="true" style={MUSCLE_MAP_ROW_STYLE}>
      {(['Front', 'Back'] as const).map((label) => (
        <div key={label} style={MUSCLE_MAP_FIGURE_STYLE}>
          <div className="rounded-md bg-surface-sunken" style={MUSCLE_MAP_SVG_STYLE} />
          <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">{label}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The figure stage, its failure fallback, and the legend. The boundary wraps only the figure stage
 * inside `[data-muscle-map-stage]` (`container-type: inline-size`) so `100cqi` matches the stage
 * width and the legend stays mounted in both states (zero shift even when the legend wraps or text
 * scales to 200%, MM-1N F1). The `role="img"` / `role="group"` root sits inside the boundary so
 * the failure fallback's "Try again" button is never nested inside `role="img"` (K57-M1).
 */
export function MuscleMap({
  mode = 'roles',
  primary = [],
  secondary = [],
  heat = {},
  selectedMuscle = null,
  onSelectMuscle,
  showLegend = true,
  className = '',
}: MuscleMapProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [hiddenByAncestor, setHiddenByAncestor] = useState(false);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setHiddenByAncestor(el.closest('[aria-hidden="true"]') !== null);
  }, []);

  const primarySet = useMemo(() => new Set<Muscle>(primary), [primary]);
  const secondarySet = useMemo(() => new Set<Muscle>(secondary), [secondary]);

  const summaryText = useMemo(() => {
    if (mode === 'heat') {
      const active = MUSCLES.filter((m) => (heat[m] ?? 0) > 0)
        .sort((a, b) => (heat[b] ?? 0) - (heat[a] ?? 0))
        .map((m) => `${MUSCLE_LABELS[m]} ${String(Math.round(Math.min(1, heat[m] ?? 0) * 100))}%`);
      return active.length > 0
        ? `Muscle activity map: ${active.join(', ')}.`
        : 'Muscle activity map: no muscles highlighted.';
    }
    const parts: string[] = [];
    if (primary.length > 0) {
      parts.push(`Primary muscles: ${primary.map((m) => MUSCLE_LABELS[m]).join(', ')}`);
    }
    if (secondary.length > 0) {
      parts.push(`Secondary muscles: ${secondary.map((m) => MUSCLE_LABELS[m]).join(', ')}`);
    }
    return parts.length > 0
      ? `Muscle map. ${parts.join('. ')}.`
      : 'Muscle map: no muscles highlighted.';
  }, [heat, mode, primary, secondary]);

  const keyboardInteractive = onSelectMuscle !== undefined && !hiddenByAncestor;

  return (
    <div
      ref={rootRef}
      data-ui="muscle-map"
      className={`flex min-w-0 max-w-full flex-col gap-3 ${className}`.trim()}
    >
      <div data-muscle-map-stage="true" style={MUSCLE_MAP_STAGE_STYLE}>
        <ChunkCardBoundary
          widget="muscleMapCanvas"
          message={CHUNK_FAILED_MUSCLE_MAP}
          minHeight={MUSCLE_MAP_STAGE_MIN_HEIGHT}
        >
          <div role={keyboardInteractive ? 'group' : 'img'} aria-label={summaryText}>
            <Suspense fallback={<MuscleMapFiguresPlaceholder />}>
              <LazyMuscleMapCanvas
                mode={mode}
                primarySet={primarySet}
                secondarySet={secondarySet}
                heat={heat}
                selectedMuscle={selectedMuscle}
                onSelectMuscle={onSelectMuscle}
                keyboardInteractive={keyboardInteractive}
              />
            </Suspense>
          </div>
        </ChunkCardBoundary>
      </div>

      {showLegend && mode === 'roles' ? (
        <div
          data-muscle-legend="true"
          className="flex flex-col gap-1.5 text-[length:var(--text-sm)]"
        >
          {primary.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                <span
                  aria-hidden="true"
                  data-muscle-swatch="primary"
                  className={PRIMARY_SWATCH_CLASS}
                />
                Primary:
              </span>
              <span className="text-fg-muted">
                {primary.map((m) => MUSCLE_LABELS[m]).join(', ')}
              </span>
            </div>
          ) : null}
          {secondary.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                <span
                  aria-hidden="true"
                  data-muscle-swatch="secondary"
                  className={SECONDARY_SWATCH_CLASS}
                />
                Secondary:
              </span>
              <span className="text-fg-muted">
                {secondary.map((m) => MUSCLE_LABELS[m]).join(', ')}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {showLegend && mode === 'heat' ? (
        <div aria-hidden="true" data-muscle-legend="heat" className={HEAT_LEGEND_CLASS}>
          <span className="whitespace-nowrap">No sets</span>
          <span className="inline-flex max-w-full flex-wrap items-center gap-1">
            {HEAT_SWATCH_TOKENS.map((token, tier) => (
              <span
                key={token}
                data-muscle-heat-swatch={String(tier)}
                className={SWATCH_BASE_CLASS}
                style={{ backgroundColor: token }}
              />
            ))}
          </span>
          <span className="whitespace-nowrap">More sets</span>
        </div>
      ) : null}
    </div>
  );
}
