/**
 * Q3-3-27: the add-exercise sheet.
 *
 * - Search comes first, then the gym filters.
 * - The list has headings that explain its order: "Recent" then "A–Z" with no query, "Best matches" with one.
 * - The equipment pill sits on the meta line under the name and uses the singular label.
 */
import { type ReactNode } from 'react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { put } from '@/db';
import { AddExerciseSheet } from './AddExerciseSheet';
import {
  SAMPLE_CATALOG,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from '../test/fixtures';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';

function renderInRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <>{ui}</> });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/train/workout/x'] }),
  });
  return render(<RouterProvider router={router} />);
}

function renderSheet() {
  return renderInRouter(
    <AddExerciseSheet
      isOpen={true}
      onOpenChange={() => {}}
      mode="add"
      fitsOnly={false}
      onFitsOnlyChange={() => {}}
      onPick={() => {}}
    />,
  );
}

describe('AddExerciseSheet (Q3-3-27)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  it('puts search before the gym filters', async () => {
    renderSheet();
    const search = await screen.findByRole('searchbox', { name: 'Search exercises' });
    const fits = screen.getByRole('button', { name: /^Fits / });
    expect(search.compareDocumentPosition(fits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('heads the list Recent then A–Z, and Best matches while searching', async () => {
    const user = userEvent.setup();
    const slot = makeUuid(5101);
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(5100),
        status: 'completed',
        day: '2026-12-05',
        startedAt: Date.parse('2026-12-05T10:00:00Z'),
        endedAt: Date.parse('2026-12-05T10:40:00Z'),
        exercises: [
          {
            key: slot,
            exerciseId: BENCH,
            supersetGroup: null,
            restSec: 120,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    renderSheet();

    const recentList = await screen.findByRole('list', { name: 'Recent' });
    expect(
      within(recentList).getByRole('button', { name: /Barbell Bench Press/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Recent' })).toBeInTheDocument();
    const azList = screen.getByRole('list', { name: 'A–Z' });
    expect(within(azList).queryByRole('button', { name: /Barbell Bench Press/ })).toBeNull();
    expect(within(azList).getAllByRole('listitem').length).toBeGreaterThan(1);

    await user.type(screen.getByRole('searchbox', { name: 'Search exercises' }), 'bench');
    expect(await screen.findByRole('list', { name: 'Best matches' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recent' })).toBeNull();
  });

  it('shows the singular equipment pill on the meta line under the name', async () => {
    renderSheet();
    const list = await screen.findByRole('list', { name: 'A–Z' });
    const row = within(list).getByRole('button', { name: /^Dumbbell Bench Press/ });
    const pill = within(row).getByText('Dumbbell', { exact: true });
    const name = within(row).getByText('Dumbbell Bench Press', { exact: true });
    // The pill shares a line with the muscles, not with the name.
    expect(pill.parentElement).not.toBe(name.parentElement);
    expect(pill.parentElement).toHaveTextContent(/^Dumbbell\s*Chest/);
    expect(within(row).queryByText('Dumbbells')).toBeNull();
  });
});
