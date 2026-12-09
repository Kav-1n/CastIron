import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MUSCLES, type Muscle } from '@castiron/core/schema';
import { BODY_ART } from './muscle-map/bodyArt';
import { MUSCLE_MAP_SVG_STYLE } from './muscle-map/layout';
import { MUSCLE_MAP_STAGE_MIN_HEIGHT, MuscleMap } from './MuscleMap';

describe('MuscleMap body art and component', () => {
  it('maps every member of MUSCLES to at least one region in BODY_ART and pins the anatomy splits', () => {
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

    // Pin the exact sub-path splits and obliques mapping so regressions (e.g. swapping
    // middle-back and lats paths) fail deterministically.
    const findPart = (view: 'front' | 'back', id: string) =>
      BODY_ART[view].parts.find((p) => p.id === id);

    const abdominals = findPart('front', 'front-abdominals');
    const tibialis = findPart('front', 'front-tibialis');
    const middleBack = findPart('back', 'back-middle-back');
    const lats = findPart('back', 'back-lats');
    const abductors = findPart('back', 'back-abductors');
    const glutes = findPart('back', 'back-glutes');

    expect(abdominals).toMatchObject({ muscle: 'abdominals', slug: 'abs+obliques' });
    expect(abdominals?.paths.length).toBe(24);
    expect(abdominals?.paths.slice(0, 2).map((d) => d.slice(0, 14))).toEqual([
      'M311 532a0.2 0',
      'M321 578c-5-1-',
    ]);
    // Obliques sub-paths start at index 8
    expect(abdominals?.paths.slice(8, 10).map((d) => d.slice(0, 14))).toEqual([
      'M264 436c-5-4-',
      'M287 452c-4 5-',
    ]);

    expect(tibialis).toMatchObject({ muscle: null, slug: 'tibialis' });

    // middle-back = infraspinatus & teres minor only (upper-back left[0], right[0])
    expect(middleBack).toMatchObject({ muscle: 'middle-back', slug: 'upper-back' });
    expect(middleBack?.paths.map((d) => d.slice(0, 14))).toEqual([
      'M987 381c-8-5-',
      'M1141 398a2.2 ',
    ]);

    // lats = latissimus dorsi (left[1], right[2]) + teres major (left[2], right[1])
    expect(lats).toMatchObject({ muscle: 'lats', slug: 'upper-back' });
    expect(lats?.paths.map((d) => d.slice(0, 14))).toEqual([
      'M1017 583q-9-9',
      'M1018 405c-24 ',
      'M1161 420c6 2 ',
      'M1150 405q-2-1',
    ]);

    // abductors = gluteus medius (gluteal left[0], right[0]); glutes = gluteus maximus (left[1], right[1])
    expect(abductors).toMatchObject({ muscle: 'abductors', slug: 'gluteal' });
    expect(abductors?.paths.map((d) => d.slice(0, 14))).toEqual([
      'M1045 626q1 1 ',
      'M1118 631q0 0 ',
    ]);
    expect(glutes).toMatchObject({ muscle: 'glutes', slug: 'gluteal' });
    expect(glutes?.paths.map((d) => d.slice(0, 14))).toEqual(['M1008 763c-17-', 'M1124 777c-9 2']);

    expect(lats?.paths.some((d) => middleBack?.paths.includes(d))).toBe(false);
    expect(abductors?.paths.some((d) => glutes?.paths.includes(d))).toBe(false);

    // Regions with no catalog muscle stay present so the body has no holes.
    const frontSlugs = new Set(BODY_ART.front.parts.map((p) => p.slug));
    const backSlugs = new Set(BODY_ART.back.parts.map((p) => p.slug));
    for (const baseSlug of ['head', 'hands', 'feet', 'knees', 'ankles', 'tibialis']) {
      expect(frontSlugs.has(baseSlug)).toBe(true);
    }
    for (const baseSlug of ['head', 'hands', 'feet', 'ankles']) {
      expect(backSlugs.has(baseSlug)).toBe(true);
    }
    expect(BODY_ART.front.outline.length).toBeGreaterThan(100);
    expect(BODY_ART.back.outline.length).toBeGreaterThan(100);
  });

  it('renders distinct primary, secondary and idle fills with no hatching patterns or dashed strokes', async () => {
    const { container, rerender } = render(
      <MuscleMap mode="roles" primary={['lats']} secondary={['biceps', 'middle-back']} />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg').length).toBe(2);
    });

    expect(container.querySelector('pattern')).toBeNull();
    expect(container.querySelector('defs')).toBeNull();
    expect(container.querySelector('[stroke-dasharray]')).toBeNull();

    const latsGroup = container.querySelector('[data-muscle="lats"]');
    const middleBackGroup = container.querySelector('[data-muscle="middle-back"]');
    const chestGroup = container.querySelector('[data-muscle="chest"]');

    expect(latsGroup?.getAttribute('data-muscle-role')).toBe('primary');
    expect(middleBackGroup?.getAttribute('data-muscle-role')).toBe('secondary');
    expect(chestGroup?.getAttribute('data-muscle-role')).toBe('idle');

    const primaryFill = latsGroup?.querySelector('path')?.getAttribute('fill');
    const secondaryFill = middleBackGroup?.querySelector('path')?.getAttribute('fill');
    const idleFill = chestGroup?.querySelector('path')?.getAttribute('fill');

    expect(primaryFill).toBe('var(--muscle-map-primary)');
    expect(secondaryFill).toBe('var(--muscle-map-secondary)');
    expect(idleFill).toBe('var(--muscle-map-base)');
    expect(primaryFill).not.toBe(secondaryFill);
    expect(secondaryFill).not.toBe(idleFill);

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
    expect(container.querySelector('[data-muscle="chest"] path')?.getAttribute('fill')).toBe(
      'var(--muscle-4)',
    );
    expect(container.querySelector('[data-muscle="lats"]')?.getAttribute('data-muscle-heat')).toBe(
      '3',
    );
    expect(
      container.querySelector('[data-muscle="calves"]')?.getAttribute('data-muscle-heat'),
    ).toBe('1');
  });

  it('supports pointer and keyboard selection with two-tone halo + ring overlay', async () => {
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

    // Selection overlay renders BOTH under-stroke halo and top ring stroke for every path of the selected muscle.
    const halos = container.querySelectorAll('[data-muscle-focus-halo="true"]');
    const rings = container.querySelectorAll('[data-muscle-focus-ring="true"]');
    expect(halos.length).toBe(2);
    expect(rings.length).toBe(2);
    expect(halos[0]?.getAttribute('stroke')).toBe('var(--muscle-map-halo)');
    expect(halos[0]?.getAttribute('stroke-width')).toBe('4.75');
    expect(rings[0]?.getAttribute('stroke')).toBe('var(--muscle-map-ring)');
    expect(rings[0]?.getAttribute('stroke-width')).toBe('2.5');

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

    // Hover and keyboard focus also render the two-tone halo + ring overlay
    fireEvent.focus(tricepsBtn);
    expect(container.querySelectorAll('[data-muscle-focus-halo="true"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-muscle-focus-ring="true"]').length).toBeGreaterThan(0);
    fireEvent.blur(tricepsBtn);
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

  it('renders a 5-step heat colour key by default in heat mode and hides it when showLegend is false', async () => {
    const { container, rerender } = render(
      <MuscleMap mode="heat" heat={{ chest: 0.9, lats: 0.5, calves: 0.2 }} />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg').length).toBe(2);
    });

    const heatLegend = container.querySelector('[data-muscle-legend="heat"]');
    expect(heatLegend).not.toBeNull();
    expect(heatLegend).toHaveAttribute('aria-hidden', 'true');
    expect(heatLegend).toHaveTextContent('No sets');
    expect(heatLegend).toHaveTextContent('More sets');

    const swatches = Array.from(
      heatLegend?.querySelectorAll<HTMLElement>('[data-muscle-heat-swatch]') ?? [],
    );
    expect(swatches).toHaveLength(5);
    expect(swatches.map((el) => el.getAttribute('data-muscle-heat-swatch'))).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(swatches.map((el) => el.style.backgroundColor)).toEqual([
      'var(--muscle-0)',
      'var(--muscle-1)',
      'var(--muscle-2)',
      'var(--muscle-3)',
      'var(--muscle-4)',
    ]);

    rerender(
      <MuscleMap mode="heat" heat={{ chest: 0.9, lats: 0.5, calves: 0.2 }} showLegend={false} />,
    );
    expect(container.querySelector('[data-muscle-legend="heat"]')).toBeNull();

    rerender(
      <MuscleMap mode="roles" primary={['chest']} secondary={['triceps']} showLegend={false} />,
    );
    expect(container.querySelector('[data-muscle-legend]')).toBeNull();
  });

  it('[MM-1N F1] reserves only the figure stage height and keeps the legend outside the swapped stage', async () => {
    expect(MUSCLE_MAP_STAGE_MIN_HEIGHT).toBe(
      `calc(${String(MUSCLE_MAP_SVG_STYLE.height)} + 1.5rem)`,
    );

    const { container } = render(
      <MuscleMap
        mode="roles"
        primary={['hamstrings']}
        secondary={[
          'calves',
          'forearms',
          'glutes',
          'lats',
          'lower-back',
          'middle-back',
          'quadriceps',
          'traps',
        ]}
      />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg').length).toBe(2);
    });

    const stage = container.querySelector('[data-muscle-map-stage="true"]');
    const legend = container.querySelector('[data-muscle-legend="true"]');
    const figureRole = screen.getByRole('img', {
      name: /Primary muscles: Hamstrings.*Secondary muscles:/i,
    });
    expect(stage).not.toBeNull();
    expect(legend).not.toBeNull();
    expect(stage?.contains(figureRole)).toBe(true);
    expect(stage?.contains(legend)).toBe(false);
    expect(figureRole.contains(legend)).toBe(false);
  });
});
