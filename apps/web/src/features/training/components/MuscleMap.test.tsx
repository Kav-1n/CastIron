import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MUSCLES, type Muscle } from '@castiron/core/schema';
import { BODY_ART } from './muscle-map/bodyArt';
import { MuscleMap } from './MuscleMap';

describe('MuscleMap body art and component', () => {
  it('maps every member of MUSCLES to at least one region in BODY_ART with non-empty SVG paths', () => {
    const allParts = [...BODY_ART.front.parts, ...BODY_ART.back.parts];
    const mappedMuscles = new Set<Muscle>();

    for (const part of allParts) {
      expect(part.paths.length).toBeGreaterThan(0);
      for (const d of part.paths) {
        expect(d.trim().length).toBeGreaterThan(0);
        expect(d.trim()[0]).toMatch(/[Mm]/);
      }
      if (part.muscle !== null) {
        expect(MUSCLES).toContain(part.muscle);
        mappedMuscles.add(part.muscle);
      }
    }

    for (const muscle of MUSCLES) {
      expect(mappedMuscles.has(muscle)).toBe(true);
    }

    // Sub-path splits for muscles without upstream slugs have distinct non-overlapping paths.
    const lats = BODY_ART.back.parts.find((p) => p.muscle === 'lats');
    const middleBack = BODY_ART.back.parts.find((p) => p.muscle === 'middle-back');
    const abductors = BODY_ART.back.parts.find((p) => p.muscle === 'abductors');
    const glutes = BODY_ART.back.parts.find((p) => p.muscle === 'glutes');
    expect(lats?.paths.length).toBe(2);
    expect(middleBack?.paths.length).toBe(4);
    expect(abductors?.paths.length).toBe(2);
    expect(glutes?.paths.length).toBe(2);
    expect(lats?.paths.some((d) => middleBack?.paths.includes(d))).toBe(false);
    expect(abductors?.paths.some((d) => glutes?.paths.includes(d))).toBe(false);

    // Base non-muscle parts stay present so the body has no holes.
    const frontSlugs = new Set(BODY_ART.front.parts.map((p) => p.slug));
    const backSlugs = new Set(BODY_ART.back.parts.map((p) => p.slug));
    for (const baseSlug of ['head', 'hands', 'feet', 'knees', 'ankles', 'obliques', 'tibialis']) {
      expect(frontSlugs.has(baseSlug)).toBe(true);
    }
    for (const baseSlug of ['head', 'hands', 'feet', 'ankles']) {
      expect(backSlugs.has(baseSlug)).toBe(true);
    }
    expect(BODY_ART.front.outline.length).toBeGreaterThan(100);
    expect(BODY_ART.back.outline.length).toBeGreaterThan(100);
  });

  it('renders no hatching patterns or dashed strokes in either roles or heat mode', async () => {
    const { container, rerender } = render(
      <MuscleMap mode="roles" primary={['lats']} secondary={['biceps', 'middle-back']} />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg').length).toBe(2);
    });

    expect(container.querySelector('pattern')).toBeNull();
    expect(container.querySelector('defs')).toBeNull();
    expect(container.querySelector('[stroke-dasharray]')).toBeNull();
    expect(container.querySelector('[data-muscle="lats"]')?.getAttribute('data-muscle-role')).toBe(
      'primary',
    );
    expect(
      container.querySelector('[data-muscle="middle-back"]')?.getAttribute('data-muscle-role'),
    ).toBe('secondary');
    expect(container.querySelector('[data-muscle-legend]')).toHaveTextContent(/Primary:.*Lats/);
    expect(container.querySelector('[data-muscle-legend]')).toHaveTextContent(
      /Secondary:.*Biceps, Middle back/,
    );

    rerender(<MuscleMap mode="heat" heat={{ chest: 0.9, lats: 0.5, calves: 0.2 }} />);
    expect(container.querySelector('pattern')).toBeNull();
    expect(container.querySelector('defs')).toBeNull();
    expect(container.querySelector('[stroke-dasharray]')).toBeNull();
    expect(container.querySelector('[data-muscle="chest"]')?.getAttribute('data-muscle-heat')).toBe(
      '4',
    );
    expect(container.querySelector('[data-muscle="lats"]')?.getAttribute('data-muscle-heat')).toBe(
      '3',
    );
    expect(
      container.querySelector('[data-muscle="calves"]')?.getAttribute('data-muscle-heat'),
    ).toBe('1');
  });

  it('supports pointer and keyboard selection with selectedMuscle focus-ring highlight', async () => {
    const onSelect = vi.fn();
    const { container, rerender } = render(
      <MuscleMap
        mode="roles"
        primary={['chest']}
        secondary={['triceps']}
        selectedMuscle="chest"
        onSelectMuscle={onSelect}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-muscle="chest"]')).not.toBeNull();
    });

    // Interactive map uses role="group" so focusable button children are never nested inside role="img".
    expect(
      screen.getByRole('group', { name: /Primary muscles: Chest.*Secondary muscles: Triceps/i }),
    ).toBeInTheDocument();

    const chestBtn = screen.getByRole('button', { name: 'Chest (front)' });
    expect(chestBtn).toHaveAttribute('aria-pressed', 'true');
    expect(chestBtn.getAttribute('tabindex')).toBe('0');
    expect(chestBtn.querySelector('path')?.getAttribute('stroke')).toBe('var(--focus-ring)');
    expect(container.querySelector('[data-muscle-focus-overlay="true"]')).not.toBeNull();

    // Pointer click selects muscle
    fireEvent.click(chestBtn);
    expect(onSelect).toHaveBeenCalledWith('chest');

    // Keyboard Enter and Space select muscles
    const tricepsBtn = screen.getByRole('button', { name: 'Triceps (back)' });
    fireEvent.keyDown(tricepsBtn, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('triceps');
    fireEvent.keyDown(tricepsBtn, { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(3);

    // Clearing selection removes focus overlay and focus-ring stroke
    rerender(
      <MuscleMap
        mode="roles"
        primary={['chest']}
        secondary={['triceps']}
        selectedMuscle={null}
        onSelectMuscle={onSelect}
      />,
    );
    expect(chestBtn).toHaveAttribute('aria-pressed', 'false');
    expect(chestBtn.querySelector('path')?.getAttribute('stroke')).not.toBe('var(--focus-ring)');
    expect(container.querySelector('[data-muscle-focus-overlay="true"]')).toBeNull();
  });

  it('omits tabIndex when nested inside aria-hidden="true" while keeping pointer selection', async () => {
    const onSelect = vi.fn();
    const { container } = render(
      <div aria-hidden="true">
        <MuscleMap mode="heat" heat={{ chest: 0.8 }} onSelectMuscle={onSelect} showLegend={false} />
      </div>,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-muscle="chest"]')).not.toBeNull();
    });

    const chestGroup = container.querySelector('[data-muscle="chest"]');
    expect(chestGroup).not.toBeNull();
    expect(chestGroup?.getAttribute('tabindex')).toBeNull();
    expect(chestGroup?.getAttribute('role')).toBeNull();
    if (chestGroup) fireEvent.click(chestGroup);
    expect(onSelect).toHaveBeenCalledWith('chest');
  });
});
