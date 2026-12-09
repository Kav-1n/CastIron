import {
  Button as AriaButton,
  FieldError,
  Group,
  Input,
  Label,
  NumberField as AriaNumberField,
  Text,
  type NumberFieldProps as AriaNumberFieldProps,
} from 'react-aria-components';
import { AlertCircle, Minus, Plus } from 'lucide-react';

export interface NumberFieldProps extends Omit<AriaNumberFieldProps, 'className' | 'children'> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly unit?: string;
  readonly variant?: 'full' | 'inline';
  /**
   * `compact` keeps the 44 px buttons but narrows the input's minimum width and padding so the field fits a
   * 136 px column (routine editor set rows, Q3-3-1). Opt-in: the default look is unchanged.
   */
  readonly size?: 'default' | 'compact';
  readonly className?: string;
}

/** The group's frame: an inset outline (see the comment on the group). */
const FRAME = {
  normal: '-outline-offset-1 outline-1 outline-line-control hover:outline-line-strong',
  invalid: '-outline-offset-2 outline-2 outline-danger',
  state:
    'data-[disabled]:outline-line-subtle data-[disabled]:bg-surface-sunken data-[focus-visible]:outline-2 ' +
    'data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus',
};

/**
 * Narrow-field layout (LG-1). When the field is narrower than its two 44 px buttons, the group's 2 px of border and the
 * value's minimum width, the value moves onto its own full-width row and the − and + buttons share the row below it,
 * so the value is never drawn over a button or pushed under it. The breakpoints are the widths the side-by-side layout
 * needs: the value's 4rem minimum (3rem when `compact`); with a unit, 5rem for the value and the unit. Wider fields keep
 * the side-by-side layout, so callers that fit look as before. Stacked, the value drops its minimum width (it has the
 * whole row), so a large text size cannot push it past the field's edge. Tailwind needs the literal class names, hence the table.
 *
 * A compact field with a unit (the routine editor's timed-set Duration, "s") stacks below `calc(90px+4rem)`: the
 * value's 3rem plus about 1rem for the unit and its padding (B16-TRAIN, LG-1 review N1).
 *
 * Order when stacked (LG-1 review N2): the DOM, and so the accessibility tree and the VoiceOver swipe order, stays −,
 * value, + while `order-first` draws the value above the two buttons. Kept on purpose. Tab (WCAG 2.4.3) is unaffected:
 * React Aria gives both buttons `tabIndex=-1`, so Tab reaches only the value, and arrow keys step it. The meaning does
 * not depend on the order (WCAG 1.3.2): each button names its field ("Decrease Pairs"). Reordering the DOM to value, −,
 * + would make the much more common side-by-side layout read out of visual order instead.
 */
const STACKED = {
  default: {
    group: '@max-[calc(90px+4rem)]:flex-wrap',
    value:
      '@max-[calc(90px+4rem)]:order-first @max-[calc(90px+4rem)]:basis-full @max-[calc(90px+4rem)]:border-b @max-[calc(90px+4rem)]:border-line-subtle',
    button: '@max-[calc(90px+4rem)]:flex-1',
    increment: '@max-[calc(90px+4rem)]:border-l-0',
    input: '@max-[calc(90px+4rem)]:min-w-0',
  },
  compact: {
    group: '@max-[calc(90px+3rem)]:flex-wrap',
    value:
      '@max-[calc(90px+3rem)]:order-first @max-[calc(90px+3rem)]:basis-full @max-[calc(90px+3rem)]:border-b @max-[calc(90px+3rem)]:border-line-subtle',
    button: '@max-[calc(90px+3rem)]:flex-1',
    increment: '@max-[calc(90px+3rem)]:border-l-0',
    input: '@max-[calc(90px+3rem)]:min-w-0',
  },
  compactUnit: {
    group: '@max-[calc(90px+4rem)]:flex-wrap',
    value:
      '@max-[calc(90px+4rem)]:order-first @max-[calc(90px+4rem)]:basis-full @max-[calc(90px+4rem)]:border-b @max-[calc(90px+4rem)]:border-line-subtle',
    button: '@max-[calc(90px+4rem)]:flex-1',
    increment: '@max-[calc(90px+4rem)]:border-l-0',
    input: '@max-[calc(90px+4rem)]:min-w-0',
  },
  unit: {
    group: '@max-[calc(90px+5rem)]:flex-wrap',
    value:
      '@max-[calc(90px+5rem)]:order-first @max-[calc(90px+5rem)]:basis-full @max-[calc(90px+5rem)]:border-b @max-[calc(90px+5rem)]:border-line-subtle',
    button: '@max-[calc(90px+5rem)]:flex-1',
    increment: '@max-[calc(90px+5rem)]:border-l-0',
    input: '@max-[calc(90px+5rem)]:min-w-0',
  },
} as const;

export function NumberField({
  label,
  description,
  errorMessage,
  unit,
  variant = 'full',
  size = 'default',
  isInvalid,
  className = '',
  ...rest
}: NumberFieldProps) {
  const invalid = isInvalid ?? Boolean(errorMessage);
  const compact = size === 'compact';
  const stacked = STACKED[compact ? (unit ? 'compactUnit' : 'compact') : unit ? 'unit' : 'default'];
  // With a unit, the input gives way and the unit keeps its width, so the unit never runs under the + button in a
  // narrow field (Q3-1-10). Without a unit the input keeps its minimum width, as before.
  const inputSizing = unit
    ? `min-w-0 flex-1 ${compact ? 'px-1' : 'pl-3 pr-1'}`
    : `w-full ${compact ? 'min-w-[3rem] px-1' : 'min-w-[4rem] px-3'}`;
  return (
    <AriaNumberField
      {...rest}
      isInvalid={invalid}
      className={`@container flex flex-col gap-1.5 ${className}`.trim()}
    >
      <Label
        className={
          variant === 'inline' ? 'sr-only' : 'text-[length:var(--text-sm)] font-medium text-fg'
        }
      >
        {label}
      </Label>
      {description && variant === 'full' ? (
        <Text slot="description" className="text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </Text>
      ) : null}
      {/* The frame is an inset outline, not a border, so the group is exactly as tall as its 44 px buttons, like a
          TextField or a Button beside it (B16-TRAIN, LG-1 fix-check N1: a 1 px border made it 46 px and lifted it, and
          its label, 2 px above its neighbours in a bottom-aligned row). An outline paints over the buttons' edges and
          takes no room, so the buttons keep their full 44 px tap targets. The frame utilities would override the
          global `[data-focus-visible]` ring (a base-layer rule), so the group restates that 2 px ring itself. */}
      <Group
        className={`flex items-center overflow-hidden rounded-[8px] bg-surface-raised ${stacked.group} ${invalid ? FRAME.invalid : FRAME.normal} ${FRAME.state}`}
      >
        <AriaButton
          slot="decrement"
          data-ui="control"
          aria-label={`Decrease ${label}`}
          className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center border-r border-line-subtle bg-surface-interactive text-fg motion-safe:transition-colors duration-[var(--duration-instant)] hover:bg-surface-interactive-hover data-[pressed]:bg-surface-interactive-pressed data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed cursor-pointer ${stacked.button}`}
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </AriaButton>
        <div className={`flex min-w-0 flex-1 items-center ${stacked.value}`}>
          <Input
            inputMode="decimal"
            className={`min-h-[44px] ${inputSizing} ${stacked.input} bg-transparent text-center text-[length:var(--text-base)] font-medium tabular-nums text-fg outline-none data-[disabled]:text-fg-disabled`}
          />
          {unit ? (
            <span
              className={`pointer-events-none shrink-0 ${compact ? 'pr-2' : 'pr-3'} text-[length:var(--text-sm)] text-fg-muted`}
              aria-hidden="true"
            >
              {unit}
            </span>
          ) : null}
        </div>
        <AriaButton
          slot="increment"
          data-ui="control"
          aria-label={`Increase ${label}`}
          className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center border-l border-line-subtle bg-surface-interactive text-fg motion-safe:transition-colors duration-[var(--duration-instant)] hover:bg-surface-interactive-hover data-[pressed]:bg-surface-interactive-pressed data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed cursor-pointer ${stacked.button} ${stacked.increment}`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </AriaButton>
      </Group>
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
    </AriaNumberField>
  );
}
