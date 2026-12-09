/**
 * WorkoutNumberPad (B6a deliverable 5 & fix round items 1, 6; `components.md` §2.3).
 *
 * Hand-rolled bottom-docked tray (`role="group" aria-label="Set value keypad"`) so lifters on
 * touch screens adjust weight, reps, or RIR/RPE one-handed with ZERO iOS software keyboard.
 *
 * Pure draft editor: keystrokes and nudges only update `rawText` via `onChangeText` / `onNudge`;
 * persistence happens once on Next, "Done & ✓", or closing the pad.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Calculator, Delete, X } from 'lucide-react';
import type { MassUnit } from '@castiron/core/schema';
import { formatNumber, MINUS_SIGN } from '@/lib/format';
import { Button, IconButton } from '@/ui/Button';
import type { EditableCellField } from './SetRow';

export type DecimalSeparator = '.' | ',';

/** Derives the locale's decimal separator using `Intl.NumberFormat(locale).formatToParts(1.1)`. */
export function getDecimalSeparator(locale?: string): DecimalSeparator {
  try {
    const part = new Intl.NumberFormat(locale)
      .formatToParts(1.1)
      .find((entry) => entry.type === 'decimal');
    return part?.value === ',' ? ',' : '.';
  } catch {
    return '.';
  }
}

export function formatPadNumber(value: number, maxFractionDigits: number, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: maxFractionDigits,
  }).format(Object.is(value, -0) ? 0 : value);
}

export interface WorkoutNumberPadProps {
  readonly isOpen: boolean;
  /** What is being typed into, e.g. "Set 1 · Weight" (Q3-3-2): never truncated. */
  readonly summary: string;
  /** Where it is, e.g. the exercise name: a quieter second line that may truncate. */
  readonly context?: string;
  readonly field: EditableCellField;
  readonly rawText: string;
  readonly unit: MassUnit;
  readonly increment: number;
  readonly allowNegative: boolean;
  readonly showPlateShortcut: boolean;
  readonly effortMode: 'rir' | 'rpe';
  readonly locale?: string;
  readonly decimalSeparator?: DecimalSeparator;
  readonly onChangeText: (next: string) => void;
  readonly onNudge: (delta: number) => void;
  readonly onToggleUnit: (next: MassUnit) => void;
  readonly onOpenPlates: () => void;
  readonly onNextField: () => void;
  readonly onDoneAndComplete: () => void;
  readonly onClose: () => void;
  readonly opener?: HTMLElement | null;
  /**
   * Called with the docked pad's height in CSS px while it is open (and 0 when it closes), so the
   * page can reserve that space and keep the edited row above the pad (Q3-3-2).
   */
  readonly onHeightChange?: (heightPx: number) => void;
}

const RIR_CHIPS = [0, 1, 2, 3, 4] as const;
const RPE_CHIPS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

/** The pad's top bar: one row, or below a 16rem pad (K94) a grid with the label on its own full-width row. */
const TOP_BAR = [
  'flex items-center justify-between gap-2',
  '@max-[16rem]:grid @max-[16rem]:grid-cols-[minmax(0,1fr)_auto] @max-[16rem]:gap-y-1',
].join(' ');

export function WorkoutNumberPad({
  isOpen,
  summary,
  context,
  field,
  rawText,
  unit,
  increment,
  allowNegative,
  showPlateShortcut,
  effortMode,
  locale,
  decimalSeparator,
  onChangeText,
  onNudge,
  onToggleUnit,
  onOpenPlates,
  onNextField,
  onDoneAndComplete,
  onClose,
  opener,
  onHeightChange,
}: WorkoutNumberPadProps) {
  const hideBtnRef = useRef<HTMLDivElement | null>(null);
  const sep: DecimalSeparator = decimalSeparator ?? getDecimalSeparator(locale);

  // Report the pad's height before paint and on every resize (field switch, 200% text, rotation).
  useLayoutEffect(() => {
    const el = hideBtnRef.current;
    if (!isOpen || !el || !onHeightChange) return;
    const report = () => {
      onHeightChange(Math.ceil(el.getBoundingClientRect().height));
    };
    report();
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        onHeightChange(0);
      };
    }
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => {
      observer.disconnect();
      onHeightChange(0);
    };
  }, [isOpen, onHeightChange]);

  useEffect(() => {
    if (!isOpen) return;
    // Focus first logical control on open (`components.md` §2.3).
    const firstBtn = hideBtnRef.current?.querySelector<HTMLElement>('button');
    firstBtn?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        opener?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, opener]);

  if (!isOpen) return null;

  const isWeight = field === 'weight';
  const isEffort = field === 'effort';
  const allowDecimal = isWeight || (isEffort && effortMode === 'rpe');

  const appendChar = (ch: string) => {
    if (ch === sep) {
      if (!allowDecimal || rawText.includes(sep)) return;
      onChangeText(rawText === '' || rawText === '-' ? `${rawText}0${sep}` : `${rawText}${sep}`);
      return;
    }
    if (ch === '±') {
      if (!allowNegative) return;
      if (rawText.startsWith('-')) onChangeText(rawText.slice(1));
      else onChangeText(`-${rawText}`);
      return;
    }
    if (rawText === '0') {
      onChangeText(ch);
      return;
    }
    onChangeText(`${rawText}${ch}`);
  };

  const backspace = () => {
    if (rawText.length === 0) return;
    onChangeText(rawText.slice(0, -1));
  };

  const closeAndReturnFocus = () => {
    onClose();
    opener?.focus();
  };

  const step2 = Number((increment * 2).toPrecision(6));

  return (
    <div
      ref={hideBtnRef}
      role="group"
      aria-label="Set value keypad"
      data-ui="sheet"
      className="@container fixed right-0 bottom-0 left-0 z-[var(--z-sheet)] flex flex-col gap-2.5 border-t border-line-strong bg-surface-overlay px-3 pt-2.5 pb-[max(0.75rem,var(--safe-bottom))] shadow-[var(--shadow-lg)]"
    >
      {/* Top bar. K94: when the pad is narrower than 16rem (large text) the label gets its own full-width row and the
          exercise name shares the next row with the unit toggle, calculator and close buttons, so the label never wraps
          word by word under the toggle and the pad fits a 320x568 screen at 200% text. The label column becomes
          `contents` there so its two lines join the grid; wider pads keep the one-row look. */}
      <div className={TOP_BAR}>
        <div className="min-w-0 flex-1 @max-[16rem]:contents">
          <p
            data-ui="keypad-summary"
            className="m-0 text-[length:var(--text-sm)] font-semibold text-fg @max-[16rem]:col-span-2"
          >
            {summary}: <strong className="tabular-nums">{rawText || '—'}</strong>
            {isWeight ? ` ${unit}` : ''}
          </p>
          {context ? (
            <p className="m-0 truncate text-[length:var(--text-xs)] text-fg-muted">{context}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 @max-[16rem]:col-start-2">
          {isWeight ? (
            <div
              role="group"
              aria-label="Weight unit"
              className="inline-flex rounded-[var(--radius-md)] border border-line-control bg-surface-sunken p-0.5"
            >
              {(['kg', 'lb'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={unit === u}
                  onClick={() => {
                    onToggleUnit(u);
                  }}
                  className={`min-h-[44px] min-w-[44px] rounded-[var(--radius-sm)] px-2 text-[length:var(--text-xs)] font-semibold cursor-pointer ${unit === u ? 'bg-accent text-fg-on-accent' : 'text-fg-muted hover:text-fg'}`}
                >
                  {u}
                </button>
              ))}
            </div>
          ) : null}

          {isWeight && showPlateShortcut ? (
            <IconButton
              variant="secondary"
              aria-label="Open plate calculator"
              onPress={onOpenPlates}
            >
              <Calculator className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          ) : null}

          <IconButton aria-label="Hide keypad" onPress={closeAndReturnFocus}>
            <X className="h-5 w-5" aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      {/* Quick-nudge strip or direct RIR/RPE chips */}
      {isEffort ? (
        <div className="flex flex-wrap gap-1.5">
          {(effortMode === 'rpe' ? RPE_CHIPS : RIR_CHIPS).map((val) => {
            const chipText = formatPadNumber(val, 1, locale);
            return (
              <Button
                key={val}
                variant={rawText === chipText ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => {
                  onChangeText(chipText);
                }}
              >
                {effortMode === 'rir' && val === 4 ? '4+' : chipText}
              </Button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {(isWeight ? [-step2, -increment, increment, step2] : [-2, -1, 1, 2]).map((delta) => {
            const numFmt = formatNumber(Math.abs(delta), {
              maximumFractionDigits: 2,
              ...(locale ? { locale } : {}),
            });
            const label = delta < 0 ? `${MINUS_SIGN}${numFmt}` : `+${numFmt}`;
            const ariaLabel =
              delta < 0
                ? `Subtract ${String(Math.abs(delta))} ${isWeight ? unit : 'reps'}`
                : `Add ${String(delta)} ${isWeight ? unit : 'reps'}`;
            return (
              <Button
                key={delta}
                variant="secondary"
                size="sm"
                aria-label={ariaLabel}
                onPress={() => {
                  onNudge(delta);
                }}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}

      {/* 3×4 Keypad + right-column primary actions. K82: when the pad is narrower than 16rem (large text: 390 px at
          150%, 320 px at 125%) the actions take two of five columns and drop most of their side padding, so "Next" and
          "Done & ✓" keep a visible gap to the key edges at 200% text. 390 and 320 px at 100% keep four columns. */}
      <div className="grid grid-cols-4 gap-1.5 @max-[16rem]:grid-cols-5">
        <div className="col-span-3 grid grid-cols-3 gap-1.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => {
                appendChar(digit);
              }}
              className="flex min-h-[52px] items-center justify-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive text-[length:var(--text-lg)] font-semibold text-fg hover:bg-surface-interactive-hover active:bg-surface-interactive-pressed cursor-pointer"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            disabled={!allowDecimal && !allowNegative}
            aria-label={
              allowNegative && !allowDecimal
                ? 'Toggle sign'
                : sep === ','
                  ? 'Decimal comma'
                  : 'Decimal point'
            }
            onClick={() => {
              appendChar(allowNegative && !allowDecimal ? '±' : sep);
            }}
            className="flex min-h-[52px] items-center justify-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive text-[length:var(--text-lg)] font-semibold text-fg hover:bg-surface-interactive-hover disabled:border-line-subtle disabled:bg-surface-sunken disabled:text-fg-disabled disabled:cursor-not-allowed cursor-pointer"
          >
            {allowNegative && !allowDecimal ? '±' : sep}
          </button>

          <button
            type="button"
            onClick={() => {
              appendChar('0');
            }}
            className="flex min-h-[52px] items-center justify-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive text-[length:var(--text-lg)] font-semibold text-fg hover:bg-surface-interactive-hover active:bg-surface-interactive-pressed cursor-pointer"
          >
            0
          </button>

          <button
            type="button"
            aria-label="Backspace"
            onClick={backspace}
            className="flex min-h-[52px] items-center justify-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive text-fg hover:bg-surface-interactive-hover active:bg-surface-interactive-pressed cursor-pointer"
          >
            <Delete className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="col-span-1 flex flex-col gap-1.5 @max-[16rem]:col-span-2">
          {allowNegative && allowDecimal ? (
            <Button
              variant="secondary"
              size="sm"
              aria-label="Toggle assisted negative weight"
              onPress={() => {
                appendChar('±');
              }}
              className="flex-1 @max-[16rem]:px-1!"
            >
              +/−
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="md"
            onPress={onNextField}
            className="flex-1 @max-[16rem]:px-1!"
          >
            Next
          </Button>
          <Button
            variant="primary"
            size="md"
            onPress={() => {
              onDoneAndComplete();
              opener?.focus();
            }}
            className="flex-1 @max-[16rem]:px-1!"
          >
            Done &amp; ✓
          </Button>
        </div>
      </div>
    </div>
  );
}
