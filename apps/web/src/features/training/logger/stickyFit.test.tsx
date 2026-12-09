import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STICKY_MAX_SHARE, stickyFitFor, useStickyFit } from './stickyFit';

describe('stickyFitFor (K81)', () => {
  it('keeps a header of up to a third of the viewport sticky', () => {
    expect(STICKY_MAX_SHARE).toBeCloseTo(1 / 3);
    expect(stickyFitFor(133.5, 844)).toBe('fits');
    expect(stickyFitFor(176.4, 568)).toBe('fits');
    expect(stickyFitFor(189, 568)).toBe('fits');
  });

  it('lets a taller header scroll with the page', () => {
    expect(stickyFitFor(433.7, 568)).toBe('tall');
    expect(stickyFitFor(190, 568)).toBe('tall');
  });

  it('treats an unknown viewport as fitting', () => {
    expect(stickyFitFor(400, 0)).toBe('fits');
  });
});

describe('useStickyFit (K81)', () => {
  let headerHeight = 0;
  let viewportHeight = 0;

  function Probe() {
    const ref = useRef<HTMLDivElement>(null);
    useStickyFit(ref);
    return (
      <header data-testid="header">
        <div ref={ref}>Totals</div>
      </header>
    );
  }

  function mockSizes() {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => headerHeight);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockImplementation(
      () => viewportHeight,
    );
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks the surrounding header and follows viewport resizes', () => {
    headerHeight = 434;
    viewportHeight = 568;
    mockSizes();
    const { getByTestId, unmount } = render(<Probe />);
    const header = getByTestId('header');
    expect(header.dataset.stickyFit).toBe('tall');

    viewportHeight = 1400;
    window.dispatchEvent(new Event('resize'));
    expect(header.dataset.stickyFit).toBe('fits');

    unmount();
    expect(header.dataset.stickyFit).toBeUndefined();
  });

  it('leaves a short header sticky', () => {
    headerHeight = 134;
    viewportHeight = 844;
    mockSizes();
    const { getByTestId } = render(<Probe />);
    expect(getByTestId('header').dataset.stickyFit).toBe('fits');
  });
});
