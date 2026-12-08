import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSettings, put } from '@/db';
import { todayDay } from '@/lib/dates';
import { COPY } from '../copy';
import {
  BENCH_ID,
  SQUAT_ID,
  freshDb,
  putSettings,
  seedCatalog,
  setInput,
  stubCanvas,
  stubMatchMedia,
  workoutInput,
} from '../test/helpers';
import { renderProgress } from '../test/render';

/** A completed workout today with `count` working sets of one exercise, finished an hour ago. */
async function trainToday(exerciseId: string, count: number): Promise<void> {
  const day = todayDay();
  const workout = workoutInput(day);
  await put('workouts', workout);
  for (let i = 0; i < count; i += 1) {
    await put(
      'sets',
      setInput(workout.id, exerciseId, day, {
        order: 1000 * (i + 1),
        completedAt: Date.now() - 3_600_000,
      }),
    );
  }
}

describe('/progress/volume', () => {
  beforeAll(async () => {
    await Promise.all([
      import('../lazyPages'),
      import('../pages/VolumePage'),
      import('./VolumeDetail'),
    ]);
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubMatchMedia();
    await freshDb();
    await seedCatalog();
    await putSettings({ weekStart: 1 });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows an empty state with no sets this week', async () => {
    renderProgress('/progress/volume');
    expect(await screen.findByText(COPY.volume.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.volume.empty)).toBeInTheDocument();
  });

  it('lists hard sets per muscle with a secondary muscle counted as half a set', async () => {
    await trainToday(BENCH_ID, 4);
    renderProgress('/progress/volume');
    expect(await screen.findByTestId('volume-summary')).toHaveTextContent(/hard sets/);
    const table = await screen.findByRole('grid', { name: COPY.volume.tableLabel });
    const chest = within(table).getByRole('row', { name: /Chest/ });
    expect(chest).toHaveTextContent('4 sets');
    const triceps = within(table).getByRole('row', { name: /Triceps/ });
    expect(triceps).toHaveTextContent('2 sets');
    expect(screen.getByTestId('volume-map')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('volume-legend')).toBeInTheDocument();
    expect(screen.getByText(COPY.volume.method)).toBeInTheDocument();
  });

  it('steps back a week and cannot go past the current week', async () => {
    await trainToday(SQUAT_ID, 3);
    const { router } = renderProgress('/progress/volume');
    await screen.findByTestId('volume-summary');
    const next = screen.getByRole('button', { name: COPY.volume.nextWeek });
    expect(next).toBeDisabled();
    expect(screen.getByTestId('volume-week')).toHaveTextContent(COPY.volume.thisWeek);
    expect(router.state.location.search).toEqual({});
  });

  it('snaps an unaligned or future ?week= to a real week', async () => {
    await trainToday(SQUAT_ID, 3);
    renderProgress('/progress/volume?week=2999-01-03');
    expect(await screen.findByTestId('volume-week')).toHaveTextContent(COPY.volume.thisWeek);
  });

  it('shows estimated freshness, resets a muscle to 100% and restores it with Undo', async () => {
    await trainToday(SQUAT_ID, 6);
    const user = userEvent.setup();
    renderProgress('/progress/volume?mode=freshness');
    expect(await screen.findByText(COPY.volume.freshnessBanner)).toBeInTheDocument();
    const table = await screen.findByRole('grid', { name: COPY.volume.freshnessTableLabel });
    const quads = within(table).getByRole('row', { name: /Quadriceps/ });
    expect(quads).not.toHaveTextContent('100% fresh');

    await user.click(
      within(quads).getByRole('button', { name: COPY.volume.resetAria('Quadriceps') }),
    );
    const status = screen.getByTestId('reset-status');
    expect(
      await within(status).findByText(COPY.volume.resetDone('Quadriceps')),
    ).toBeInTheDocument();
    expect((await getSettings()).freshnessResets['quadriceps']).toEqual(expect.any(Number));
    await waitFor(() => {
      expect(within(table).getByRole('row', { name: /Quadriceps/ })).toHaveTextContent(
        '100% fresh',
      );
    });

    await user.click(within(status).getByRole('button', { name: COPY.volume.undo }));
    expect(await within(status).findByText(COPY.volume.undone)).toBeInTheDocument();
    expect((await getSettings()).freshnessResets['quadriceps']).toBeUndefined();
    await waitFor(() => {
      expect(within(table).getByRole('row', { name: /Quadriceps/ })).not.toHaveTextContent(
        '100% fresh',
      );
    });
  });

  it('switches mode through the URL', async () => {
    await trainToday(BENCH_ID, 3);
    const user = userEvent.setup();
    const { router } = renderProgress('/progress/volume');
    await screen.findByTestId('volume-summary');
    await user.click(screen.getByRole('radio', { name: COPY.volume.modes.freshness }));
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ mode: 'freshness' });
    });
  });
});
