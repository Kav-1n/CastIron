import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type TabListProps as AriaTabListProps,
  type TabPanelProps as AriaTabPanelProps,
  type TabProps as AriaTabProps,
  type TabsProps as AriaTabsProps,
} from 'react-aria-components';

const OVERFLOW_MASK_LEFT =
  '[mask-image:linear-gradient(to_right,transparent_0%,black_2rem,black_100%)]';
const OVERFLOW_MASK_RIGHT =
  '[mask-image:linear-gradient(to_right,black_0%,black_calc(100%-2rem),transparent_100%)]';
const OVERFLOW_MASK_BOTH =
  '[mask-image:linear-gradient(to_right,transparent_0%,black_2rem,black_calc(100%-2rem),transparent_100%)]';

function scrollSelectedTabIntoView(list: HTMLElement): void {
  const maxScroll = Math.max(0, list.scrollWidth - list.clientWidth);
  if (maxScroll <= 1) return;
  const selected = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  if (!selected) return;
  const listRect = list.getBoundingClientRect();
  const tabRect = selected.getBoundingClientRect();
  if (listRect.width <= 0 || tabRect.width <= 0) return;
  // Match the 2rem edge fade mask plus 4px for the 2px focus outline + 2px offset.
  const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const fadePad = Math.ceil(2 * rootFontSize) + 4;
  const pad = Math.min(fadePad, Math.max(0, Math.floor((listRect.width - tabRect.width) / 2)));
  if (tabRect.left < listRect.left + pad) {
    const delta = tabRect.left - listRect.left - pad;
    list.scrollLeft = Math.max(0, Math.floor(list.scrollLeft + delta));
  } else if (tabRect.right > listRect.right - pad) {
    const delta = tabRect.right - listRect.right + pad;
    list.scrollLeft = Math.min(maxScroll, Math.ceil(list.scrollLeft + delta));
  }
}

export interface TabsProps extends Omit<AriaTabsProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function Tabs({ className = '', children, ...rest }: TabsProps) {
  return (
    <AriaTabs {...rest} className={`flex flex-col gap-3 ${className}`.trim()}>
      {children}
    </AriaTabs>
  );
}

export interface TabListProps<T extends object> extends Omit<AriaTabListProps<T>, 'className'> {
  readonly className?: string;
}

export function TabList<T extends object>({ className = '', ...rest }: TabListProps<T>) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [overflow, setOverflow] = useState<{ readonly left: boolean; readonly right: boolean }>({
    left: false,
    right: false,
  });

  const updateOverflow = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const maxScroll = Math.max(0, list.scrollWidth - list.clientWidth);
    const left = maxScroll > 1 && list.scrollLeft > 1;
    const right = maxScroll > 1 && list.scrollLeft < maxScroll - 1;
    setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  const syncSelected = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    scrollSelectedTabIntoView(list);
    updateOverflow();
  }, [updateOverflow]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    let cancelled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let userScrolled = false;
    let settlingSelection = false;
    let lastProgrammaticScroll = list.scrollLeft;
    let lastSelected: Element | null = list.querySelector('[role="tab"][aria-selected="true"]');

    const cancelFrames = () => {
      if (raf1 !== null) cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
      raf1 = null;
      raf2 = null;
    };

    const runSync = () => {
      if (userScrolled) {
        updateOverflow();
        return;
      }
      syncSelected();
      lastProgrammaticScroll = list.scrollLeft;
    };

    // Scroll immediately and again once selection, bold-weight reflow, and panel autofocus settle (R-m4).
    // Adjusting `scrollLeft` directly never scrolls the page vertically and honours reduced motion.
    const scheduleSyncSelected = () => {
      if (userScrolled) {
        updateOverflow();
        return;
      }
      runSync();
      if (typeof requestAnimationFrame !== 'function') {
        settlingSelection = false;
        return;
      }
      cancelFrames();
      raf1 = requestAnimationFrame(() => {
        raf1 = null;
        if (cancelled) return;
        runSync();
        raf2 = requestAnimationFrame(() => {
          raf2 = null;
          if (!cancelled) runSync();
          settlingSelection = false;
        });
      });
    };

    const onScroll = () => {
      updateOverflow();
      if (userScrolled || settlingSelection) return;
      // Ignore a browser scroll clamp when content shrinks (e.g. text-size drop, RR-1).
      const maxScroll = Math.max(0, list.scrollWidth - list.clientWidth);
      if (lastProgrammaticScroll > maxScroll + 1 && list.scrollLeft >= maxScroll - 2) {
        lastProgrammaticScroll = list.scrollLeft;
        return;
      }
      if (Math.abs(list.scrollLeft - lastProgrammaticScroll) > 1) {
        userScrolled = true;
        cancelFrames();
      }
    };

    scheduleSyncSelected();

    list.addEventListener('scroll', onScroll, { passive: true });
    list.addEventListener('focusin', scheduleSyncSelected);
    window.addEventListener('resize', scheduleSyncSelected);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleSyncSelected) : null;
    const observeTabs = () => {
      if (!resizeObserver) return;
      resizeObserver.disconnect();
      resizeObserver.observe(list);
      for (const tab of list.querySelectorAll<HTMLElement>('[role="tab"]')) {
        resizeObserver.observe(tab);
      }
    };
    observeTabs();

    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((records) => {
            if (records.some((r) => r.type === 'childList')) observeTabs();
            const currentSelected = list.querySelector('[role="tab"][aria-selected="true"]');
            if (currentSelected !== lastSelected) {
              lastSelected = currentSelected;
              userScrolled = false;
              settlingSelection = true;
            }
            scheduleSyncSelected();
          })
        : null;
    mutationObserver?.observe(list, {
      attributes: true,
      attributeFilter: ['aria-selected'],
      subtree: true,
      childList: true,
    });

    const fonts = 'fonts' in document ? (document.fonts as FontFaceSet | undefined) : undefined;
    if (fonts) {
      void fonts.ready.then(() => {
        if (!cancelled) scheduleSyncSelected();
      });
    }

    return () => {
      cancelled = true;
      cancelFrames();
      list.removeEventListener('scroll', onScroll);
      list.removeEventListener('focusin', scheduleSyncSelected);
      window.removeEventListener('resize', scheduleSyncSelected);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [syncSelected, updateOverflow]);

  const maskClass =
    overflow.left && overflow.right
      ? OVERFLOW_MASK_BOTH
      : overflow.left
        ? OVERFLOW_MASK_LEFT
        : overflow.right
          ? OVERFLOW_MASK_RIGHT
          : '';

  return (
    <AriaTabList
      {...rest}
      ref={listRef}
      data-overflow-left={overflow.left ? 'true' : undefined}
      data-overflow-right={overflow.right ? 'true' : undefined}
      className={`flex items-center gap-1 overflow-x-auto border-b border-line-subtle ${maskClass} ${className}`.trim()}
    />
  );
}

export interface TabProps extends Omit<AriaTabProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function Tab({ className = '', children, ...rest }: TabProps) {
  return (
    <AriaTab
      {...rest}
      className={`relative inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap px-3 text-[length:var(--text-sm)] font-medium text-fg-muted motion-safe:transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:bg-surface-interactive-hover hover:text-fg data-[pressed]:bg-surface-interactive-pressed data-[selected]:font-bold data-[selected]:text-fg data-[selected]:after:absolute data-[selected]:after:inset-x-2 data-[selected]:after:bottom-0 data-[selected]:after:h-[3px] data-[selected]:after:rounded-full data-[selected]:after:bg-accent data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed ${className}`.trim()}
    >
      {children}
    </AriaTab>
  );
}

export interface TabPanelProps extends Omit<AriaTabPanelProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function TabPanel({ className = '', children, ...rest }: TabPanelProps) {
  return (
    <AriaTabPanel {...rest} className={`outline-none ${className}`.trim()}>
      {children}
    </AriaTabPanel>
  );
}
