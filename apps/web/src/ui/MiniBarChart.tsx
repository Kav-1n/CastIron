/**
 * Small, quiet, accessible bar-chart primitive shared by TR-15 (session comparison),
 * NU-9 (diary 7-day strip), PR-8 (readiness vs volume) and later TD-4 (Today charts).
 *
 * Pure HTML + CSS tokens (no uPlot, no canvas, no `<style>`, no inline style strings — CSP
 * `style-src 'self'`). Always shows a plain-language text `summary` and a `Show data table` /
 * `Hide data table` toggle revealing a native `<table>` with `<caption>`, `<th scope="col">`
 * and `<th scope="row">`.
 *
 * Forced colours: `data-ui="chart-canvas"` (`forced-color-adjust: none`) is scoped strictly to
 * filled bar and rating-dot graphics so all text labels, `"—"` marks, cues, keys and target
 * ticks take OS system colours (`CanvasText`) in every forced-colour scheme.
 */
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Table as TableIcon } from 'lucide-react';
import { ToggleButton } from './ToggleButton';

export type MiniBarTone = 'chart-1' | 'chart-2' | 'chart-3' | 'energy' | 'protein' | 'accent';

const TONE_FILL: Readonly<Record<MiniBarTone, string>> = {
  'chart-1': 'bg-[var(--chart-1)]',
  'chart-2': 'bg-[var(--chart-2)]',
  'chart-3': 'bg-[var(--chart-3)]',
  energy: 'bg-macro-energy',
  protein: 'bg-macro-protein',
  accent: 'bg-accent',
};

const TH_CLS = 'border-b border-line-subtle px-3 py-2 text-fg-muted';
const TD_CLS = 'px-3 py-2 text-fg-muted';

export const MINI_BAR_CHART_COPY = {
  showTable: 'Show data table',
  hideTable: 'Hide data table',
  tableCaption: (title: string): string => `${title} data table`,
  cueAboveTarget: '+ above target',
  cueIncomplete: '* data incomplete',
} as const;

export interface MiniBarDatum {
  readonly id: string;
  readonly shortLabel: string;
  /** Optional 1-letter / narrow label used when columns are tight (e.g. 200% text on 390 px). */
  readonly narrowLabel?: string;
  readonly fullLabel: string;
  readonly value: number | null;
  readonly target?: number | null;
  readonly isCurrent?: boolean;
  readonly isAboveTarget?: boolean;
  readonly isIncomplete?: boolean;
  readonly note?: string;
  readonly emptyLabel?: string;
  readonly href?: string;
  readonly ariaCurrent?: 'date' | 'page' | 'true';
  readonly ariaLabel?: string;
}

export interface MiniBarColumns {
  readonly label: string;
  readonly value: string;
  readonly target?: string;
  readonly note?: string;
}

export interface MiniBarItem {
  readonly id: string;
  readonly shortLabel: string;
  readonly narrowLabel?: string;
  readonly fullLabel: string;
  readonly secondaryLabel?: string;
  readonly isCurrent?: boolean;
  readonly note?: string;
}

export interface MiniBarBand {
  readonly id: string;
  readonly label: string;
  readonly kind?: 'bar' | 'rating';
  readonly maxValue?: number;
  readonly tone?: MiniBarTone;
  readonly plotHeight?: number;
  readonly formatValue: (value: number) => string;
  readonly values: readonly (number | null)[];
  readonly targets?: readonly (number | null | undefined)[];
  readonly aboveTarget?: readonly (boolean | undefined)[];
  readonly incomplete?: readonly (boolean | undefined)[];
  readonly displayValues?: readonly (string | undefined)[];
  readonly emphasizeCurrent?: boolean;
  readonly emptyLabel?: string;
}

export interface MiniBarBandHeadings {
  readonly label: string;
  readonly secondary?: string;
  readonly note?: string;
}

interface MiniBarChartBaseProps {
  readonly title: string;
  readonly headingLevel?: 2 | 3 | 4 | 'none';
  readonly summary: string;
  /** Optional rich summary rendering the same words as `summary` (for example nowrap unit spans). */
  readonly summaryContent?: ReactNode;
  readonly compact?: boolean;
  /** `true` always shows first/last labels; `'auto'` switches based on container width & text size. */
  readonly edgeLabelsOnly?: boolean | 'auto';
  readonly onNavigate?: (href: string) => void;
  readonly testId?: string;
  readonly className?: string;
}

export interface SingleSeriesMiniBarProps extends MiniBarChartBaseProps {
  readonly bars: readonly MiniBarDatum[];
  readonly formatValue: (value: number) => string;
  readonly columns: MiniBarColumns;
  readonly tone?: MiniBarTone;
  readonly plotHeight?: number;
  readonly emphasizeCurrent?: boolean;
  readonly bands?: undefined;
  readonly items?: undefined;
  readonly bandHeadings?: undefined;
}

export interface MultiBandMiniBarProps extends MiniBarChartBaseProps {
  readonly items: readonly MiniBarItem[];
  readonly bands: readonly MiniBarBand[];
  readonly bandHeadings: MiniBarBandHeadings;
  readonly bars?: undefined;
  readonly formatValue?: undefined;
  readonly columns?: undefined;
  readonly tone?: undefined;
  readonly plotHeight?: undefined;
  readonly emphasizeCurrent?: undefined;
}

export type MiniBarChartProps = SingleSeriesMiniBarProps | MultiBandMiniBarProps;

interface TableColumnSpec {
  readonly id: string;
  readonly heading: string;
  readonly numeric?: boolean;
}

interface TableRowSpec {
  readonly id: string;
  readonly rowHeader: string;
  readonly isCurrent: boolean;
  readonly cells: readonly string[];
}

interface ContainerMetrics {
  readonly width: number;
  readonly rootFontPx: number;
}

/**
 * `ref` is the chart's zero-height probe, not the chart itself: the measured width changes the column labels and so the
 * chart's height, and a ResizeObserver watching that height raised "ResizeObserver loop completed with undelivered
 * notifications" on desktop WebKit.
 */
function useContainerMetrics(ref: React.RefObject<HTMLDivElement | null>): ContainerMetrics {
  const [metrics, setMetrics] = useState<ContainerMetrics>({ width: 0, rootFontPx: 16 });

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return undefined;

    const read = () => {
      const rootFontPx =
        Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const width = el.clientWidth;
      setMetrics((prev) =>
        prev.width === width && prev.rootFontPx === rootFontPx ? prev : { width, rootFontPx },
      );
    };
    read();

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(read);
      ro.observe(el);
    }
    let mo: MutationObserver | undefined;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(read);
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style', 'class'],
      });
    }
    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [ref]);

  return metrics;
}

function pct(value: number, max: number, min: number, ceil = 100): string {
  if (max <= 0 || value <= 0) return `${String(min)}%`;
  return `${Math.min(ceil, Math.max(min, (value / max) * 100)).toFixed(2)}%`;
}

function onLinkClick(
  e: MouseEvent<HTMLAnchorElement>,
  href: string,
  onNavigate?: (href: string) => void,
): void {
  if (
    !onNavigate ||
    e.defaultPrevented ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey
  ) {
    return;
  }
  e.preventDefault();
  onNavigate(href);
}

function Heading({
  level,
  id,
  title,
  compact,
}: {
  readonly level: 2 | 3 | 4 | 'none';
  readonly id: string;
  readonly title: string;
  readonly compact: boolean;
}) {
  if (level === 'none') return null;
  const Tag = level === 2 ? 'h2' : level === 4 ? 'h4' : 'h3';
  const cls = compact
    ? 'm-0 text-[length:var(--text-sm)] font-semibold text-fg'
    : 'm-0 text-[length:var(--text-base)] font-semibold text-fg';
  return (
    <Tag id={id} className={cls}>
      {title}
    </Tag>
  );
}

function BarSlot({
  value,
  target,
  scaleMax,
  plotHeight,
  tone,
  isCurrent = false,
  emphasizeCurrent = false,
  isAboveTarget = false,
  isIncomplete = false,
  narrow = false,
  reserveCueSpace = false,
}: {
  readonly value: number | null;
  readonly target?: number | null;
  readonly scaleMax: number;
  readonly plotHeight: number;
  readonly tone: MiniBarTone;
  readonly isCurrent?: boolean;
  readonly emphasizeCurrent?: boolean;
  readonly isAboveTarget?: boolean;
  readonly isIncomplete?: boolean;
  readonly narrow?: boolean;
  readonly reserveCueSpace?: boolean;
}) {
  const fill = isAboveTarget
    ? 'bg-nutrition-over'
    : emphasizeCurrent && !isCurrent
      ? 'bg-[var(--chart-6)]'
      : TONE_FILL[tone];
  const cues = `${isCurrent ? 'outline-2 outline-offset-1 outline-fg forced-colors:outline-[CanvasText]' : ''} ${isIncomplete ? 'border-2 border-dashed border-fg forced-colors:border-[CanvasText]' : ''}`;
  const cueText = `${isAboveTarget ? '+' : ''}${isIncomplete ? '*' : ''}`;

  return (
    <div className="flex w-full flex-col items-center">
      {reserveCueSpace ? (
        <span
          aria-hidden="true"
          className={`min-h-[1em] text-[length:var(--text-xs)] leading-none font-bold select-none ${isAboveTarget ? 'text-nutrition-over-text' : 'text-fg'}`}
        >
          {cueText || '\u00a0'}
        </span>
      ) : null}
      <div
        className="relative isolate flex w-full items-end justify-center border-b border-line-subtle"
        style={{ height: plotHeight }}
      >
        {target != null && Number.isFinite(target) && target > 0 && scaleMax > 0 ? (
          <span
            aria-hidden="true"
            data-target-tick=""
            className="pointer-events-none absolute inset-x-0.5 z-[1] h-0 border-t-2 border-fg forced-colors:border-[CanvasText]"
            style={{ bottom: pct(target, scaleMax, 4, 98) }}
          />
        ) : null}
        {value === null ? (
          <span
            aria-hidden="true"
            data-bar-empty=""
            className="mb-1 text-[length:var(--text-xs)] leading-none text-fg-muted select-none"
          >
            —
          </span>
        ) : (
          <div
            data-ui="chart-canvas"
            data-bar-fill=""
            data-above-target={isAboveTarget ? 'true' : undefined}
            data-incomplete={isIncomplete ? 'true' : undefined}
            data-current={isCurrent ? 'true' : undefined}
            className={`relative w-full rounded-t-[var(--radius-xs)] motion-safe:transition-[height] motion-safe:duration-[var(--duration-fast)] ${narrow ? 'max-w-[16px]' : 'max-w-[28px]'} ${fill} ${cues}`.trim()}
            style={{ height: pct(value, scaleMax, 6) }}
          />
        )}
      </div>
    </div>
  );
}

function RatingSlot({
  value,
  maxValue,
  plotHeight,
  tone,
  isCurrent = false,
}: {
  readonly value: number | null;
  readonly maxValue: number;
  readonly plotHeight: number;
  readonly tone: MiniBarTone;
  readonly isCurrent?: boolean;
}) {
  const safeMax = Math.max(1, maxValue);
  const clamped = value === null ? null : Math.max(1, Math.min(safeMax, value));
  const bottom =
    clamped === null ? 0 : safeMax === 1 ? 50 : 12 + ((clamped - 1) / (safeMax - 1)) * 76;

  return (
    <div
      className="relative flex w-full items-center justify-center border-b border-line-subtle"
      style={{ height: plotHeight }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-line-subtle"
      />
      {clamped === null ? (
        <span
          aria-hidden="true"
          data-bar-empty=""
          className="text-[length:var(--text-xs)] leading-none text-fg-muted select-none"
        >
          —
        </span>
      ) : (
        <span
          aria-hidden="true"
          data-ui="chart-canvas"
          data-rating-dot=""
          data-rating-value={String(clamped)}
          className={`absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-[var(--radius-full)] ${TONE_FILL[tone]} ${isCurrent ? 'outline-2 outline-offset-1 outline-fg forced-colors:outline-[CanvasText]' : ''}`.trim()}
          style={{ bottom: `${bottom.toFixed(2)}%` }}
        />
      )}
    </div>
  );
}

function CueLegend({
  hasAbove,
  hasIncomplete,
}: {
  readonly hasAbove: boolean;
  readonly hasIncomplete: boolean;
}) {
  if (!hasAbove && !hasIncomplete) return null;
  const parts: string[] = [];
  if (hasAbove) parts.push(MINI_BAR_CHART_COPY.cueAboveTarget);
  if (hasIncomplete) parts.push(MINI_BAR_CHART_COPY.cueIncomplete);
  return (
    <p
      aria-hidden="true"
      data-testid="chart-cue-key"
      className="m-0 text-[length:var(--text-xs)] leading-tight text-fg-muted"
    >
      {parts.join(' · ')}
    </p>
  );
}

function ColumnLabels({
  items,
  edgeOnly,
  useNarrow,
  gapClass,
}: {
  readonly items: readonly {
    readonly id: string;
    readonly shortLabel: string;
    readonly narrowLabel?: string;
    readonly isCurrent?: boolean;
  }[];
  readonly edgeOnly: boolean;
  readonly useNarrow: boolean;
  readonly gapClass: string;
}) {
  if (edgeOnly && items.length > 1) {
    return (
      <div
        aria-hidden="true"
        className="flex min-w-0 items-center justify-between gap-2 text-[length:var(--text-xs)] text-fg-muted"
      >
        <span className="min-w-0 break-words">{items[0]?.shortLabel}</span>
        <span className="min-w-0 break-words text-right">
          {items[items.length - 1]?.shortLabel}
        </span>
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`grid min-w-0 ${gapClass}`}
      style={{ gridTemplateColumns: `repeat(${String(items.length)}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <span
          key={item.id}
          className={`min-w-0 break-words text-center text-[length:var(--text-xs)] leading-tight ${item.isCurrent ? 'font-semibold text-fg' : 'text-fg-muted'}`}
        >
          {useNarrow && item.narrowLabel ? item.narrowLabel : item.shortLabel}
        </span>
      ))}
    </div>
  );
}

export function MiniBarChart(props: MiniBarChartProps) {
  const {
    title,
    headingLevel = 3,
    summary,
    summaryContent,
    compact = false,
    edgeLabelsOnly = false,
    onNavigate,
    testId,
    className = '',
  } = props;

  const titleId = useId();
  const tableId = useId();
  const [showTable, setShowTable] = useState(false);
  const [tableOverflows, setTableOverflows] = useState(false);
  const widthProbeRef = useRef<HTMLDivElement | null>(null);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const { width: containerWidth, rootFontPx } = useContainerMetrics(widthProbeRef);

  // Make the table scroll container keyboard-reachable only while it actually overflows (B16 B1, WCAG 2.1.1).
  useEffect(() => {
    if (!showTable) return;
    const el = tableWrapRef.current;
    if (!el) return;
    const measure = () => {
      setTableOverflows(el.scrollWidth > el.clientWidth + 1);
    };
    const frame = window.requestAnimationFrame(measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [showTable, containerWidth, rootFontPx]);
  const tableNeedsFocus = showTable && tableOverflows;

  const count = props.bars !== undefined ? props.bars.length : props.items.length;
  const colWidthEm = count > 0 && containerWidth > 0 ? containerWidth / count / rootFontPx : 4;
  const effectiveEdgeOnly =
    edgeLabelsOnly === true ||
    (edgeLabelsOnly === 'auto' && count > 1 && (containerWidth > 0 ? colWidthEm < 4.5 : count > 5));
  const useNarrowLabels = containerWidth > 0 && colWidthEm < 2.25;

  const toggle = (
    <ToggleButton
      isSelected={showTable}
      onChange={setShowTable}
      {...(showTable ? { 'aria-controls': tableId } : {})}
      className={
        compact ? 'shrink-0 px-2 py-1 text-[length:var(--text-xs)]' : 'text-[length:var(--text-sm)]'
      }
    >
      <TableIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{showTable ? MINI_BAR_CHART_COPY.hideTable : MINI_BAR_CHART_COPY.showTable}</span>
    </ToggleButton>
  );

  // Normalize single-series vs multi-band into shared table + plot structures.
  let rowHeaderHeading: string;
  let tableCols: TableColumnSpec[];
  let tableRows: TableRowSpec[];
  let hasAboveCue: boolean;
  let hasIncompleteCue: boolean;
  let plotNode: React.ReactNode;

  if (props.bars !== undefined) {
    const { bars, formatValue, columns, tone = 'chart-2', emphasizeCurrent = false } = props;
    const isLinkList = bars.some((bar) => bar.href !== undefined);
    const plotHeight = props.plotHeight ?? (compact ? (isLinkList ? 30 : 40) : 64);
    const hasTargets = bars.some((b) => b.target != null && b.target > 0);
    const hasNotes = bars.some((b) => Boolean(b.note));
    hasAboveCue = bars.some((b) => b.isAboveTarget === true);
    hasIncompleteCue = bars.some((b) => b.isIncomplete === true);
    const reserveCueSpace = hasAboveCue || hasIncompleteCue;
    const maxVal = bars.reduce((acc, b) => {
      let next = acc;
      if (b.value !== null && Number.isFinite(b.value) && b.value > next) next = b.value;
      if (b.target != null && Number.isFinite(b.target) && b.target > next) next = b.target;
      return next;
    }, 0);
    const scaleMax = maxVal > 0 ? maxVal : 1;
    const narrow = bars.length > 8;

    rowHeaderHeading = columns.label;
    tableCols = [
      { id: 'value', heading: columns.value, numeric: true },
      ...(hasTargets ? [{ id: 'target', heading: columns.target ?? 'Target', numeric: true }] : []),
      ...(hasNotes ? [{ id: 'note', heading: columns.note ?? 'Notes' }] : []),
    ];
    tableRows = bars.map((b) => ({
      id: b.id,
      rowHeader: b.fullLabel,
      isCurrent: b.isCurrent === true,
      cells: [
        b.value === null ? (b.emptyLabel ?? 'Not logged') : formatValue(b.value),
        ...(hasTargets ? [b.target != null && b.target > 0 ? formatValue(b.target) : '—'] : []),
        ...(hasNotes ? [b.note ?? '—'] : []),
      ],
    }));

    plotNode = isLinkList ? (
      <ul
        aria-label={title}
        className="m-0 grid min-w-0 list-none gap-0.5 p-0"
        style={{ gridTemplateColumns: `repeat(${String(bars.length)}, minmax(0, 1fr))` }}
      >
        {bars.map((b, idx) => {
          const label =
            b.ariaLabel ??
            (b.value === null
              ? `${b.fullLabel}: ${b.emptyLabel ?? 'Not logged'}`
              : `${b.fullLabel}: ${formatValue(b.value)}${b.target != null && b.target > 0 ? ` of ${formatValue(b.target)}` : ''}${b.note ? `, ${b.note}` : ''}`);
          const showLbl = !effectiveEdgeOnly || idx === 0 || idx === bars.length - 1;
          const visibleLabel = useNarrowLabels && b.narrowLabel ? b.narrowLabel : b.shortLabel;
          const inner = (
            <>
              <div aria-hidden="true" className="w-full">
                <BarSlot
                  value={b.value}
                  {...(b.target !== undefined ? { target: b.target } : {})}
                  scaleMax={scaleMax}
                  plotHeight={plotHeight}
                  tone={tone}
                  isCurrent={b.isCurrent === true}
                  emphasizeCurrent={emphasizeCurrent}
                  isAboveTarget={b.isAboveTarget === true}
                  isIncomplete={b.isIncomplete === true}
                  narrow={narrow}
                  reserveCueSpace={reserveCueSpace}
                />
              </div>
              <span
                aria-hidden="true"
                className={`block w-full break-words text-center text-[length:var(--text-xs)] leading-tight ${b.isCurrent ? 'font-semibold text-fg' : 'text-fg-muted'}`}
              >
                {showLbl ? visibleLabel : '\u00a0'}
              </span>
            </>
          );
          return (
            <li key={b.id} className="min-w-0">
              {b.href !== undefined ? (
                <a
                  href={b.href}
                  aria-label={label}
                  aria-current={b.ariaCurrent}
                  onClick={(e) => {
                    onLinkClick(e, b.href as string, onNavigate);
                  }}
                  className={`flex min-h-[44px] w-full min-w-[24px] flex-col items-center justify-end gap-0.5 rounded-[var(--radius-sm)] px-0.5 py-0.5 no-underline outline-none hover:bg-surface-interactive focus-visible:ring-2 focus-visible:ring-focus ${b.isCurrent ? 'bg-surface-sunken ring-1 ring-line-control' : ''}`.trim()}
                >
                  {inner}
                </a>
              ) : (
                <div className="flex min-h-[44px] w-full min-w-[24px] flex-col items-center justify-end gap-0.5 px-0.5 py-0.5">
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    ) : (
      <div role="img" aria-label={summary} className="flex min-w-0 flex-col gap-1">
        <div
          aria-hidden="true"
          className={`grid min-w-0 items-end ${narrow ? 'gap-1' : 'gap-1.5'}`}
          style={{ gridTemplateColumns: `repeat(${String(bars.length)}, minmax(0, 1fr))` }}
        >
          {bars.map((b) => (
            <div key={b.id} className="min-w-0">
              <BarSlot
                value={b.value}
                {...(b.target !== undefined ? { target: b.target } : {})}
                scaleMax={scaleMax}
                plotHeight={plotHeight}
                tone={tone}
                isCurrent={b.isCurrent === true}
                emphasizeCurrent={emphasizeCurrent}
                isAboveTarget={b.isAboveTarget === true}
                isIncomplete={b.isIncomplete === true}
                narrow={narrow}
                reserveCueSpace={reserveCueSpace}
              />
            </div>
          ))}
        </div>
        <ColumnLabels
          items={bars}
          edgeOnly={effectiveEdgeOnly}
          useNarrow={useNarrowLabels}
          gapClass={narrow ? 'gap-1' : 'gap-1.5'}
        />
      </div>
    );
  } else {
    const { items, bands, bandHeadings } = props;
    const secondaryHeading =
      bandHeadings.secondary !== undefined && items.some((item) => Boolean(item.secondaryLabel))
        ? bandHeadings.secondary
        : undefined;
    const noteHeading =
      bandHeadings.note !== undefined && items.some((item) => Boolean(item.note))
        ? bandHeadings.note
        : undefined;

    hasAboveCue = bands.some((b) => b.aboveTarget?.some(Boolean));
    hasIncompleteCue = bands.some((b) => b.incomplete?.some(Boolean));

    rowHeaderHeading = bandHeadings.label;
    tableCols = [
      ...(secondaryHeading !== undefined ? [{ id: 'secondary', heading: secondaryHeading }] : []),
      ...bands.map((band) => ({
        id: band.id,
        heading: band.label,
        numeric: band.kind !== 'rating',
      })),
      ...(noteHeading !== undefined ? [{ id: 'note', heading: noteHeading }] : []),
    ];
    tableRows = items.map((item, idx) => ({
      id: item.id,
      rowHeader: item.fullLabel,
      isCurrent: item.isCurrent === true,
      cells: [
        ...(secondaryHeading !== undefined ? [item.secondaryLabel ?? '—'] : []),
        ...bands.map((band) => {
          const raw = band.values[idx] ?? null;
          return (
            band.displayValues?.[idx] ??
            (raw === null ? (band.emptyLabel ?? '—') : band.formatValue(raw))
          );
        }),
        ...(noteHeading !== undefined ? [item.note ?? '—'] : []),
      ],
    }));

    const dense = items.length > 8;
    const gap = dense ? 'gap-1' : 'gap-1.5';

    plotNode = (
      <div role="img" aria-label={summary} className="flex min-w-0 flex-col gap-3">
        {bands.map((band) => {
          const kind = band.kind ?? 'bar';
          const h = band.plotHeight ?? (kind === 'rating' ? 48 : 64);
          const tone = band.tone ?? 'chart-2';
          const reserveCueSpace =
            band.aboveTarget?.some(Boolean) === true || band.incomplete?.some(Boolean) === true;
          const computedMax = band.values.reduce<number>((acc, v, idx) => {
            let next = acc;
            if (v !== null && Number.isFinite(v) && v > next) next = v;
            const t = band.targets?.[idx];
            if (t != null && Number.isFinite(t) && t > next) next = t;
            return next;
          }, 0);
          const scaleMax = band.maxValue ?? (computedMax > 0 ? computedMax : 1);

          return (
            <div key={band.id} aria-hidden="true" className="flex min-w-0 flex-col gap-1">
              <div className="flex min-w-0 items-baseline justify-between gap-2 text-[length:var(--text-xs)] text-fg-muted">
                <span className="font-medium text-fg">{band.label}</span>
                {kind === 'rating' ? <span>1–{String(scaleMax)}</span> : null}
              </div>
              <div
                className={`grid min-w-0 items-end ${gap}`}
                style={{ gridTemplateColumns: `repeat(${String(items.length)}, minmax(0, 1fr))` }}
              >
                {items.map((item, idx) => {
                  const val = band.values[idx] ?? null;
                  const target = band.targets?.[idx];
                  return (
                    <div key={item.id} className="min-w-0">
                      {kind === 'rating' ? (
                        <RatingSlot
                          value={val}
                          maxValue={scaleMax}
                          plotHeight={h}
                          tone={tone}
                          isCurrent={item.isCurrent === true}
                        />
                      ) : (
                        <BarSlot
                          value={val}
                          {...(target !== undefined ? { target } : {})}
                          scaleMax={scaleMax}
                          plotHeight={h}
                          tone={tone}
                          isCurrent={item.isCurrent === true}
                          emphasizeCurrent={band.emphasizeCurrent === true}
                          isAboveTarget={band.aboveTarget?.[idx] === true}
                          isIncomplete={band.incomplete?.[idx] === true}
                          narrow={dense}
                          reserveCueSpace={reserveCueSpace}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        <ColumnLabels
          items={items}
          edgeOnly={effectiveEdgeOnly}
          useNarrow={useNarrowLabels}
          gapClass={gap}
        />
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className={`relative flex min-w-0 flex-col ${compact ? 'gap-1' : 'gap-2.5'} ${className}`.trim()}
    >
      {/* As wide as the chart and never taller than 0; out of flow, so it takes no gap. */}
      <div
        ref={widthProbeRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-0"
      />
      {compact ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
          <div className="min-w-0 flex-1 basis-[11rem]">
            <Heading level={headingLevel} id={titleId} title={title} compact />
            <p className="m-0 text-[length:var(--text-xs)] leading-tight text-fg-muted">
              {summaryContent ?? summary}
            </p>
          </div>
          {toggle}
        </div>
      ) : (
        <>
          <Heading level={headingLevel} id={titleId} title={title} compact={false} />
          <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            {summaryContent ?? summary}
          </p>
        </>
      )}

      {plotNode}

      <CueLegend hasAbove={hasAboveCue} hasIncomplete={hasIncompleteCue} />

      {!compact ? <div className="flex items-center justify-end">{toggle}</div> : null}

      {showTable ? (
        <div
          id={tableId}
          ref={tableWrapRef}
          {...(tableNeedsFocus
            ? {
                tabIndex: 0,
                role: 'region',
                'aria-label': MINI_BAR_CHART_COPY.tableCaption(title),
              }
            : {})}
          className={[
            'overflow-x-auto rounded-[var(--radius-md)] border border-line-subtle',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          ].join(' ')}
        >
          <table className="w-full border-collapse text-left text-[length:var(--text-sm)]">
            <caption className="sr-only">{MINI_BAR_CHART_COPY.tableCaption(title)}</caption>
            <thead className="bg-surface-sunken text-[length:var(--text-xs)] font-semibold text-fg-muted">
              <tr>
                <th scope="col" className={TH_CLS}>
                  {rowHeaderHeading}
                </th>
                {tableCols.map((col) => (
                  <th
                    key={col.id}
                    scope="col"
                    className={`${TH_CLS} ${col.numeric ? 'text-right' : ''}`.trim()}
                  >
                    {col.heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-line-subtle last:border-b-0 odd:bg-surface-raised even:bg-surface-canvas"
                >
                  <th
                    scope="row"
                    className={`px-3 py-2 text-left text-fg ${row.isCurrent ? 'font-semibold' : 'font-medium'}`}
                  >
                    {row.rowHeader}
                  </th>
                  {row.cells.map((cell, idx) => (
                    <td
                      key={tableCols[idx]?.id ?? String(idx)}
                      className={`${TD_CLS} ${tableCols[idx]?.numeric ? 'text-right tabular-nums' : ''}`.trim()}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
