import { useLayoutEffect, type RefObject } from 'react';

/**
 * K81 (B16-TRAIN): the logger header, with the KPI strip inside it, sticks to the top of the page only while it takes
 * at most a third of the viewport. With large text on a short screen (320x568 at 200% it is about 434 px of 568) a
 * sticky header would leave the sets about 134 px and sit over the rows the user taps, which fails WCAG 1.4.10 and
 * 1.4.4. Too tall, it scrolls away with the page like any other content, so the sets get the screen back; the totals
 * stay one scroll up. At 390x844 with 100% text the header is far under a third and keeps sticking as before.
 *
 * The header is measured, not guessed from a media query: on iOS the root font follows Dynamic Type
 * (`-apple-system-body`), which media queries do not see, and the header's height depends on how its rows wrap. The
 * header opts in with `data-[sticky-fit=tall]:static` and this hook writes `data-sticky-fit` on it.
 */

/** Largest share of the viewport height a sticky header may cover. */
export const STICKY_MAX_SHARE = 1 / 3;

/** `data-sticky-fit` values: `fits` keeps the header sticky, `tall` lets it scroll with the page. */
export type StickyFit = 'fits' | 'tall';

export function stickyFitFor(headerHeight: number, viewportHeight: number): StickyFit {
  return viewportHeight > 0 && headerHeight > viewportHeight * STICKY_MAX_SHARE ? 'tall' : 'fits';
}

/**
 * Keeps `data-sticky-fit` on the nearest `<header>` around `inner` up to date while the header or the viewport changes
 * size. The attribute is written on the element directly (no React state), so a size change re-renders nothing.
 */
export function useStickyFit(inner: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const header = inner.current?.closest('header');
    if (!header) return undefined;
    const update = () => {
      // The layout viewport (the initial containing block): on iOS it does not change as the toolbars collapse.
      const next = stickyFitFor(header.offsetHeight, document.documentElement.clientHeight);
      if (header.dataset.stickyFit !== next) header.dataset.stickyFit = next;
    };
    update();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(header);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      delete header.dataset.stickyFit;
    };
  }, [inner]);
}
