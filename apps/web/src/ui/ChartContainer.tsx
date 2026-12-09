import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';
import { Table as TableIcon } from 'lucide-react';
import type uPlot from 'uplot';
import { ToggleButton } from './ToggleButton';
import { LoadingSkeleton } from './Feedback';
import { SegmentedControl, type SegmentedOption } from './RadioGroup';

export type ChartSeriesStyle = {
  readonly colorToken: string;
  readonly dash: readonly number[];
  readonly strokeWidth: number;
  readonly marker: 'circle' | 'square' | 'triangle' | 'diamond' | 'hollow-circle' | 'cross';
};

/**
 * Okabe-Ito-derived CVD-safe series styles pairing token colour with distinct dash pattern
 * and point marker shape (D1 `tokens.md` §2). Colour is never the sole encoding.
 */
export const CHART_SERIES_STYLES: readonly ChartSeriesStyle[] = [
  { colorToken: '--chart-1', dash: [], strokeWidth: 2.5, marker: 'circle' },
  { colorToken: '--chart-2', dash: [6, 4], strokeWidth: 2, marker: 'square' },
  { colorToken: '--chart-3', dash: [2, 3], strokeWidth: 2.5, marker: 'triangle' },
  { colorToken: '--chart-4', dash: [8, 3, 2, 3], strokeWidth: 2, marker: 'diamond' },
  { colorToken: '--chart-5', dash: [10, 4], strokeWidth: 2, marker: 'hollow-circle' },
  { colorToken: '--chart-6', dash: [], strokeWidth: 1.5, marker: 'cross' },
];

export interface ChartSeries {
  readonly id: string;
  readonly label: string;
  readonly unit?: string;
  readonly values: readonly (number | null)[];
  readonly pointsOnly?: boolean;
  readonly formatValue?: (value: number) => string;
}

export interface ChartContainerProps<R extends string = string> {
  readonly title: string;
  /** Required plain-English summary for accessibility (ARCH §16, PRD PR-6). */
  readonly summary: string;
  readonly labels: readonly string[];
  /** Numeric X coordinates (e.g. epoch seconds or indices). Defaults to `0..labels.length-1`. */
  readonly xValues?: readonly number[];
  readonly series: readonly ChartSeries[];
  readonly isEstimate?: boolean;
  readonly rangeOptions?: readonly SegmentedOption<R>[];
  readonly range?: R;
  readonly onRangeChange?: (range: R) => void;
  readonly emptyMessage?: string;
  readonly isLoading?: boolean;
  readonly height?: number;
  readonly className?: string;
}

/**
 * Reads a resolved CSS custom property for uPlot's canvas API (which does not accept `var(...)`).
 * The hex fallback matches the dark-theme token in `tokens.css` and is used only when custom
 * properties resolve empty (for example in unstyled headless test environments).
 */
function readCssColor(token: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return val || fallback;
}

function defaultFormat(value: number | null | undefined, unit?: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

const YEAR_LABEL_RE = /\b\d{4}\b/;

/** Minimum CSS-px distance between x-axis ticks; widens when labels carry a 4-digit year (Q3F-3c r5). */
function xAxisTickSpace(labels: readonly string[]): number {
  return labels.some((label) => YEAR_LABEL_RE.test(label)) ? 96 : 80;
}

/**
 * Accessible time-series chart container powered by dynamically imported `uPlot` 1.6 (ADR-0002).
 * Always exposes a plain-English summary, non-colour legend encodings, interactive crosshair
 * readout bar, and an accessible React Aria `Table` data view (PRD PR-6, ARCH §16).
 */
export function ChartContainer<R extends string = string>({
  title,
  summary,
  labels,
  xValues,
  series,
  isEstimate = false,
  rangeOptions,
  range,
  onRangeChange,
  emptyMessage = 'Not enough data to plot yet.',
  isLoading = false,
  height = 220,
  className = '',
}: ChartContainerProps<R>) {
  const titleId = useId();
  const [showTable, setShowTable] = useState(false);
  const [plotError, setPlotError] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [themeRev, setThemeRev] = useState(0);
  const hostRef = useRef<HTMLDivElement | null>(null);

  // Re-read CSS custom properties and redraw uPlot whenever theme or contrast changes.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const bump = () => {
      setThemeRev((rev) => rev + 1);
    };

    const observer = typeof MutationObserver !== 'undefined' ? new MutationObserver(bump) : null;
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-contrast'],
    });

    const colorSchemeQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const contrastQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-contrast: more)')
        : null;

    colorSchemeQuery?.addEventListener('change', bump);
    contrastQuery?.addEventListener('change', bump);

    return () => {
      observer?.disconnect();
      colorSchemeQuery?.removeEventListener('change', bump);
      contrastQuery?.removeEventListener('change', bump);
    };
  }, []);

  const hasData =
    labels.length > 0 &&
    series.some((s) => s.values.some((v) => typeof v === 'number' && Number.isFinite(v)));

  const resolvedX = useMemo(
    () => (xValues && xValues.length === labels.length ? [...xValues] : labels.map((_, i) => i)),
    [labels, xValues],
  );

  useEffect(() => {
    const container = hostRef.current;
    if (!container || !hasData || isLoading || showTable) return;

    let cancelled = false;
    let instance: uPlot | null = null;
    let resizeObserver: ResizeObserver | null = null;

    async function mountPlot() {
      try {
        const mod = await import('uplot');
        await import('uplot/dist/uPlot.min.css');
        if (cancelled || !container) return;

        const UPlotCtor = mod.default;
        // Fallback hex values mirror dark-theme tokens (`--chart-axis`, `--chart-grid`, `--chart-1`)
        // and apply only if CSS custom properties resolve empty.
        const axisColor = readCssColor('--chart-axis', '#a5b0be');
        const gridColor = readCssColor('--chart-grid', '#262e3a');
        const width = Math.max(120, Math.floor(container.clientWidth) || 260);

        const uplotSeries: uPlot.Series[] = [
          {},
          ...series.map((s, idx) => {
            const style =
              CHART_SERIES_STYLES[idx % CHART_SERIES_STYLES.length] ?? CHART_SERIES_STYLES[0];
            const stroke = readCssColor(style?.colorToken ?? '--chart-1', '#b8a6f8');
            const cfg: uPlot.Series = {
              label: s.label,
              stroke,
              width: style?.strokeWidth ?? 2,
              dash: style ? [...style.dash] : [],
              ...(s.pointsOnly ? { paths: () => null } : {}),
              points: {
                show: s.pointsOnly === true || labels.length <= 24,
                size: s.pointsOnly ? 6 : 5,
                fill: stroke,
                stroke,
              },
            };
            return cfg;
          }),
        ];

        const data: uPlot.AlignedData = [
          resolvedX,
          ...series.map((s) => s.values.map((v) => (v === null ? null : v))),
        ];

        const opts: uPlot.Options = {
          width,
          height,
          legend: { show: false },
          scales: { x: { time: false } },
          axes: [
            {
              stroke: axisColor,
              space: xAxisTickSpace(labels),
              grid: { stroke: gridColor, width: 1 },
              values: (_u, splits) =>
                splits.map((v) => {
                  const idx = Math.round(v);
                  return labels[idx] ?? '';
                }),
            },
            {
              stroke: axisColor,
              grid: { stroke: gridColor, width: 1 },
            },
          ],
          hooks: {
            setCursor: [
              (u) => {
                const idx = u.cursor.idx;
                setHoveredIdx(typeof idx === 'number' ? idx : null);
              },
            ],
          },
          series: uplotSeries,
        };

        container.replaceChildren();
        instance = new UPlotCtor(opts, data, container);
        setPlotError(false);

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry || !instance) return;
            const nextWidth = Math.max(120, Math.floor(entry.contentRect.width));
            instance.setSize({ width: nextWidth, height });
          });
          resizeObserver.observe(container);
        }
      } catch {
        if (!cancelled) setPlotError(true);
      }
    }

    void mountPlot();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      instance?.destroy();
      setHoveredIdx(null);
    };
  }, [hasData, height, isLoading, labels, resolvedX, series, showTable, themeRev]);

  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < labels.length ? hoveredIdx : null;
  const activeLabel = activeIdx !== null ? labels[activeIdx] : null;

  return (
    <section
      data-ui="card"
      aria-labelledby={titleId}
      className={`flex min-w-0 flex-col gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)] ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 id={titleId} className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
            {title}
          </h2>
          {isEstimate ? (
            <span className="inline-flex items-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-fg-muted">
              Estimate
            </span>
          ) : null}
        </div>
        {rangeOptions && range && onRangeChange ? (
          <SegmentedControl
            aria-label={`${title} time range`}
            options={rangeOptions}
            value={range}
            onChange={onRangeChange}
          />
        ) : null}
      </div>

      <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">{summary}</p>

      {isLoading ? (
        <LoadingSkeleton className="w-full" label={`Loading ${title} chart`} />
      ) : !hasData ? (
        <p className="m-0 rounded-[var(--radius-md)] bg-surface-sunken p-4 text-[length:var(--text-sm)] text-fg-muted">
          {emptyMessage}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[length:var(--text-xs)] text-fg-muted">
            {series.map((s, idx) => {
              const style =
                CHART_SERIES_STYLES[idx % CHART_SERIES_STYLES.length] ?? CHART_SERIES_STYLES[0];
              const dashAttr = style && style.dash.length > 0 ? style.dash.join(' ') : undefined;
              const swatchColor = `var(${style?.colorToken ?? '--chart-1'})`;
              return (
                <span key={s.id} className="inline-flex items-center gap-1.5">
                  <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true">
                    {s.pointsOnly ? (
                      <circle cx="11" cy="5" r="3.5" fill={swatchColor} />
                    ) : (
                      <line
                        x1="1"
                        y1="5"
                        x2="21"
                        y2="5"
                        stroke={swatchColor}
                        strokeWidth={style?.strokeWidth ?? 2}
                        strokeDasharray={dashAttr}
                      />
                    )}
                  </svg>
                  <span>{s.label}</span>
                </span>
              );
            })}
          </div>

          {activeIdx !== null && activeLabel !== null ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-sm)] bg-surface-sunken px-3 py-1.5 text-[length:var(--text-xs)] text-fg">
              <span className="font-semibold">{activeLabel}</span>
              {series.map((s) => {
                const raw = s.values[activeIdx] ?? null;
                const formatted =
                  raw !== null && s.formatValue ? s.formatValue(raw) : defaultFormat(raw, s.unit);
                return (
                  <span key={s.id}>
                    {s.label}: <strong>{formatted}</strong>
                  </span>
                );
              })}
            </div>
          ) : null}

          {!showTable && !plotError ? (
            <div
              ref={hostRef}
              data-ui="chart-canvas"
              role="img"
              aria-label={summary}
              className="w-full overflow-hidden"
              style={{ minHeight: height }}
            />
          ) : null}

          {showTable || plotError ? (
            <div className="max-h-72 overflow-auto rounded-[var(--radius-md)] border border-line-subtle">
              <Table
                aria-label={`${title} data table`}
                className="w-full border-collapse text-left text-[length:var(--text-sm)]"
              >
                <TableHeader className="sticky top-0 bg-surface-sunken text-[length:var(--text-xs)] font-semibold text-fg-muted">
                  <Column isRowHeader className="border-b border-line-subtle px-3 py-2">
                    Date
                  </Column>
                  {series.map((s) => (
                    <Column key={s.id} className="border-b border-line-subtle px-3 py-2">
                      {s.unit ? `${s.label} (${s.unit})` : s.label}
                    </Column>
                  ))}
                </TableHeader>
                <TableBody>
                  {labels.map((label, rowIdx) => (
                    <Row
                      key={`${label}-${rowIdx}`}
                      className="border-b border-line-subtle last:border-b-0 odd:bg-surface-raised even:bg-surface-canvas"
                    >
                      <Cell className="px-3 py-2 font-medium text-fg">{label}</Cell>
                      {series.map((s) => {
                        const raw = s.values[rowIdx] ?? null;
                        const formatted =
                          raw !== null && s.formatValue
                            ? s.formatValue(raw)
                            : defaultFormat(raw, s.unit);
                        return (
                          <Cell key={s.id} className="px-3 py-2 text-fg-muted">
                            {formatted}
                          </Cell>
                        );
                      })}
                    </Row>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}

          <div className="flex items-center justify-end">
            <ToggleButton
              isSelected={showTable || plotError}
              onChange={setShowTable}
              className="text-[length:var(--text-sm)]"
            >
              <TableIcon className="h-4 w-4" aria-hidden="true" />
              <span>{showTable || plotError ? 'Hide data table' : 'Show data table'}</span>
            </ToggleButton>
          </div>
        </>
      )}
    </section>
  );
}
