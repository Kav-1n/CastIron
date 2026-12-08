import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExerciseGlyphBadge, MovementGlyph } from './MovementGlyph';
import { MOVEMENT_GLYPH_IDS, movementGlyphMarkup } from './movementGlyphs';

describe('MovementGlyph', () => {
  it.each(MOVEMENT_GLYPH_IDS)('%s: renders decorative, token-coloured SVG', (id) => {
    const { container } = render(<MovementGlyph glyph={id} />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(svg?.getAttribute('data-glyph')).toBe(id);
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.getAttribute('fill')).toBe('none');
    expect(svg?.getAttribute('stroke')).toBe('currentColor');
    expect(svg?.getAttribute('stroke-width')).toBe('2');
    expect(svg?.querySelector('[fill]')).toBeNull();
    expect(svg?.querySelector('title')).toBeNull();
    expect(svg?.innerHTML).not.toMatch(/#|rgb\(|hsl\(/i);
    expect(svg?.outerHTML).not.toMatch(/\btitle\b/);
  });

  it('draws the same shapes as the serialized markup', () => {
    for (const id of MOVEMENT_GLYPH_IDS) {
      const { container, unmount } = render(<MovementGlyph glyph={id} />);
      const template = document.createElement('div');
      template.innerHTML = movementGlyphMarkup(id);
      const shapes = (root: ParentNode) =>
        Array.from(root.querySelectorAll('path, circle, rect'), (node) =>
          [
            node.tagName.toLowerCase(),
            ...Array.from(node.attributes, (a) => `${a.name}=${a.value}`).sort(),
          ].join(' '),
        );
      expect(shapes(container)).toEqual(shapes(template));
      unmount();
    }
  });

  it('draws rounded-rectangle plates with rx 2', () => {
    const { container } = render(<MovementGlyph glyph="generic" />);
    const rects = Array.from(container.querySelectorAll('rect'));
    expect(rects).toHaveLength(2);
    for (const rect of rects) expect(rect.getAttribute('rx')).toBe('2');
  });

  it('defaults to 24 px, takes a size and a class name', () => {
    const { container, rerender } = render(<MovementGlyph glyph="squat" />);
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('24');
    rerender(<MovementGlyph glyph="squat" size={56} className="text-fg" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('56');
    expect(svg?.getAttribute('height')).toBe('56');
    expect(svg?.getAttribute('class')).toBe('text-fg');
    // The stroke stays 2 px: 2 × 24 / 56 grid units.
    expect(svg?.getAttribute('stroke-width')).toBe('0.857');
  });
});

describe('ExerciseGlyphBadge', () => {
  const bench = {
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    trackingMode: 'weightReps',
  } as const;

  it('draws the exercise glyph in a decorative round disc', () => {
    const { getByTestId } = render(<ExerciseGlyphBadge exercise={bench} />);
    const disc = getByTestId('exercise-glyph-badge');
    expect(disc.getAttribute('aria-hidden')).toBe('true');
    expect(disc.className).toContain('rounded-full');
    const classes = disc.className.split(' ');
    // The sunken fill and the default border set the disc apart from the raised list and the canvas.
    expect(classes).toContain('border-line');
    expect(classes).toContain('bg-surface-sunken');
    expect(classes).not.toContain('bg-surface-raised');
    expect(disc.className).toContain('h-[40px] w-[40px]');
    expect(disc.querySelector('svg')?.getAttribute('data-glyph')).toBe('horizontalPush');
    expect(disc.querySelector('svg')?.getAttribute('width')).toBe('33');
    expect(disc.textContent).toBe('');
  });

  it.each([
    [32, 'h-[32px] w-[32px]', '26', '1.846'],
    [40, 'h-[40px] w-[40px]', '33', '1.455'],
    [56, 'h-[56px] w-[56px]', '47', '1.021'],
  ] as const)(
    'supports the %i px disc with a 2 px stroke',
    (size, discClass, glyphSize, stroke) => {
      const { getByTestId } = render(<ExerciseGlyphBadge exercise={bench} size={size} />);
      const disc = getByTestId('exercise-glyph-badge');
      expect(disc.className).toContain(discClass);
      expect(disc.querySelector('svg')?.getAttribute('width')).toBe(glyphSize);
      expect(disc.querySelector('svg')?.getAttribute('stroke-width')).toBe(stroke);
    },
  );

  it('draws a custom exercise (no pattern) by its first muscle', () => {
    const { getByTestId } = render(
      <ExerciseGlyphBadge
        exercise={{ movementPattern: null, primaryMuscles: ['biceps'], trackingMode: 'weightReps' }}
      />,
    );
    expect(
      getByTestId('exercise-glyph-badge').querySelector('svg')?.getAttribute('data-glyph'),
    ).toBe('curl');
  });
});
