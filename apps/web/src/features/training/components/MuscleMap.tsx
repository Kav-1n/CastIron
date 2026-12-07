/**
 * Original front + back anatomical MuscleMap SVG (B6a deliverable 14, `components.md` §4.8).
 *
 * - Covers all 17 `MUSCLES` of ARCHITECTURE §4.8.
 * - Two modes:
 *   1. `roles` (default): highlights `primary` and `secondary` muscles (Exercise detail & Finish summary).
 *   2. `heat`: 0–1 intensity per muscle (for B7b's weekly volume / freshness heatmap).
 * - Token colours only (`--muscle-0..4`, `--accent`, `--muscle-stroke`, `--focus-ring`).
 * - Never relies on colour alone: secondary and heat tiers layer SVG patterns & distinct stroke styles,
 *   and a full text summary / legend is always rendered alongside the graphic.
 */
import { useId, useMemo } from 'react';
import { MUSCLES, type Muscle } from '@castiron/core/schema';
import { MUSCLE_LABELS } from '../copy';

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
  /** Optional click handler for interactive muscle selection. */
  readonly onSelectMuscle?: (muscle: Muscle) => void;
  /** Show visible text legend below the SVG (default `true`). */
  readonly showLegend?: boolean;
  readonly className?: string;
}

interface MuscleRegion {
  readonly muscle: Muscle;
  readonly view: 'front' | 'back';
  readonly paths: readonly string[];
}

/**
 * Original geometric silhouette regions for all 17 muscles across front (0..120) and back (0..120)
 * viewBoxes (`0 0 120 260` each). Every member of `MUSCLES` has at least one region.
 */
const MUSCLE_REGIONS: readonly MuscleRegion[] = [
  // Front view (120×260)
  { muscle: 'neck', view: 'front', paths: ['M53 38 H67 V48 H53 Z'] },
  {
    muscle: 'traps',
    view: 'front',
    paths: ['M44 46 L53 42 V50 L39 54 Z', 'M76 46 L67 42 V50 L81 54 Z'],
  },
  {
    muscle: 'shoulders',
    view: 'front',
    paths: [
      'M28 53 C28 47 36 46 41 51 L38 68 C31 67 27 61 28 53 Z',
      'M92 53 C92 47 84 46 79 51 L82 68 C89 67 93 61 92 53 Z',
    ],
  },
  {
    muscle: 'chest',
    view: 'front',
    paths: ['M41 52 H59 V74 C52 75 43 72 41 66 Z', 'M79 52 H61 V74 C68 75 77 72 79 66 Z'],
  },
  {
    muscle: 'biceps',
    view: 'front',
    paths: ['M28 69 L38 69 L36 96 L26 95 Z', 'M92 69 L82 69 L84 96 L94 95 Z'],
  },
  {
    muscle: 'forearms',
    view: 'front',
    paths: ['M25 98 L35 98 L31 130 L21 128 Z', 'M95 98 L85 98 L89 130 L99 128 Z'],
  },
  {
    muscle: 'abdominals',
    view: 'front',
    paths: ['M47 76 H73 V122 C66 126 54 126 47 122 Z'],
  },
  {
    muscle: 'abductors',
    view: 'front',
    paths: ['M37 126 L44 126 L43 152 L35 148 Z', 'M83 126 L76 126 L77 152 L85 148 Z'],
  },
  {
    muscle: 'adductors',
    view: 'front',
    paths: ['M53 130 L59 130 L57 166 L51 164 Z', 'M67 130 L61 130 L63 166 L69 164 Z'],
  },
  {
    muscle: 'quadriceps',
    view: 'front',
    paths: ['M38 148 L52 132 L51 186 L40 186 Z', 'M82 148 L68 132 L69 186 L80 186 Z'],
  },
  {
    muscle: 'calves',
    view: 'front',
    paths: ['M40 194 L50 194 L48 236 L41 236 Z', 'M80 194 L70 194 L72 236 L79 236 Z'],
  },

  // Back view (120×260)
  { muscle: 'neck', view: 'back', paths: ['M53 38 H67 V47 H53 Z'] },
  {
    muscle: 'traps',
    view: 'back',
    paths: ['M44 47 L60 44 L76 47 L72 68 L60 76 L48 68 Z'],
  },
  {
    muscle: 'shoulders',
    view: 'back',
    paths: [
      'M28 53 C28 47 36 46 42 50 L39 68 C32 67 27 61 28 53 Z',
      'M92 53 C92 47 84 46 78 50 L81 68 C88 67 93 61 92 53 Z',
    ],
  },
  {
    muscle: 'middle-back',
    view: 'back',
    paths: ['M47 68 L60 76 L73 68 L71 95 H49 Z'],
  },
  {
    muscle: 'lats',
    view: 'back',
    paths: ['M39 68 L47 68 L48 102 L42 96 Z', 'M81 68 L73 68 L72 102 L78 96 Z'],
  },
  {
    muscle: 'lower-back',
    view: 'back',
    paths: ['M47 97 H73 L75 119 H45 Z'],
  },
  {
    muscle: 'triceps',
    view: 'back',
    paths: ['M28 69 L38 69 L36 96 L26 95 Z', 'M92 69 L82 69 L84 96 L94 95 Z'],
  },
  {
    muscle: 'forearms',
    view: 'back',
    paths: ['M25 98 L35 98 L31 130 L21 128 Z', 'M95 98 L85 98 L89 130 L99 128 Z'],
  },
  {
    muscle: 'glutes',
    view: 'back',
    paths: ['M42 121 H59 V148 C50 150 41 144 41 134 Z', 'M78 121 H61 V148 C70 150 79 144 79 134 Z'],
  },
  {
    muscle: 'hamstrings',
    view: 'back',
    paths: ['M40 150 H57 L55 188 H41 Z', 'M80 150 H63 L65 188 H79 Z'],
  },
  {
    muscle: 'calves',
    view: 'back',
    paths: ['M40 194 L53 194 L50 236 L41 236 Z', 'M80 194 L67 194 L70 236 L79 236 Z'],
  },
];

function heatTier(value: number): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 0.25) return 1;
  if (value < 0.5) return 2;
  if (value < 0.75) return 3;
  return 4;
}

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
  const uid = useId().replace(/:/g, '');
  const secondaryPatternId = `muscle-hatch-${uid}`;
  const heatHighPatternId = `muscle-cross-${uid}`;

  const primarySet = useMemo(() => new Set<Muscle>(primary), [primary]);
  const secondarySet = useMemo(() => new Set<Muscle>(secondary), [secondary]);

  const summaryText = useMemo(() => {
    if (mode === 'heat') {
      const active = MUSCLES.filter((m) => (heat[m] ?? 0) > 0)
        .sort((a, b) => (heat[b] ?? 0) - (heat[a] ?? 0))
        .map((m) => `${MUSCLE_LABELS[m]} ${Math.round(Math.min(1, heat[m] ?? 0) * 100)}%`);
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

  const getRegionStyle = (
    muscle: Muscle,
  ): {
    readonly fill: string;
    readonly overlayPattern: string | null;
    readonly stroke: string;
    readonly strokeWidth: number;
    readonly strokeDasharray?: string;
  } => {
    const isSelected = selectedMuscle === muscle;
    if (mode === 'heat') {
      const tier = heatTier(heat[muscle] ?? 0);
      const fills = [
        'var(--muscle-0)',
        'var(--muscle-1)',
        'var(--muscle-2)',
        'var(--muscle-3)',
        'var(--muscle-4)',
      ] as const;
      return {
        fill: fills[tier],
        overlayPattern:
          tier >= 3
            ? `url(#${heatHighPatternId})`
            : tier >= 1
              ? `url(#${secondaryPatternId})`
              : null,
        stroke: isSelected ? 'var(--focus-ring)' : 'var(--muscle-stroke)',
        strokeWidth: isSelected ? 2.5 : tier >= 3 ? 1.75 : 1,
        ...(tier === 1 || tier === 2 ? { strokeDasharray: '3 2' } : {}),
      };
    }

    if (primarySet.has(muscle)) {
      return {
        fill: 'var(--accent)',
        overlayPattern: null,
        stroke: isSelected ? 'var(--focus-ring)' : 'var(--text-primary)',
        strokeWidth: isSelected ? 2.5 : 1.75,
      };
    }
    if (secondarySet.has(muscle)) {
      return {
        fill: 'var(--muscle-2)',
        overlayPattern: `url(#${secondaryPatternId})`,
        stroke: isSelected ? 'var(--focus-ring)' : 'var(--muscle-stroke)',
        strokeWidth: isSelected ? 2.5 : 1.25,
        strokeDasharray: '3 2',
      };
    }
    return {
      fill: 'var(--muscle-0)',
      overlayPattern: null,
      stroke: isSelected ? 'var(--focus-ring)' : 'var(--muscle-stroke)',
      strokeWidth: isSelected ? 2.5 : 0.75,
    };
  };

  const renderFigure = (view: 'front' | 'back') => {
    const regions = MUSCLE_REGIONS.filter((r) => r.view === view);
    return (
      <figure className="m-0 flex flex-col items-center gap-1">
        <svg
          viewBox="0 0 120 250"
          className="h-44 w-24 shrink-0 sm:h-48 sm:w-28"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id={secondaryPatternId}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--surface-canvas)"
                strokeWidth="2"
                strokeOpacity="0.65"
              />
            </pattern>
            <pattern id={heatHighPatternId} width="7" height="7" patternUnits="userSpaceOnUse">
              <path
                d="M0 3.5 H7 M3.5 0 V7"
                stroke="var(--surface-canvas)"
                strokeWidth="1.2"
                strokeOpacity="0.45"
              />
            </pattern>
          </defs>

          {/* Head and base body outline */}
          <circle
            cx="60"
            cy="22"
            r="13"
            fill="var(--muscle-0)"
            stroke="var(--muscle-stroke)"
            strokeWidth="1"
          />
          <rect
            x="40"
            y="236"
            width="10"
            height="10"
            rx="3"
            fill="var(--muscle-0)"
            stroke="var(--muscle-stroke)"
            strokeWidth="0.75"
          />
          <rect
            x="70"
            y="236"
            width="10"
            height="10"
            rx="3"
            fill="var(--muscle-0)"
            stroke="var(--muscle-stroke)"
            strokeWidth="0.75"
          />

          {regions.map((region) => {
            const style = getRegionStyle(region.muscle);
            return (
              <g
                key={`${view}-${region.muscle}`}
                data-muscle={region.muscle}
                onClick={
                  onSelectMuscle
                    ? () => {
                        onSelectMuscle(region.muscle);
                      }
                    : undefined
                }
                style={onSelectMuscle ? { cursor: 'pointer' } : undefined}
              >
                {region.paths.map((d, i) => (
                  <g key={i}>
                    <path
                      d={d}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth={style.strokeWidth}
                      strokeDasharray={style.strokeDasharray}
                    />
                    {style.overlayPattern ? (
                      <path d={d} fill={style.overlayPattern} pointerEvents="none" />
                    ) : null}
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
        <figcaption className="text-[length:var(--text-xs)] font-medium text-fg-muted">
          {view === 'front' ? 'Front' : 'Back'}
        </figcaption>
      </figure>
    );
  };

  return (
    <div
      data-ui="muscle-map"
      role="img"
      aria-label={summaryText}
      className={`flex flex-col gap-3 ${className}`.trim()}
    >
      <div className="flex items-center justify-center gap-6">
        {renderFigure('front')}
        {renderFigure('back')}
      </div>

      {showLegend && mode === 'roles' ? (
        <div className="flex flex-col gap-1.5 text-[length:var(--text-sm)]">
          {primary.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 rounded-[2px] border-2 border-fg bg-accent"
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
                  className="inline-block h-3 w-3 rounded-[2px] border border-dashed border-line-strong bg-[var(--muscle-2)]"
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
    </div>
  );
}
