/**
 * Compact inline SVG sparkline shared by Body's Measurements panel and Today's Weight trend card (TD-4).
 *
 * Renders nothing for fewer than two points (never draws a misleading flat line). Uses `role="img"` with a
 * caller-provided plain-English summary as its accessible name, and inherits colour via `currentColor` so it
 * adapts cleanly across light, dark, increased-contrast and forced-colours modes.
 */
export interface SparklineProps {
  readonly values: readonly number[];
  /**
   * Optional numeric x-coordinates matching `values` (e.g. day offsets from the first point) so gaps
   * between weigh-ins show proportionally along the x-axis. Omitting `xValues` keeps even index spacing.
   */
  readonly xValues?: readonly number[];
  /** Plain-English accessible summary of the trend (read by screen readers as the image name). */
  readonly label: string;
  readonly width?: number;
  readonly height?: number;
  /** Maximum trailing points plotted. Defaults to 12 to preserve the Measurements row sparkline. */
  readonly maxPoints?: number;
  /** Highlights the latest point with a small filled dot. */
  readonly showEndDot?: boolean;
  readonly className?: string;
}

const DEFAULT_WIDTH = 64;
const DEFAULT_HEIGHT = 24;
const DEFAULT_MAX_POINTS = 12;

export function Sparkline({
  values,
  xValues,
  label,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  maxPoints = DEFAULT_MAX_POINTS,
  showEndDot = false,
  className = 'text-accent',
}: SparklineProps) {
  if (values.length < 2) return null;
  const limit = Math.max(2, maxPoints);
  const recent = values.slice(-limit);
  const recentX = xValues && xValues.length === values.length ? xValues.slice(-limit) : null;
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const span = max - min || 1;
  const padX = showEndDot ? 4 : 2;
  const padY = showEndDot ? 4 : 2;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);

  const xMin = recentX ? Math.min(...recentX) : 0;
  const xMax = recentX ? Math.max(...recentX) : 0;
  const xSpan = xMax - xMin;
  const useXScale = recentX !== null && Number.isFinite(xSpan) && xSpan > 0;
  const step = innerW / (recent.length - 1);

  const coords = recent.map((v, i) => ({
    x: useXScale ? padX + (((recentX[i] ?? xMin) - xMin) / xSpan) * innerW : padX + i * step,
    y: height - padY - ((v - min) / span) * innerH,
  }));
  const points = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];

  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      className={`shrink-0 ${className}`.trim()}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {showEndDot && last ? (
        <circle cx={last.x.toFixed(1)} cy={last.y.toFixed(1)} r="3" fill="currentColor" />
      ) : null}
    </svg>
  );
}
