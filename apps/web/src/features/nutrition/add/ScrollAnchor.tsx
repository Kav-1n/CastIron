/**
 * Preserves scroll position when a status banner above `anchorRef` unmounts while scrolled below
 * it, whenever the browser's own layout pass did not already anchor the viewport.
 *
 * Chromium (and modern WebKit when `scrollY <= newMaxScrollY`) applies CSS Scroll Anchoring
 * synchronously during layout, so `anchor.getBoundingClientRect().top` is already unchanged in
 * `componentDidUpdate` (`viewportShift <= 0.5`) and this component is a strict no-op (never
 * double-scrolls). When native anchoring does not run—both in WebKit's clamp bug when
 * `oldScrollY > newMaxScrollY` and in older WebKit/Safari without `overflow-anchor`—this
 * synchronously restores `scrollTop` before paint.
 */
import { Component, type ReactNode, type RefObject } from 'react';

export interface ScrollAnchorProps {
  /** First element directly below the collapsible status region. */
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly children: ReactNode;
}

export interface AnchorSnapshot {
  readonly container: HTMLElement | null;
  readonly scrollTop: number;
  readonly viewportTop: number;
  readonly docTop: number;
}

function hasContent(node: ReactNode): boolean {
  return node !== null && node !== undefined && node !== false;
}

/** Nearest scrollable ancestor of `element`, or `null` when the document window scrolls. */
export function findScrollContainer(element: HTMLElement): HTMLElement | null {
  let node = element.parentElement;
  while (node && node !== document.documentElement && node !== document.body) {
    const { overflowY } = window.getComputedStyle(node);
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      node.scrollHeight > node.clientHeight
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function measureAnchor(anchor: HTMLElement, container: HTMLElement | null): AnchorSnapshot {
  if (container !== null) {
    const scrollTop = container.scrollTop;
    const viewportTop = anchor.getBoundingClientRect().top - container.getBoundingClientRect().top;
    return { container, scrollTop, viewportTop, docTop: viewportTop + scrollTop };
  }
  const scrollTop = window.scrollY;
  const viewportTop = anchor.getBoundingClientRect().top;
  return { container: null, scrollTop, viewportTop, docTop: viewportTop + scrollTop };
}

/**
 * Computes the compensated `scrollTop` after a banner above `anchor` unmounts.
 *
 * Returns `null` when:
 * - already at the top (`before.scrollTop <= 0`),
 * - the browser already anchored the element synchronously (`before.viewportTop - after.viewportTop <= 0.5`),
 * - content above the anchor did not collapse (`before.docTop - after.docTop <= 0.5`), or
 * - the unmounted banner started below the viewport top (`after.docTop >= before.scrollTop`).
 */
export function computeAnchoredScrollTop(
  before: Pick<AnchorSnapshot, 'scrollTop' | 'viewportTop' | 'docTop'>,
  after: Pick<AnchorSnapshot, 'viewportTop' | 'docTop'>,
): number | null {
  if (before.scrollTop <= 0) return null;
  const viewportShift = before.viewportTop - after.viewportTop;
  if (viewportShift <= 0.5) return null;
  const docDelta = before.docTop - after.docTop;
  if (docDelta <= 0.5 || after.docTop >= before.scrollTop) return null;
  return Math.max(0, Math.round(before.scrollTop - docDelta));
}

export class ScrollAnchor extends Component<ScrollAnchorProps> {
  override getSnapshotBeforeUpdate(prevProps: ScrollAnchorProps): AnchorSnapshot | null {
    if (!hasContent(prevProps.children) || hasContent(this.props.children)) return null;
    const anchor = this.props.anchorRef.current;
    if (!anchor?.isConnected) return null;
    if (window.scrollY > 0) return measureAnchor(anchor, null);
    const container = findScrollContainer(anchor);
    if (container === null || container.scrollTop <= 0) return null;
    return measureAnchor(anchor, container);
  }

  override componentDidUpdate(
    _prevProps: ScrollAnchorProps,
    _prevState: Readonly<Record<string, never>>,
    snapshot: AnchorSnapshot | null,
  ): void {
    if (snapshot === null) return;
    const anchor = this.props.anchorRef.current;
    if (!anchor?.isConnected) return;
    if (snapshot.container !== null && !snapshot.container.isConnected) return;
    const after = measureAnchor(anchor, snapshot.container);
    const nextScrollTop = computeAnchoredScrollTop(snapshot, after);
    if (nextScrollTop === null) return;
    if (snapshot.container !== null) {
      snapshot.container.scrollTop = nextScrollTop;
    } else if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: nextScrollTop, left: window.scrollX, behavior: 'instant' });
    }
  }

  override render(): ReactNode {
    return this.props.children;
  }
}
