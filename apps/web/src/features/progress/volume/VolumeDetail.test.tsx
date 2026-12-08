import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSettings, put } from '@/db';
import { todayDay } from '@/lib/dates';
import { pushToast } from '@/ui/Toast';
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

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/ui/Toast')>()),
  pushToast: vi.fn(),
}));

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
    vi.mocked(pushToast).mockClear();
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
    const chest = await within(table).findByRole('row', { name: /Chest/ });
    expect(chest).toHaveTextContent('4 sets');
    const triceps = await within(table).findByRole('row', { name: /Triceps/ });
    expect(triceps).toHaveTextContent('2 sets');
    expect(screen.getByTestId('volume-map')).toHaveAttribute('aria-hidden', 'true');
    const legend = screen.getByTestId('volume-legend');
    expect(legend).toBeInTheDocument();
    expect(
      Array.from(legend.querySelectorAll('[data-muscle-heat-swatch]')).map((el) =>
        el.getAttribute('data-muscle-heat-swatch'),
      ),
    ).toEqual(['0', '1', '2', '3', '4']);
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

  it('shows estimated freshness, resets a muscle to 100% and restores it from the Undo toast', async () => {
    await trainToday(SQUAT_ID, 6);
    const user = userEvent.setup();
    renderProgress('/progress/volume?mode=freshness');
    expect(await screen.findByText(COPY.volume.freshnessBanner)).toBeInTheDocument();
    const table = await screen.findByRole('grid', { name: COPY.volume.freshnessTableLabel });
    const quads = await within(table).findByRole('row', { name: /Quadriceps/ });
    expect(quads).not.toHaveTextContent('100% fresh');

    await user.click(
      within(quads).getByRole('button', { name: COPY.volume.resetAria('Quadriceps') }),
    );
    await waitFor(() => {
      expect(pushToast).toHaveBeenCalledTimes(1);
    });
    const firstCall = vi.mocked(pushToast).mock.calls[0];
    if (firstCall === undefined) throw new Error('no toast pushed');
    const toast = firstCall[0];
    expect(toast).toMatchObject({ message: COPY.volume.resetDone('Quadriceps'), variant: 'undo' });
    expect(screen.queryByTestId('reset-status')).not.toBeInTheDocument();
    expect((await getSettings()).freshnessResets['quadriceps']).toEqual(expect.any(Number));
    await waitFor(() => {
      expect(within(table).getByRole('row', { name: /Quadriceps/ })).toHaveTextContent(
        '100% fresh',
      );
    });

    await act(async () => {
      await toast.action?.onAction();
    });
    expect((await getSettings()).freshnessResets['quadriceps']).toBeUndefined();
    expect(pushToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: COPY.volume.undone }),
    );
    await waitFor(() => {
      expect(within(table).getByRole('row', { name: /Quadriceps/ })).not.toHaveTextContent(
        '100% fresh',
      );
    });
  });

  it('two quick resets both persist', async () => {
    await trainToday(SQUAT_ID, 6);
    renderProgress('/progress/volume?mode=freshness');
    const table = await screen.findByRole('grid', { name: COPY.volume.freshnessTableLabel });
    const quads = await within(table).findByRole('row', { name: /Quadriceps/ });
    const glutes = await within(table).findByRole('row', { name: /Glutes/ });
    await act(async () => {
      within(quads)
        .getByRole('button', { name: COPY.volume.resetAria('Quadriceps') })
        .click();
      within(glutes)
        .getByRole('button', { name: COPY.volume.resetAria('Glutes') })
        .click();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(pushToast).toHaveBeenCalledTimes(2);
    });
    const resets = (await getSettings()).freshnessResets;
    expect(resets['quadriceps']).toEqual(expect.any(Number));
    expect(resets['glutes']).toEqual(expect.any(Number));
  });

  describe('map and table', () => {
    beforeAll(() => {
      // jsdom has no scrollIntoView; a map click scrolls the selected row into view.
      Element.prototype.scrollIntoView = vi.fn();
    });

    const chestStroke = () =>
      screen
        .getByTestId('volume-map')
        .querySelector<SVGPathElement>('g[data-muscle="chest"] path')
        ?.getAttribute('stroke');

    it('highlights the focused row, the selected row, and lets hover win', async () => {
      await trainToday(BENCH_ID, 4);
      const user = userEvent.setup();
      renderProgress('/progress/volume');
      const table = await screen.findByRole('grid', { name: COPY.volume.tableLabel });
      const chest = await within(table).findByRole('row', { name: /Chest/ });
      expect(chestStroke()).not.toBe('var(--focus-ring)');

      act(() => {
        chest.focus();
      });
      await waitFor(() => {
        expect(chestStroke()).toBe('var(--focus-ring)');
      });
      act(() => {
        chest.blur();
      });
      await waitFor(() => {
        expect(chestStroke()).not.toBe('var(--focus-ring)');
      });

      await user.click(chest);
      expect(chest).toHaveAttribute('aria-selected', 'true');
      await user.unhover(chest);
      expect(chestStroke()).toBe('var(--focus-ring)');

      // Hovering another row moves the highlight there; the selection stays.
      const triceps = await within(table).findByRole('row', { name: /Triceps/ });
      await user.hover(triceps);
      expect(chestStroke()).not.toBe('var(--focus-ring)');
      expect(chest).toHaveAttribute('aria-selected', 'true');
    });

    it('a click on a map region selects its row and a second click clears it', async () => {
      await trainToday(BENCH_ID, 4);
      const user = userEvent.setup();
      renderProgress('/progress/volume');
      const table = await screen.findByRole('grid', { name: COPY.volume.tableLabel });
      const chest = await within(table).findByRole('row', { name: /Chest/ });
      const region = screen
        .getByTestId('volume-map')
        .querySelector<SVGGElement>('g[data-muscle="chest"]');
      if (region === null) throw new Error('no chest region');
      await user.click(region);
      expect(chest).toHaveAttribute('aria-selected', 'true');
      expect(chestStroke()).toBe('var(--focus-ring)');
      await user.click(region);
      expect(chest).toHaveAttribute('aria-selected', 'false');
      expect(screen.getByTestId('volume-map')).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows the target-band line in Sets mode only', async () => {
      await trainToday(BENCH_ID, 4);
      renderProgress('/progress/volume?mode=freshness');
      await screen.findByRole('grid', { name: COPY.volume.freshnessTableLabel });
      expect(screen.queryByText(COPY.volume.targetBand)).not.toBeInTheDocument();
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
