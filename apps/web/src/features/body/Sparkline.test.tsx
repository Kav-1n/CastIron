import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Sparkline } from './Sparkline';

describe('Sparkline', () => {
  it('returns nothing for fewer than two points instead of drawing a flat line', () => {
    const empty = render(<Sparkline values={[]} label="Empty" />);
    expect(empty.container.firstChild).toBeNull();
    empty.unmount();

    const single = render(<Sparkline values={[81.4]} label="Single point" />);
    expect(single.container.firstChild).toBeNull();
  });

  it('renders a fixed-size SVG with role=img and the provided accessible summary', () => {
    render(
      <Sparkline
        values={[82.0, 81.8, 81.4]}
        label="Trend 81.4 kg, down 0.6 kg in 30 days"
        width={224}
        height={44}
        showEndDot
      />,
    );
    const img = screen.getByRole('img', { name: 'Trend 81.4 kg, down 0.6 kg in 30 days' });
    expect(img.tagName.toLowerCase()).toBe('svg');
    expect(img).toHaveAttribute('width', '224');
    expect(img).toHaveAttribute('height', '44');
    expect(img.querySelector('polyline')).not.toBeNull();
    expect(img.querySelector('circle')).not.toBeNull();
  });

  it('caps plotted points to maxPoints (default 12 for measurement rows)', () => {
    const values = Array.from({ length: 20 }, (_, i) => 80 + i * 0.1);
    render(<Sparkline values={values} label="Waist over 20 entries" />);
    const img = screen.getByRole('img', { name: 'Waist over 20 entries' });
    const pointsAttr = img.querySelector('polyline')?.getAttribute('points') ?? '';
    expect(pointsAttr.trim().split(/\s+/)).toHaveLength(12);
    expect(img.querySelector('circle')).toBeNull();
  });

  it('spaces points proportionally by xValues when provided so gaps show, and evenly when omitted', () => {
    const dated = render(
      <Sparkline
        values={[82.0, 81.8, 81.4]}
        xValues={[0, 1, 10]}
        label="Dated trend"
        width={104}
        height={24}
      />,
    );
    const datedPts = (dated.container.querySelector('polyline')?.getAttribute('points') ?? '')
      .trim()
      .split(/\s+/)
      .map((pair) => Number(pair.split(',')[0]));
    // padX = 2, innerW = 100 -> x = 2, 12, 102 (middle point at 10%, not 50%)
    expect(datedPts).toEqual([2, 12, 102]);
    dated.unmount();

    const even = render(
      <Sparkline values={[82.0, 81.8, 81.4]} label="Even trend" width={104} height={24} />,
    );
    const evenPts = (even.container.querySelector('polyline')?.getAttribute('points') ?? '')
      .trim()
      .split(/\s+/)
      .map((pair) => Number(pair.split(',')[0]));
    expect(evenPts).toEqual([2, 52, 102]);
  });
});
