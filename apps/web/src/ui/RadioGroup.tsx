import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  FieldError,
  Label,
  RadioButton,
  RadioField,
  RadioGroup as AriaRadioGroup,
  Text,
  ToggleButton as AriaToggleButton,
  ToggleButtonGroup,
  type Key,
  type RadioFieldProps,
  type RadioGroupProps as AriaRadioGroupProps,
} from 'react-aria-components';
import { AlertCircle } from 'lucide-react';

export interface RadioGroupProps extends Omit<AriaRadioGroupProps, 'className' | 'children'> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export function RadioGroup({
  label,
  description,
  errorMessage,
  isInvalid,
  className = '',
  children,
  ...rest
}: RadioGroupProps) {
  const invalid = isInvalid ?? Boolean(errorMessage);
  return (
    <AriaRadioGroup
      {...rest}
      isInvalid={invalid}
      className={`flex flex-col gap-2 ${className}`.trim()}
    >
      <Label className="text-[length:var(--text-sm)] font-medium text-fg">{label}</Label>
      {description ? (
        <Text slot="description" className="text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </Text>
      ) : null}
      <div className="flex flex-col gap-1.5">{children}</div>
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
    </AriaRadioGroup>
  );
}

export interface RadioProps extends Omit<RadioFieldProps, 'className' | 'children'> {
  readonly children: ReactNode;
  readonly description?: string;
  readonly className?: string;
}

export function Radio({ children, description, className = '', ...rest }: RadioProps) {
  return (
    <RadioField {...rest} className={className}>
      <RadioButton className="group flex min-h-[44px] w-full items-start gap-3 rounded-[8px] border border-line-subtle bg-surface-raised p-3 motion-safe:transition-colors duration-[var(--duration-fast)] cursor-pointer hover:border-line-control hover:bg-surface-interactive-hover data-[selected]:border-accent data-[selected]:bg-surface-selected data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:cursor-not-allowed">
        {({ isSelected }) => (
          <>
            <span
              data-ui="control"
              className={`mt-0.5 inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[var(--radius-full)] border-2 ${isSelected ? 'border-accent' : 'border-line-control'} group-data-[disabled]:border-line-subtle`}
            >
              {isSelected ? (
                <span className="h-[10px] w-[10px] rounded-[var(--radius-full)] bg-accent" />
              ) : null}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-[length:var(--text-base)] font-medium text-fg group-data-[disabled]:text-fg-disabled">
                {children}
              </span>
              {description ? (
                <span className="text-[length:var(--text-sm)] text-fg-muted group-data-[disabled]:text-fg-disabled">
                  {description}
                </span>
              ) : null}
            </span>
          </>
        )}
      </RadioButton>
    </RadioField>
  );
}

export interface SegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

export type SegmentedControlProps<T extends string = string> = {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
} & (
  | { readonly 'aria-label': string; readonly 'aria-labelledby'?: string }
  | { readonly 'aria-label'?: string; readonly 'aria-labelledby': string }
);

export function SegmentedControl<T extends string = string>({
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  options,
  value,
  onChange,
  isDisabled = false,
  className = '',
}: SegmentedControlProps<T>) {
  const groupRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [stacked, setStacked] = useState(false);
  const minRowRef = useRef<{ readonly width: number; readonly fontSize: number } | null>(null);

  const optionsKey = options.map((opt) => `${opt.value}:${opt.label}`).join('|');

  const evaluateLayout = useCallback(() => {
    const group = groupRef.current;
    if (!group || options.length <= 1) return;

    const rawParent = group.parentElement;
    const layoutParent =
      rawParent && getComputedStyle(rawParent).display === 'contents'
        ? rawParent.parentElement
        : rawParent;
    if (!layoutParent) return;

    const parentStyle = getComputedStyle(layoutParent);
    const parentPad =
      (Number.parseFloat(parentStyle.paddingLeft) || 0) +
      (Number.parseFloat(parentStyle.paddingRight) || 0);
    const availableWidth = layoutParent.clientWidth - parentPad;
    if (availableWidth <= 0) return;

    const groupStyle = getComputedStyle(group);
    const currentFontSize = Number.parseFloat(groupStyle.fontSize) || 16;

    if (!stacked) {
      const buttons = buttonRefs.current.slice(0, options.length);
      let maxItemWidth = 44;
      let anyButtonOverflows = false;
      for (const btn of buttons) {
        if (!btn) continue;
        const btnStyle = getComputedStyle(btn);
        const btnPadX =
          (Number.parseFloat(btnStyle.paddingLeft) || 0) +
          (Number.parseFloat(btnStyle.paddingRight) || 0);
        const labelEl = btn.firstElementChild as HTMLElement | null;
        const labelWidth = labelEl
          ? labelEl.getBoundingClientRect().width || labelEl.scrollWidth
          : 0;
        const intrinsicWidth = labelWidth > 0 ? Math.ceil(labelWidth + btnPadX) : btn.scrollWidth;
        maxItemWidth = Math.max(maxItemWidth, intrinsicWidth);
        if (btn.clientWidth > 0 && intrinsicWidth > btn.clientWidth + 1) {
          anyButtonOverflows = true;
        }
      }
      const gap = Number.parseFloat(groupStyle.columnGap) || 4;
      const groupPad =
        (Number.parseFloat(groupStyle.paddingLeft) || 0) +
        (Number.parseFloat(groupStyle.paddingRight) || 0) +
        (Number.parseFloat(groupStyle.borderLeftWidth) || 0) +
        (Number.parseFloat(groupStyle.borderRightWidth) || 0);
      const needed = options.length * maxItemWidth + (options.length - 1) * gap + groupPad;
      if (anyButtonOverflows || needed > availableWidth + 1) {
        minRowRef.current = { width: needed, fontSize: currentFontSize };
        setStacked(true);
      }
    } else {
      const saved = minRowRef.current;
      const slotWidth = group.getBoundingClientRect().width || availableWidth;
      if (
        !saved ||
        Math.abs(saved.fontSize - currentFontSize) > 0.5 ||
        slotWidth >= saved.width + 2
      ) {
        minRowRef.current = null;
        setStacked(false);
      }
    }
  }, [options.length, stacked]);

  useLayoutEffect(() => {
    evaluateLayout();
  }, [evaluateLayout, optionsKey]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const rawParent = group.parentElement;
    const layoutParent =
      rawParent && getComputedStyle(rawParent).display === 'contents'
        ? rawParent.parentElement
        : rawParent;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(evaluateLayout) : null;
    if (layoutParent) resizeObserver?.observe(layoutParent);
    resizeObserver?.observe(group);
    window.addEventListener('resize', evaluateLayout);

    let cancelled = false;
    const fonts = 'fonts' in document ? (document.fonts as FontFaceSet | undefined) : undefined;
    if (fonts) {
      void fonts.ready.then(() => {
        if (!cancelled) evaluateLayout();
      });
    }

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      window.removeEventListener('resize', evaluateLayout);
    };
  }, [evaluateLayout]);

  const handleSelectionChange = (keys: Set<Key>) => {
    const first = keys.values().next().value;
    if (typeof first === 'string') {
      onChange(first as T);
    }
  };

  // APG radio-group pattern: Arrow keys move focus and select immediately (UI-theme review nit N1).
  // Intercepted in the capture phase so React Aria's ToggleButtonGroup toolbar handler does not
  // also shift focus without updating selection.
  const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isDisabled || options.length <= 1) return;
    const target = event.target;
    const index = buttonRefs.current.findIndex((btn) => btn === target);
    if (index === -1) return;
    const isRtl =
      typeof window !== 'undefined' &&
      target instanceof HTMLElement &&
      window.getComputedStyle(target).direction === 'rtl';
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + (isRtl ? -1 : 1) + options.length) % options.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index + (isRtl ? 1 : -1) + options.length) % options.length;
    } else if (event.key === 'ArrowDown') {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }
    if (nextIndex === null) return;
    const nextOption = options[nextIndex];
    if (!nextOption) return;
    event.preventDefault();
    event.stopPropagation();
    buttonRefs.current[nextIndex]?.focus();
    if (nextOption.value !== value) {
      onChange(nextOption.value);
    }
  };

  return (
    <div className="contents" onKeyDownCapture={handleKeyDownCapture}>
      <ToggleButtonGroup
        ref={groupRef}
        {...(ariaLabel !== undefined ? { 'aria-label': ariaLabel } : {})}
        {...(ariaLabelledBy !== undefined ? { 'aria-labelledby': ariaLabelledBy } : {})}
        selectionMode="single"
        disallowEmptySelection
        isDisabled={isDisabled}
        selectedKeys={new Set([value])}
        onSelectionChange={handleSelectionChange}
        data-layout={stacked ? 'stack' : 'row'}
        className={`${stacked ? 'grid w-full grid-cols-1' : 'inline-grid grid-flow-col auto-cols-fr'} max-w-full items-stretch gap-1 rounded-[8px] border border-line-subtle bg-surface-sunken p-1 ${className}`.trim()}
      >
        {options.map((opt, index) => (
          <AriaToggleButton
            key={opt.value}
            id={opt.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            data-ui="segmented-item"
            className={`inline-flex min-h-[44px] min-w-[44px] max-w-full items-center justify-center rounded-[var(--radius-sm)] px-2.5 py-2 text-center text-[length:var(--text-sm)] font-medium leading-snug text-fg-muted motion-safe:transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:bg-surface-interactive-hover hover:text-fg data-[pressed]:bg-surface-interactive-pressed data-[selected]:bg-surface-raised data-[selected]:font-semibold data-[selected]:text-fg data-[selected]:shadow-[var(--shadow-sm)] data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed ${stacked ? 'hyphens-auto break-words' : 'whitespace-nowrap'}`}
          >
            <span>{opt.label}</span>
          </AriaToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
