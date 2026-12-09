/**
 * Q3F-3d: History and the Train hub's Recent rows (Q3-3-14), the hub's single way back into a workout (Q3-3-6), and
 * the program not-found heading.
 *
 * - A row reads `45 min · 2 sets · 950 kg · 1 PR`, with the PR count in the success colour.
 * - History filters by program and by month (URL params), counts the matches and clears them.
 * - The hub card leads with Resume workout when a workout is active (Q3F-3d fix round, m-3).
 * - History keeps a live match count, puts focus on the search after Clear filters, labels a month or program from
 *   the URL that the lists don't offer, and recomputes the PR counts after a delete and its Undo (m-2, m-4).
 * - An unknown program id keeps the page's h1.
 */
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { put } from '@/db';
import { ToastRegion } from '@/ui/Toast';
import { ActiveWorkoutSlot } from './components/ActiveWorkoutSlot';
import { createTrainingRoutes } from './routes';
import {
  SAMPLE_CATALOG,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from './test/fixtures';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const PROGRAM_ID = makeUuid(4100);
const W_DEC = makeUuid(4101);
const W_NOV = makeUuid(4102);
const SLOT_DEC = makeUuid(4103);
const SLOT_NOV = makeUuid(4104);

function renderTraining(initialPath: string) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ActiveWorkoutSlot />
        <ToastRegion />
      </>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren(createTrainingRoutes(rootRoute)),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  return { router, ...render(<RouterProvider router={router} />) };
}

function benchSlot(key: string) {
  return {
    key,
    exerciseId: BENCH,
    supersetGroup: null,
    restSec: 120,
    notes: '',
    target: { sets: [], suggestion: null },
  };
}

/** Upper A (December, in a program, beats November's bench) and Leg Day (November, no program). */
async function seedHistory(): Promise<void> {
  await put('programs', {
    id: PROGRAM_ID,
    name: 'Upper/Lower',
    templateId: null,
    routineIds: [],
    schedule: { type: 'rotation' },
    startDay: '2026-11-01',
    deloadEveryWeeks: null,
    active: true,
    endedDay: null,
    schemeState: {},
  });
  await put(
    'workouts',
    makeWorkoutInput({
      id: W_NOV,
      name: 'Leg Day',
      day: '2026-11-28',
      status: 'completed',
      startedAt: Date.parse('2026-11-28T10:00:00Z'),
      endedAt: Date.parse('2026-11-28T11:00:00Z'),
      exercises: [benchSlot(SLOT_NOV)],
    }),
  );
  await put(
    'sets',
    makeSetInput(W_NOV, SLOT_NOV, BENCH, {
      id: makeUuid(4105),
      weight: { value: 80, unit: 'kg' },
      reps: 5,
      completedAt: Date.parse('2026-11-28T10:15:00Z'),
    }),
  );
  await put(
    'workouts',
    makeWorkoutInput({
      id: W_DEC,
      name: 'Upper A',
      day: '2026-12-05',
      status: 'completed',
      programId: PROGRAM_ID,
      programDayIndex: 0,
      startedAt: Date.parse('2026-12-05T10:00:00Z'),
      endedAt: Date.parse('2026-12-05T10:45:00Z'),
      exercises: [benchSlot(SLOT_DEC)],
    }),
  );
  await put(
    'sets',
    makeSetInput(W_DEC, SLOT_DEC, BENCH, {
      id: makeUuid(4106),
      weight: { value: 100, unit: 'kg' },
      reps: 5,
      completedAt: Date.parse('2026-12-05T10:10:00Z'),
    }),
  );
  await put(
    'sets',
    makeSetInput(W_DEC, SLOT_DEC, BENCH, {
      id: makeUuid(4107),
      order: 2000,
      weight: { value: 90, unit: 'kg' },
      reps: 5,
      completedAt: Date.parse('2026-12-05T10:20:00Z'),
    }),
  );
}

function rowFor(name: string): HTMLElement {
  const link = screen
    .getAllByRole('link')
    .find((el) => within(el).queryByText(name, { exact: true }) !== null);
  if (!link) throw new Error(`No row link for ${name}`);
  return link;
}

/** The names of the History rows, in order (the preview pane repeats the selected name, so text alone is ambiguous). */
function rowNames(): string[] {
  return screen
    .queryAllByTestId('workout-row-stats')
    .map((stats) => stats.closest('a')?.querySelector('span')?.textContent ?? '');
}

describe('Q3F-3d: History and hub rows, filters, single Resume, program not-found', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  it('[Q3-3-14] History rows show sets, volume and a success-coloured PR count', async () => {
    renderTraining('/train/history');
    await seedHistory();

    await waitFor(
      () => {
        expect(within(rowFor('Upper A')).getByTestId('workout-row-stats')).toHaveTextContent(
          /^45 min · 2 sets · 950 kg · 1 PR$/,
        );
      },
      { timeout: 10_000 },
    );
    const pr = within(rowFor('Upper A')).getByText('1 PR');
    expect(pr).toHaveClass('text-success-text');
    expect(pr).toHaveClass('font-semibold');
    // November's first-ever bench is a PR too; its single 80 kg × 5 set is 400 kg.
    expect(within(rowFor('Leg Day')).getByTestId('workout-row-stats')).toHaveTextContent(
      /1 set · 400 kg · 1 PR$/,
    );
  });

  it('[Q3-3-14] History filters by program and month through the URL, counts matches and clears', async () => {
    const user = userEvent.setup();
    await seedHistory();
    const { router } = renderTraining('/train/history');

    await waitFor(
      () => {
        expect(rowNames()).toEqual(['Upper A', 'Leg Day']);
      },
      { timeout: 10_000 },
    );

    // Program filter: the program, then "No program" for the rest.
    await user.click(screen.getByRole('button', { name: /Program/ }));
    await user.click(await screen.findByRole('option', { name: 'Upper/Lower' }));
    await waitFor(() => {
      expect(rowNames()).toEqual(['Upper A']);
    });
    expect(router.state.location.search).toMatchObject({ program: PROGRAM_ID });
    expect(screen.getByText('1 workout', { selector: '[aria-hidden="true"]' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(rowNames()).toEqual(['Upper A', 'Leg Day']);
    });
    expect(router.state.location.search).not.toHaveProperty('program');

    // Month filter.
    await user.click(screen.getByRole('button', { name: /Month/ }));
    await user.click(await screen.findByRole('option', { name: /November 2026/ }));
    await waitFor(() => {
      expect(rowNames()).toEqual(['Leg Day']);
    });
    expect(router.state.location.search).toMatchObject({ month: '2026-11' });

    // A shared link restores both filters; nothing matches the program in November.
    await router.navigate({
      to: '/train/history',
      search: { program: PROGRAM_ID, month: '2026-11' },
    });
    expect(await screen.findByText('No matching workouts')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(rowNames()).toEqual(['Upper A', 'Leg Day']);
    });
  }, 20_000);

  it('[Q3-3-14] the hub Recent rows show the same stats with the PR', async () => {
    await seedHistory();
    renderTraining('/train');

    const recent = await screen.findByRole(
      'region',
      { name: /Recent workouts/i },
      { timeout: 10_000 },
    );
    await waitFor(
      () => {
        const stats = within(recent).getAllByTestId('workout-row-stats');
        expect(stats.map((s) => s.textContent)).toContain('45 min · 2 sets · 950 kg · 1 PR');
      },
      { timeout: 10_000 },
    );
    expect(within(recent).getAllByText('1 PR')[0]).toHaveClass('text-success-text');
    // No workout runs, so the hub keeps its normal bottom spacing.
    expect(screen.getByTestId('train-hub').className).not.toContain('--workout-bar-h');
  });

  it('[Q3-3-6] the hub card leads with Resume workout; the workout bar opens the workout too', async () => {
    const user = userEvent.setup();
    const activeId = makeUuid(4200);
    await put(
      'workouts',
      makeWorkoutInput({
        id: activeId,
        name: 'Phone Push Day',
        status: 'active',
        startedAt: Date.now() - 120_000,
      }),
    );
    const { router } = renderTraining('/train');

    const title = await screen.findByText(
      /Workout in progress · Phone Push Day/i,
      {},
      { timeout: 10_000 },
    );
    expect(screen.queryByText(/Open it from the workout bar/i)).not.toBeInTheDocument();
    const resume = screen.getByRole('button', { name: 'Resume workout', exact: true });
    // First control in the card, and ahead of the library tiles in the Tab order.
    const card = title.closest('[data-ui="card"]') ?? title.parentElement?.parentElement;
    expect(card).not.toBeNull();
    const firstFocusable = card?.querySelector('button, a[href], input, select');
    expect(firstFocusable).toBe(resume);
    const firstTile = within(
      screen.getByRole('region', { name: 'Training library and history' }),
    ).getAllByRole('link')[0];
    if (!firstTile) throw new Error('No library tile');
    expect(
      resume.compareDocumentPosition(firstTile) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Room for the floating bar only from 1024 px; on phones the shell keeps it (Q3F-1).
    const hubClasses = screen.getByTestId('train-hub').className.split(/\s+/);
    expect(hubClasses).toContain('lg:pb-[calc(var(--workout-bar-h)+1rem)]');
    expect(hubClasses).not.toContain('pb-[calc(var(--workout-bar-h)+1rem)]');

    await user.click(resume);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${activeId}`);
    });

    await router.navigate({ to: '/train' });
    const bar = await screen.findByRole('region', { name: 'Active workout and rest timer' });
    await user.click(within(bar).getByRole('button', { name: /Phone Push Day/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${activeId}`);
    });
  });

  it('[Q3F-3d m-2] the match count is one live region, and Clear filters focuses the search', async () => {
    const user = userEvent.setup();
    await seedHistory();
    const { router } = renderTraining('/train/history');
    await waitFor(
      () => {
        expect(rowNames()).toEqual(['Upper A', 'Leg Day']);
      },
      { timeout: 10_000 },
    );
    const status = (): HTMLElement => {
      const found = screen
        .getAllByRole('status')
        .find((el) => el.tagName === 'P' && el.classList.contains('sr-only'));
      if (!found) throw new Error('No match-count status');
      return found;
    };
    // Mounted (and empty) before any filter, so the first count is announced too.
    const region = status();
    expect(region).toHaveTextContent(/^$/);

    await router.navigate({ to: '/train/history', search: { month: '2026-11' } });
    await waitFor(() => {
      expect(region).toHaveTextContent('1 workout');
    });
    await router.navigate({
      to: '/train/history',
      search: { program: PROGRAM_ID, month: '2026-11' },
    });
    expect(await screen.findByText('No matching workouts')).toBeInTheDocument();
    expect(region).toHaveTextContent('0 workouts');
    expect(status()).toBe(region);

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(rowNames()).toEqual(['Upper A', 'Leg Day']);
    });
    const searchbox = screen.getByRole('searchbox', { name: 'Search workouts' });
    expect(searchbox).toHaveFocus();
    expect(status()).toBe(region);
    expect(region).toHaveTextContent(/^$/);

    // Typing a search that matches nothing keeps the field (and its focus) as the preview goes away.
    await user.type(searchbox, 'zz');
    await waitFor(() => {
      expect(region).toHaveTextContent('0 workouts');
    });
    expect(screen.getByRole('searchbox', { name: 'Search workouts' })).toBe(searchbox);
    expect(searchbox).toHaveFocus();
  }, 20_000);

  it('[Q3F-3d m-2] a month or program from the URL that the lists lack still shows a real label', async () => {
    await seedHistory();
    const { router } = renderTraining('/train/history?month=2025-01');
    expect(
      await screen.findByText('No matching workouts', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    const month = screen.getByRole('button', { name: /Month/ });
    expect(month).toHaveTextContent('January 2025');
    expect(screen.queryByText('Select an option')).not.toBeInTheDocument();

    await router.navigate({ to: '/train/history', search: { program: makeUuid(4998) } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Program/ })).toHaveTextContent('Unknown program');
    });
    expect(screen.queryByText('Select an option')).not.toBeInTheDocument();
  }, 20_000);

  it("[Q3F-3d m-4] deleting a workout from the preview, and its Undo, recompute the other rows' PRs", async () => {
    const user = userEvent.setup();
    await seedHistory();
    // October's 120 kg bench beats both later ones, so neither Leg Day nor Upper A holds a PR while it exists.
    const W_OCT = makeUuid(4110);
    const SLOT_OCT = makeUuid(4111);
    await put(
      'workouts',
      makeWorkoutInput({
        id: W_OCT,
        name: 'Heavy Bench',
        day: '2026-10-20',
        status: 'completed',
        startedAt: Date.parse('2026-10-20T10:00:00Z'),
        endedAt: Date.parse('2026-10-20T10:30:00Z'),
        exercises: [benchSlot(SLOT_OCT)],
      }),
    );
    await put(
      'sets',
      makeSetInput(W_OCT, SLOT_OCT, BENCH, {
        id: makeUuid(4112),
        weight: { value: 120, unit: 'kg' },
        reps: 5,
        completedAt: Date.parse('2026-10-20T10:10:00Z'),
      }),
    );
    renderTraining(`/train/history?selected=${W_OCT}`);

    await waitFor(
      () => {
        expect(within(rowFor('Leg Day')).getByTestId('workout-row-stats')).toHaveTextContent(
          /1 set · 400 kg$/,
        );
      },
      { timeout: 10_000 },
    );
    expect(within(rowFor('Heavy Bench')).getByTestId('workout-row-stats')).toHaveTextContent(
      /1 PR$/,
    );

    await user.click(screen.getByRole('button', { name: 'Delete Heavy Bench' }));
    await user.click(await screen.findByRole('button', { name: 'Delete workout' }));
    await waitFor(
      () => {
        expect(within(rowFor('Leg Day')).getByTestId('workout-row-stats')).toHaveTextContent(
          /1 PR$/,
        );
      },
      { timeout: 10_000 },
    );
    expect(within(rowFor('Upper A')).getByTestId('workout-row-stats')).toHaveTextContent(/1 PR$/);

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(
      () => {
        expect(within(rowFor('Leg Day')).getByTestId('workout-row-stats')).not.toHaveTextContent(
          /PR/,
        );
      },
      { timeout: 10_000 },
    );
    expect(within(rowFor('Upper A')).getByTestId('workout-row-stats')).not.toHaveTextContent(/PR/);
    expect(within(rowFor('Heavy Bench')).getByTestId('workout-row-stats')).toHaveTextContent(
      /1 PR$/,
    );
  }, 30_000);

  it('an unknown program keeps the page h1 and the way back', async () => {
    renderTraining(`/train/programs/${makeUuid(4999)}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Program' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Program not found' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to programs' })).toBeInTheDocument();
  });
});
