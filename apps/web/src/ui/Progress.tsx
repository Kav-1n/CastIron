import { Meter, ProgressBar as AriaProgressBar } from 'react-aria-components';
import type { ReactNode } from 'react';

export type MacroTone = 'energy' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'water' | 'accent';

const FILL_CLASSES: Readonly<Record<MacroTone, string>> = {
  energy: 'bg-macro-energy',
  protein: 'bg-macro-protein',
  carbs: 'bg-macro-carbs',
  fat: 'bg-macro-fat',
  fiber: 'bg-macro-fiber',
  water: 'bg-macro-water',
  accent: 'bg-accent',
};

const LABEL_CLASSES: Readonly<Record<MacroTone, string>> = {
  energy: 'text-macro-energy-text',
  protein: 'text-macro-protein-text',
  carbs: 'text-macro-carbs-text',
  fat: 'text-macro-fat-text',
  fiber: 'text-macro-fiber-text',
  water: 'text-macro-water-text',
  accent: 'text-accent-text',
};

// Kept in this module: a file of its own became one more chunk for Today to load.
export interface ReservedTextProps {
  /** Other texts the content can take. */
  readonly reserve: readonly string[];
  /** Which edge of the box the content sits on; the spare room is on the other one. */
  readonly align?: 'start' | 'end';
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * Text in a box as large as the largest of its content and the `reserve` texts, at every width and text size, so a
 * change from one of them to another moves nothing around it. All lie in one grid cell. The reserved
 * ones are generated content, so they are not text in the page for a screen reader, a search or a test.
 */
export function ReservedText({
  reserve,
  align = 'end',
  className = '',
  children,
}: ReservedTextProps) {
  return (
    <span className={`grid ${align === 'end' ? 'items-end' : 'items-start'} ${className}`.trim()}>
      {reserve.map((text) => (
        <span
          key={text}
          aria-hidden="true"
          data-reserve={text}
          className="invisible col-start-1 row-start-1 before:content-[attr(data-reserve)]"
        />
      ))}
      <span className="col-start-1 row-start-1">{children}</span>
    </span>
  );
}

export interface MeterBarProps {
  readonly label: string;
  readonly value: number;
  readonly maxValue: number;
  readonly valueText: string;
  readonly subtext?: string;
  /**
   * Other texts the value can take, the longest one included. The value's box is then as large as the largest of them
   * at every width and text size, so a value that changes while the page is open never changes the meter's height.
   */
  readonly reserveValueTexts?: readonly string[];
  readonly tone?: MacroTone;
  readonly className?: string;
}

/**
 * Accessible nutrition/macro progress meter (D1 `components.md` §4.3):
 * Clamps `aria-valuenow` to `maxValue`, switches bar fill to calm neutral `--nutrition-over`
 * when `value > maxValue` (PRD WB-1), and always renders an explicit text label.
 */
export function MeterBar({
  label,
  value,
  maxValue,
  valueText,
  subtext,
  reserveValueTexts,
  tone = 'accent',
  className = '',
}: MeterBarProps) {
  const safeMax = Math.max(maxValue, 1);
  const clamped = Math.max(0, Math.min(value, safeMax));
  const isOver = value > maxValue && maxValue > 0;
  const pct = Math.min(100, Math.max(0, (clamped / safeMax) * 100));
  const shown = (
    <>
      {valueText}
      {subtext ? <span className="ml-1.5 text-fg-muted">{subtext}</span> : null}
    </>
  );

  return (
    <Meter
      aria-label={label}
      value={clamped}
      minValue={0}
      maxValue={safeMax}
      valueLabel={valueText}
      className={`flex flex-col gap-1 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-[length:var(--text-sm)]">
        <span
          className={`font-semibold ${isOver ? 'text-nutrition-over-text' : LABEL_CLASSES[tone]}`}
        >
          {label}
        </span>
        {reserveValueTexts === undefined ? (
          <span className="text-fg">{shown}</span>
        ) : (
          <ReservedText
            reserve={reserveValueTexts}
            className="text-fg tabular-nums sm:justify-items-end sm:text-right"
          >
            {shown}
          </ReservedText>
        )}
      </div>
      <div
        data-ui="progress-track"
        className="h-[7px] w-full overflow-hidden rounded-[var(--radius-full)] bg-surface-sunken"
      >
        <div
          data-ui="progress-fill"
          className={`h-full rounded-[var(--radius-full)] motion-safe:transition-[width] duration-[var(--duration-normal)] ${isOver ? 'bg-nutrition-over' : FILL_CLASSES[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </Meter>
  );
}

export interface ProgressBarProps {
  readonly label: string;
  readonly value?: number;
  readonly maxValue?: number;
  readonly isIndeterminate?: boolean;
  readonly valueLabel?: string;
  readonly className?: string;
}

export function ProgressBar({
  label,
  value = 0,
  maxValue = 100,
  isIndeterminate = false,
  valueLabel,
  className = '',
}: ProgressBarProps) {
  const safeMax = Math.max(maxValue, 1);
  const clamped = Math.max(0, Math.min(value, safeMax));
  return (
    <AriaProgressBar
      aria-label={label}
      {...(!isIndeterminate ? { value: clamped } : {})}
      minValue={0}
      maxValue={safeMax}
      isIndeterminate={isIndeterminate}
      {...(valueLabel !== undefined ? { valueLabel } : {})}
      className={`flex flex-col gap-1.5 ${className}`.trim()}
    >
      {({ percentage }) => (
        <>
          <div className="flex items-baseline justify-between gap-2 text-[length:var(--text-sm)]">
            <span className="font-medium text-fg">{label}</span>
            {valueLabel ? <span className="text-fg-muted">{valueLabel}</span> : null}
          </div>
          <div
            data-ui="progress-track"
            className="h-[7px] w-full overflow-hidden rounded-[var(--radius-full)] bg-surface-sunken"
          >
            <div
              data-ui="progress-fill"
              className={`h-full rounded-[var(--radius-full)] bg-accent motion-safe:transition-[width] duration-[var(--duration-normal)] ${isIndeterminate ? 'w-1/2 motion-safe:animate-pulse' : ''}`}
              style={isIndeterminate ? undefined : { width: `${percentage ?? 0}%` }}
            />
          </div>
        </>
      )}
    </AriaProgressBar>
  );
}

export interface EnergyRingProps {
  readonly consumed: number;
  readonly target: number;
  readonly centerValue: string;
  readonly centerLabel: string;
  readonly ariaLabel: string;
  readonly size?: number;
  readonly className?: string;
}

/**
 * Hand-rolled SVG progress ring (D1 `components.md` §4.3).
 * Uses neutral `--nutrition-over` slate when consumed > target (never red).
 */
export function EnergyRing({
  consumed,
  target,
  centerValue,
  centerLabel,
  ariaLabel,
  size = 88,
  className = '',
}: EnergyRingProps) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const safeTarget = Math.max(target, 1);
  const ratio = Math.max(0, Math.min(1, consumed / safeTarget));
  const isOver = consumed > target && target > 0;
  const dashArray = `${(ratio * circumference).toFixed(2)} ${circumference.toFixed(2)}`;

  const sizeRem = `${String(size / 16)}rem`;
  const valueTextClass =
    centerValue.length >= 8
      ? 'text-[length:var(--text-xs)]'
      : centerValue.length >= 6
        ? 'text-[length:var(--text-sm)]'
        : 'text-[length:var(--text-lg)]';
  const labelTextClass =
    centerLabel.length >= 10 || centerValue.length >= 6
      ? 'text-[length:var(--text-2xs)]'
      : 'text-[length:var(--text-xs)]';
  // B16 m2: split long Consumed labels ("/ 2,200 kcal") onto two lines so both ends clear the inner arc.
  const splitIdx = centerLabel.length >= 11 ? centerLabel.lastIndexOf(' ') : -1;
  const labelLines =
    splitIdx > 0
      ? ([centerLabel.slice(0, splitIdx), centerLabel.slice(splitIdx + 1)] as const)
      : null;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      data-ui="energy-ring"
      className={`relative inline-flex aspect-square max-w-full shrink-0 items-center justify-center ${className}`.trim()}
      style={{ width: sizeRem, height: sizeRem }}
    >
      <svg viewBox="0 0 92 92" className="h-full w-full" aria-hidden="true">
        <circle
          cx="46"
          cy="46"
          r={radius}
          fill="none"
          strokeWidth="8"
          className="ring-track stroke-[var(--surface-sunken)]"
        />
        <circle
          cx="46"
          cy="46"
          r={radius}
          fill="none"
          strokeWidth="8"
          strokeDasharray={dashArray}
          strokeLinecap="round"
          transform="rotate(-90 46 46)"
          className={`ring-fill motion-safe:transition-[stroke-dasharray] duration-[var(--duration-normal)] ${isOver ? 'stroke-[var(--nutrition-over)]' : 'stroke-[var(--macro-energy)]'}`}
        />
      </svg>
      <div
        className={[
          'pointer-events-none absolute inset-0 flex flex-col',
          'items-center justify-center px-[16%] text-center',
        ].join(' ')}
      >
        <span
          data-ring-value=""
          className={[
            'max-w-full whitespace-nowrap font-bold tabular-nums text-fg',
            labelLines ? 'leading-none' : 'leading-tight',
            valueTextClass,
          ].join(' ')}
        >
          {centerValue}
        </span>
        <span
          data-ring-label=""
          className={
            labelLines
              ? 'max-w-full text-[length:var(--text-2xs)] leading-none text-fg-muted'
              : `max-w-full whitespace-nowrap leading-tight text-fg-muted ${labelTextClass}`
          }
        >
          {labelLines ? (
            <>
              {labelLines[0]} <br />
              {labelLines[1]}
            </>
          ) : (
            centerLabel
          )}
        </span>
      </div>
    </div>
  );
}
