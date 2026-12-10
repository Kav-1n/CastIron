import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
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

const RADIO_BUTTON_CLASS = [
  'group flex min-h-[44px] w-full items-start gap-[12px] rounded-[8px] border',
  'border-line-subtle bg-surface-raised p-[12px] motion-safe:transition-colors',
  'duration-[var(--duration-fast)] cursor-pointer hover:border-line-control',
  'hover:bg-surface-interactive-hover data-[selected]:border-accent',
  'data-[selected]:bg-surface-selected data-[disabled]:border-line-subtle',
  'data-[disabled]:bg-surface-sunken data-[disabled]:cursor-not-allowed',
].join(' ');

function getStickyTopBottom(labelRect: DOMRect): number {
  let topLimit = 0;
  for (const el of document.querySelectorAll<HTMLElement>('.sticky')) {
    if (getComputedStyle(el).position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    const coversX = r.left < labelRect.right && r.right > labelRect.left;
    if (
      coversX &&
      r.height > 0 &&
      r.height < window.innerHeight * 0.4 &&
      r.top <= 4 &&
      r.bottom > topLimit
    ) {
      topLimit = Math.ceil(r.bottom);
    }
  }
  return topLimit;
}

function revealRadioCard(label: HTMLLabelElement): void {
  if (typeof label.scrollIntoView !== 'function') return;
  const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
  const barRect = tabBar ? tabBar.getBoundingClientRect() : null;
  const hasTabBar = Boolean(barRect && barRect.height > 0 && barRect.top < window.innerHeight);
  const bottomLimit = hasTabBar && barRect ? Math.max(0, barRect.top) : window.innerHeight;
  const tabBarInset = hasTabBar ? Math.ceil(window.innerHeight - bottomLimit) : 0;
  // Focus ring extends 4 px past the border box (2 px outline + 2 px offset).
  const ringPx = 4;
  const rect = label.getBoundingClientRect();
  const topLimit = getStickyTopBottom(rect);
  const availableHeight = bottomLimit - topLimit;

  // Tall card (RR-1): taller than the free band between top obstacle and tab bar.
  // Align its top + focus ring just below topLimit so the radio control and name stay clear.
  if (rect.height + ringPx * 2 > availableHeight) {
    const ctrl = label.querySelector<HTMLElement>('[data-ui="control"]');
    const ctrlBottom = ctrl ? ctrl.getBoundingClientRect().bottom : rect.top + 48;
    const needsReveal = rect.top - ringPx < topLimit || ctrlBottom > bottomLimit;
    if (!needsReveal) return;
    const prevScrollMarginTop = label.style.scrollMarginTop;
    label.style.scrollMarginTop = `${String(topLimit + ringPx + 4)}px`;
    label.scrollIntoView({ block: 'start', inline: 'nearest' });
    label.style.scrollMarginTop = prevScrollMarginTop;
    return;
  }

  const clipped = rect.bottom + ringPx > bottomLimit || rect.top - ringPx < topLimit;
  if (!clipped) return;

  const prevScrollMarginTop = label.style.scrollMarginTop;
  const prevScrollMarginBottom = label.style.scrollMarginBottom;
  if (topLimit > 0) {
    label.style.scrollMarginTop = `${String(topLimit + ringPx + 4)}px`;
  }
  label.style.scrollMarginBottom = `${String(tabBarInset + ringPx + 4)}px`;
  label.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  label.style.scrollMarginTop = prevScrollMarginTop;
  label.style.scrollMarginBottom = prevScrollMarginBottom;
}

function RadioFocusReveal({
  labelRef,
  isFocusVisible,
}: {
  readonly labelRef: RefObject<HTMLLabelElement | null>;
  readonly isFocusVisible: boolean;
}) {
  useLayoutEffect(() => {
    if (!isFocusVisible || !labelRef.current) return undefined;
    const label = labelRef.current;
    revealRadioCard(label);
    if (typeof requestAnimationFrame !== 'function') return undefined;
    // WebKit can run a deferred focus scroll on the next frame; re-check once after it settles.
    const rafId = requestAnimationFrame(() => {
      revealRadioCard(label);
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isFocusVisible, labelRef]);
  return null;
}

export function Radio({ children, description, className = '', ...rest }: RadioProps) {
  const labelRef = useRef<HTMLLabelElement | null>(null);
  return (
    <RadioField {...rest} className={className}>
      <RadioButton ref={labelRef} className={RADIO_BUTTON_CLASS}>
        {({ isSelected, isFocusVisible }) => (
          <>
            <RadioFocusReveal labelRef={labelRef} isFocusVisible={isFocusVisible} />
            <span
              data-ui="control"
              className={[
                'mt-0.5 inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center',
                'rounded-[var(--radius-full)] border-2 group-data-[disabled]:border-line-subtle',
                isSelected ? 'border-accent' : 'border-line-control',
              ].join(' ')}
            >
              {isSelected ? (
                <span className="h-[10px] w-[10px] rounded-[var(--radius-full)] bg-accent" />
              ) : null}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={
                  'text-[length:var(--text-base)] font-medium text-fg break-words ' +
                  'group-data-[disabled]:text-fg-disabled'
                }
              >
                {children}
              </span>
              {description ? (
                <span
                  className={
                    'text-[length:var(--text-sm)] text-fg-muted break-words ' +
                    'group-data-[disabled]:text-fg-disabled'
                  }
                >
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

type SegmentedLayout = 'row' | 'two-col' | 'stack';

const LAYOUT_CLASSES: Readonly<Record<SegmentedLayout, string>> = {
  row: 'inline-grid grid-flow-col auto-cols-fr',
  'two-col': 'grid w-full grid-cols-2',
  stack: 'grid w-full grid-cols-1',
};

const SEGMENT_BASE_CLASS = [
  'inline-flex min-h-[44px] min-w-[44px] max-w-full items-center justify-center',
  'rounded-[var(--radius-sm)] px-2.5 py-2 text-center text-[length:var(--text-sm)]',
  'font-medium leading-snug text-fg-muted motion-safe:transition-colors',
  'duration-[var(--duration-fast)] cursor-pointer select-none',
  'hover:bg-surface-interactive-hover hover:text-fg',
  'data-[pressed]:bg-surface-interactive-pressed',
  'data-[selected]:bg-surface-raised data-[selected]:font-semibold',
  'data-[selected]:text-fg data-[selected]:shadow-[var(--shadow-sm)]',
  'data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed',
].join(' ');

function resolveLayoutParent(group: HTMLElement): HTMLElement | null {
  const rawParent = group.parentElement;
  if (!rawParent) return null;
  const isContents =
    rawParent.classList.contains('contents') || getComputedStyle(rawParent).display === 'contents';
  return isContents ? rawParent.parentElement : rawParent;
}

function measureUnwrappedLabelWidth(btn: HTMLButtonElement): number {
  const btnStyle = getComputedStyle(btn);
  const btnPadX =
    (Number.parseFloat(btnStyle.paddingLeft) || 0) +
    (Number.parseFloat(btnStyle.paddingRight) || 0);
  const labelEl = btn.firstElementChild as HTMLElement | null;
  if (labelEl) {
    // Measuring via Range works regardless of whether the button is currently row, 2-col, or stack.
    if (typeof document.createRange === 'function' && labelEl.firstChild) {
      const range = document.createRange();
      if (typeof range.getClientRects === 'function') {
        range.selectNodeContents(labelEl);
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
        if (rects.length === 1 && rects[0]) {
          return Math.ceil(rects[0].width + btnPadX);
        }
        if (rects.length > 1) {
          let sum = 0;
          for (const r of rects) sum += r.width;
          // Each soft wrap collapses an inter-word space (~0.3em); add it back so row-fit
          // measurement does not underestimate wrapped labels by a few px (R2-n1).
          const fontPx = Number.parseFloat(btnStyle.fontSize) || 14;
          const collapsedSpaces = (rects.length - 1) * Math.ceil(fontPx * 0.3);
          return Math.ceil(sum + collapsedSpaces + btnPadX);
        }
      }
    }
    const rectW = labelEl.getBoundingClientRect().width || labelEl.scrollWidth;
    if (rectW > 0) return Math.ceil(rectW + btnPadX);
  }
  return btn.scrollWidth;
}

/**
 * Segmented single-select control with automatic row -> two-col -> stack layout.
 *
 * Its ResizeObserver watches the resolved layout parent (skipping the internal `display: contents`
 * wrapper) to measure available width. That parent must not be a tall column that grows as the page
 * loads or WebKit can throw `ResizeObserver loop completed with undelivered notifications.`
 * (FIX-RO-LOOP, SEGCTRL-RO). When placing this control directly inside a vertical page, section, or
 * card column, wrap it in {@link SegmentedControlRow}. The wrapper stays at column call sites rather
 * than inside `SegmentedControl` so `flex-wrap` toolbars still give the control its full row width.
 */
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
  const [layout, setLayout] = useState<SegmentedLayout>('row');
  const layoutRef = useRef<SegmentedLayout>('row');
  const lastFontSizeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const optionsKey = options.map((opt) => `${opt.value}:${opt.label}`).join('|');

  // Single layout-phase observer registration (R-M1): never torn down on layout switches,
  // and reacts to both container resizes and runtime root font-size mutations on WebKit.
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group || options.length <= 1) return undefined;

    const scheduleRecheck = () => {
      if (typeof requestAnimationFrame !== 'function') return;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        evaluateLayout();
      });
    };

    function evaluateLayout(): void {
      const el = groupRef.current;
      if (!el || options.length <= 1) return;

      const layoutParent = resolveLayoutParent(el);
      if (!layoutParent) return;

      const parentStyle = getComputedStyle(layoutParent);
      const parentPad =
        (Number.parseFloat(parentStyle.paddingLeft) || 0) +
        (Number.parseFloat(parentStyle.paddingRight) || 0);
      const availableWidth = layoutParent.clientWidth - parentPad;
      if (availableWidth <= 0) return;

      const groupStyle = getComputedStyle(el);
      const currentFontSize = Number.parseFloat(groupStyle.fontSize) || 14;
      const fontChanged =
        lastFontSizeRef.current === null ||
        Math.abs(lastFontSizeRef.current - currentFontSize) > 0.5;
      lastFontSizeRef.current = currentFontSize;

      const buttons = buttonRefs.current.slice(0, options.length);
      let maxItemWidth = 44;
      for (const btn of buttons) {
        if (!btn) continue;
        maxItemWidth = Math.max(maxItemWidth, measureUnwrappedLabelWidth(btn));
      }

      const gap = Number.parseFloat(groupStyle.columnGap) || 4;
      const groupPad =
        (Number.parseFloat(groupStyle.paddingLeft) || 0) +
        (Number.parseFloat(groupStyle.paddingRight) || 0) +
        (Number.parseFloat(groupStyle.borderLeftWidth) || 0) +
        (Number.parseFloat(groupStyle.borderRightWidth) || 0);

      const rowNeeded = options.length * maxItemWidth + (options.length - 1) * gap + groupPad;
      const canTwoCol = options.length >= 4 && options.length % 2 === 0;
      const twoColNeeded = 2 * maxItemWidth + gap + groupPad;

      const prev = layoutRef.current;
      const hysteresis = fontChanged ? 0 : 2;
      const rowLimit = prev === 'row' ? availableWidth + 1 : availableWidth - hysteresis;
      const twoColLimit = prev === 'stack' ? availableWidth - hysteresis : availableWidth + 1;

      let next: SegmentedLayout;
      if (rowNeeded <= rowLimit) {
        next = 'row';
      } else if (canTwoCol && twoColNeeded <= twoColLimit) {
        next = 'two-col';
      } else {
        next = 'stack';
      }

      if (next !== prev) {
        layoutRef.current = next;
        setLayout(next);
        scheduleRecheck();
      }
    }

    evaluateLayout();

    const layoutParent = resolveLayoutParent(group);
    const onMutation = () => {
      evaluateLayout();
      scheduleRecheck();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(evaluateLayout) : null;
    if (layoutParent) resizeObserver?.observe(layoutParent);
    resizeObserver?.observe(group);

    const mutationObserver =
      typeof MutationObserver !== 'undefined' ? new MutationObserver(onMutation) : null;
    mutationObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });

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
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', evaluateLayout);
    };
  }, [options.length, optionsKey]);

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
        data-layout={layout}
        className={[
          LAYOUT_CLASSES[layout],
          'max-w-full items-stretch gap-1 rounded-[8px] border',
          'border-line-subtle bg-surface-sunken p-1',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {options.map((opt, index) => (
          <AriaToggleButton
            key={opt.value}
            id={opt.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            data-ui="segmented-item"
            className={`${SEGMENT_BASE_CLASS} ${layout === 'stack' ? 'hyphens-auto break-words' : 'whitespace-nowrap'}`}
          >
            <span>{opt.label}</span>
          </AriaToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}

export interface SegmentedControlRowProps {
  readonly children: ReactNode;
}

/**
 * One-row layout wrapper for a {@link SegmentedControl} placed inside a vertical column.
 *
 * `SegmentedControl`'s ResizeObserver watches its layout parent. When that parent is a page,
 * section, or card column that grows while ResizeObserver callbacks run, WebKit throws
 * `ResizeObserver loop completed with undelivered notifications.` (FIX-RO-LOOP, SEGCTRL-RO).
 * This `flex flex-col` wrapper keeps the observed parent one row tall while preserving the
 * control's flex-item width and alignment.
 */
export function SegmentedControlRow({ children }: SegmentedControlRowProps) {
  return <div className="flex flex-col">{children}</div>;
}
