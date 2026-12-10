import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollAnchor, computeAnchoredScrollTop, findScrollContainer } from './ScrollAnchor';

function Harness({ showBanner }: { readonly showBanner: boolean }) {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  return (
    <div>
      <ScrollAnchor anchorRef={anchorRef}>
        {showBanner ? <div data-testid="banner">Loading</div> : null}
      </ScrollAnchor>
      <div ref={anchorRef} data-testid="anchor">
        Search row
      </div>
    </div>
  );
}

function spyBannerRemoval(onRemoved: () => void): () => void {
  const orig = Reflect.get(Node.prototype, 'removeChild') as (this: Node, child: Node) => Node;
  const spy = vi.spyOn(Node.prototype, 'removeChild').mockImplementation(function (
    this: Node,
    child: Node,
  ) {
    if (child instanceof HTMLElement && child.dataset.testid === 'banner') {
      onRemoved();
    }
    return orig.call(this, child);
  });
  return () => {
    spy.mockRestore();
  };
}

function mockRect(top: number, width: number): DOMRect {
  return {
    top,
    bottom: top + 48,
    left: 0,
    right: width,
    width,
    height: 48,
    x: 0,
    y: top,
    toJSON: () => ({}),
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ScrollAnchor helpers', () => {
  it('computes compensated scrollTop only when layout shifted upward without native anchoring', () => {
    // At scroll top: no adjustment.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 0, viewportTop: 734, docTop: 734 },
        { viewportTop: 323, docTop: 323 },
      ),
    ).toBeNull();
    // Native scroll anchoring already kept viewportTop steady (Chromium / non-clamped WebKit): no-op.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 699, viewportTop: 35, docTop: 734 },
        { viewportTop: 35, docTop: 323 },
      ),
    ).toBeNull();
    // No shrink or growth: no adjustment.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 699, viewportTop: 35, docTop: 734 },
        { viewportTop: 35, docTop: 734 },
      ),
    ).toBeNull();
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 699, viewportTop: 35, docTop: 734 },
        { viewportTop: 101, docTop: 800 },
      ),
    ).toBeNull();
    // Collapsed region started below the viewport top (after.docTop >= before.scrollTop): no adjustment.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 100, viewportTop: 144, docTop: 244 },
        { viewportTop: 60, docTop: 160 },
      ),
    ).toBeNull();
    // CI v2 320x568 / 200% WebKit clamp bug: 411 px banner unmounts, scrollY clamped 699 -> 611,
    // viewportTop shifted +35 -> -288 -> target scrollTop 288.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 699, viewportTop: 35, docTop: 734 },
        { viewportTop: -288, docTop: 323 },
      ),
    ).toBe(288);
    // Fractional heights round to the nearest integer pixel (matching Chromium's 288 / 635).
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 699, viewportTop: 35.125, docTop: 734.125 },
        { viewportTop: -288, docTop: 323 },
      ),
    ).toBe(288);
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 719, viewportTop: -475.8125, docTop: 243.1875 },
        { viewportTop: -536, docTop: 159 },
      ),
    ).toBe(635);
    // Older WebKit without overflow-anchor: scrollY stays 320, 84 px banner unmounts -> target 236.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 320, viewportTop: -76, docTop: 244 },
        { viewportTop: -160, docTop: 160 },
      ),
    ).toBe(236);
    // Scrolled into banner top (after.docTop < scrollTop < docDelta): clamps cleanly at 0.
    expect(
      computeAnchoredScrollTop(
        { scrollTop: 350, viewportTop: 384, docTop: 734 },
        { viewportTop: -27, docTop: 323 },
      ),
    ).toBe(0);
  });

  it('finds the nearest vertically scrollable ancestor or null for window scroll', () => {
    const scroller = document.createElement('div');
    scroller.style.overflowY = 'auto';
    Object.defineProperty(scroller, 'scrollHeight', { value: 900, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true });
    const inner = document.createElement('div');
    scroller.appendChild(inner);
    document.body.appendChild(scroller);
    try {
      expect(findScrollContainer(inner)).toBe(scroller);
      expect(findScrollContainer(scroller)).toBeNull();
    } finally {
      scroller.remove();
    }
  });
});

describe('ScrollAnchor component', () => {
  it('compensates window scroll when WebKit clamps scrollY and drops anchoring on banner unmount', () => {
    let fakeScrollY = 699;
    let fakeBannerMounted = true;
    const scrollYDesc = Object.getOwnPropertyDescriptor(window, 'scrollY');
    const scrollXDesc = Object.getOwnPropertyDescriptor(window, 'scrollX');
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => fakeScrollY });
    Object.defineProperty(window, 'scrollX', { configurable: true, get: () => 0 });
    const scrollToSpy = vi
      .spyOn(window, 'scrollTo')
      .mockImplementation((...args: readonly unknown[]) => {
        const first = args[0];
        if (typeof first === 'object' && first !== null && 'top' in first) {
          const top = (first as ScrollToOptions).top;
          if (typeof top === 'number') fakeScrollY = top;
        }
      });

    try {
      const { rerender, queryByTestId } = render(<Harness showBanner />);
      expect(queryByTestId('banner')).toBeInTheDocument();
      const anchor = screen.getByTestId('anchor');
      vi.spyOn(anchor, 'getBoundingClientRect').mockImplementation(() => {
        const docTop = fakeBannerMounted ? 734 : 323;
        return mockRect(docTop - fakeScrollY, 320);
      });

      const restoreRemove = spyBannerRemoval(() => {
        fakeBannerMounted = false;
        // Simulate WebKit clamping scrollY to shorter document's maxScrollY (611) without anchoring.
        fakeScrollY = 611;
      });
      try {
        rerender(<Harness showBanner={false} />);
      } finally {
        restoreRemove();
      }

      expect(queryByTestId('banner')).not.toBeInTheDocument();
      expect(scrollToSpy).toHaveBeenCalledTimes(1);
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 288, left: 0, behavior: 'instant' });
      expect(fakeScrollY).toBe(288);
      expect(anchor.getBoundingClientRect().top).toBe(35);
    } finally {
      if (scrollYDesc) Object.defineProperty(window, 'scrollY', scrollYDesc);
      if (scrollXDesc) Object.defineProperty(window, 'scrollX', scrollXDesc);
    }
  });

  it('never double-scrolls when the browser already anchored scrollY synchronously (Chromium)', () => {
    let fakeScrollY = 699;
    let fakeBannerMounted = true;
    const scrollYDesc = Object.getOwnPropertyDescriptor(window, 'scrollY');
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => fakeScrollY });
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    try {
      const { rerender } = render(<Harness showBanner />);
      const anchor = screen.getByTestId('anchor');
      vi.spyOn(anchor, 'getBoundingClientRect').mockImplementation(() => {
        const docTop = fakeBannerMounted ? 734 : 323;
        return mockRect(docTop - fakeScrollY, 320);
      });

      const restoreRemove = spyBannerRemoval(() => {
        fakeBannerMounted = false;
        // Simulate Chromium native CSS Scroll Anchoring adjusting scrollY 699 -> 288 during layout.
        fakeScrollY = 288;
      });
      try {
        rerender(<Harness showBanner={false} />);
      } finally {
        restoreRemove();
      }

      expect(scrollToSpy).not.toHaveBeenCalled();
    } finally {
      if (scrollYDesc) Object.defineProperty(window, 'scrollY', scrollYDesc);
    }
  });

  it('compensates a scrollable ancestor container when window does not scroll', () => {
    let bannerMounted = true;
    const container = document.createElement('div');
    container.style.overflowY = 'auto';
    Object.defineProperty(container, 'scrollHeight', { value: 1200, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 500, configurable: true });
    container.scrollTop = 260;
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 500,
      left: 0,
      right: 390,
      width: 390,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    document.body.appendChild(container);

    try {
      const { rerender } = render(<Harness showBanner />, { container });
      const anchor = screen.getByTestId('anchor');
      vi.spyOn(anchor, 'getBoundingClientRect').mockImplementation(() => {
        const docTop = bannerMounted ? 244 : 160;
        return mockRect(docTop - container.scrollTop, 390);
      });

      const restoreRemove = spyBannerRemoval(() => {
        bannerMounted = false;
      });
      try {
        rerender(<Harness showBanner={false} />);
      } finally {
        restoreRemove();
      }
      expect(container.scrollTop).toBe(176);
    } finally {
      container.remove();
    }
  });

  it('skips getComputedStyle and getBoundingClientRect unless the banner actually unmounts (M1)', () => {
    const scrollYDesc = Object.getOwnPropertyDescriptor(window, 'scrollY');
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 200 });
    const gcsSpy = vi.spyOn(window, 'getComputedStyle');

    try {
      const { rerender } = render(<Harness showBanner={false} />);
      const anchor = screen.getByTestId('anchor');
      const rectSpy = vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(mockRect(35, 320));

      // Re-rendering while unmounted (e.g. typing in search) must not touch style or layout.
      rerender(<Harness showBanner={false} />);
      // Mounting the banner must not touch style or layout.
      rerender(<Harness showBanner />);
      // Re-rendering while mounted must not touch style or layout.
      rerender(<Harness showBanner />);

      expect(gcsSpy).not.toHaveBeenCalled();
      expect(rectSpy).not.toHaveBeenCalled();

      // On the single unmount render while window.scrollY > 0, window path skips getComputedStyle.
      rerender(<Harness showBanner={false} />);
      expect(gcsSpy).not.toHaveBeenCalled();
      expect(rectSpy).toHaveBeenCalled();
    } finally {
      if (scrollYDesc) Object.defineProperty(window, 'scrollY', scrollYDesc);
    }
  });
});
