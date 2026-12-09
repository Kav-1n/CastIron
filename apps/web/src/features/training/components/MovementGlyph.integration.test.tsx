/**
 * UI-glyphs integration: the exercise library list shows one glyph badge per visible row, and the exercise
 * detail header shows one for a catalog exercise and for a custom one.
 */
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { put } from '@/db';
import { ToastRegion } from '@/ui/Toast';
import { ExerciseDetailView } from '../exercises/ExerciseDetailView';
import type { ExerciseRecord } from '../data';
import { createTrainingRoutes } from '../routes';
import {
  SAMPLE_CATALOG,
  makeUuid,
  resetTrainingTestDb,
  seedCatalogExercises,
} from '../test/fixtures';

function renderTrainingRoutes(initialPath: string) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastRegion />
      </>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren(createTrainingRoutes(rootRoute)),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  return render(<RouterProvider router={router} />);
}

const catalogExercise: ExerciseRecord = {
  id: 'fx:Barbell_Bench_Press_-_Medium_Grip',
  name: 'Barbell Bench Press',
  aliases: [],
  equipment: 'barbell',
  loadType: 'barbell',
  trackingMode: 'weightReps',
  movementPattern: 'horizontalPush',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['triceps'],
  unilateral: false,
  anchor: 'bench',
  kx: 1,
  restClass: 'heavyCompound',
  defaultIncrement: { kg: 2.5, lb: 5 },
  bodyweightFraction: 0,
  instructions: [],
  level: null,
  mechanic: null,
  force: null,
  needs: [],
  isCustom: false,
  archived: false,
  customRecordId: null,
  readOnly: false,
};

describe('Movement glyph badges (UI-glyphs)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  it('[TR-1] the library list shows one decorative badge per visible row, drawn for its pattern', async () => {
    const customId = makeUuid(7001);
    await put('customExercises', {
      id: customId,
      name: 'Neck Harness Curl',
      aliases: [],
      equipment: 'other',
      loadType: 'none',
      trackingMode: 'weightReps',
      muscles: { primary: ['biceps'], secondary: [] },
      unilateral: false,
      increment: null,
      bodyweightFraction: 0,
      restClass: 'isolation',
      archived: false,
    });
    renderTrainingRoutes('/train/exercises');

    const list = await screen.findByRole('list', { name: 'Exercise results' });
    await within(list).findByText('Barbell Bench Press');
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBeGreaterThanOrEqual(SAMPLE_CATALOG.length + 1);
    for (const row of rows) {
      const badges = within(row).getAllByTestId('exercise-glyph-badge');
      expect(badges).toHaveLength(1);
      expect(badges[0]?.getAttribute('aria-hidden')).toBe('true');
      expect(badges[0]?.className).toContain('h-[40px] w-[40px]');
    }

    const bench = within(list).getByText('Barbell Bench Press').closest('li');
    expect(bench?.querySelector('svg')?.getAttribute('data-glyph')).toBe('horizontalPush');
    const squat = within(list).getByText('Barbell Back Squat').closest('li');
    expect(squat?.querySelector('svg')?.getAttribute('data-glyph')).toBe('squat');
    const custom = within(list).getByText('Neck Harness Curl').closest('li');
    expect(custom?.querySelector('svg')?.getAttribute('data-glyph')).toBe('curl');

    // The badge adds no text, so the row still reads as the exercise name.
    expect(bench?.querySelector('[data-testid="exercise-glyph-badge"]')?.textContent).toBe('');
    expect(within(list).getAllByRole('link').length).toBe(rows.length);
  });

  it('[TR-1] the detail header shows a 56 px badge for a catalog exercise', async () => {
    renderTrainingRoutes('/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Barbell Bench Press' });
    expect(heading).toBeInTheDocument();
    const badge = await screen.findByTestId('exercise-glyph-badge');
    expect(badge.className).toContain('h-[56px] w-[56px]');
    expect(badge.querySelector('svg')?.getAttribute('data-glyph')).toBe('horizontalPush');
  });

  it('[TR-2] the detail header shows a badge for a custom exercise, drawn from its first muscle', async () => {
    render(
      <RouterHost>
        <ExerciseDetailView
          exercise={{
            ...catalogExercise,
            id: `custom:${makeUuid(7002)}`,
            name: 'Cable Pushdown Variant',
            movementPattern: null,
            primaryMuscles: ['triceps'],
            secondaryMuscles: [],
            anchor: null,
            kx: null,
            isCustom: true,
            customRecordId: makeUuid(7002),
          }}
        />
      </RouterHost>,
    );
    await screen.findByText('Custom');
    // Q3-3-18: the page header carries the name, so the hero no longer repeats it as a heading.
    expect(screen.queryByRole('heading', { name: 'Cable Pushdown Variant' })).toBeNull();
    const badge = await screen.findByTestId('exercise-glyph-badge');
    expect(badge.className).toContain('h-[56px] w-[56px]');
    expect(badge.querySelector('svg')?.getAttribute('data-glyph')).toBe('extension');
    expect(screen.getAllByTestId('exercise-glyph-badge')).toHaveLength(1);
  });

  it('[TR-1][K85] the split-pane detail hero renders the exercise name as an h2 when showTitle is set', async () => {
    render(
      <RouterHost>
        <ExerciseDetailView exercise={catalogExercise} showTitle />
      </RouterHost>,
    );
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Barbell Bench Press',
    });
    expect(heading).toBeInTheDocument();
    const badge = await screen.findByTestId('exercise-glyph-badge');
    expect(badge.className).toContain('h-[56px] w-[56px]');
  });
});

function RouterHost({ children }: { readonly children: React.ReactNode }) {
  const rootRoute = createRootRoute({ component: () => <>{children}</> });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return <RouterProvider router={router} />;
}
