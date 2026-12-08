import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { put } from '@/db';
import { COPY } from '../copy';
import {
  BENCH_ID,
  ago,
  freshDb,
  putSession,
  makeCatalogExercise,
  putSettings,
  seedCatalog,
  setInput,
  stubCanvas,
  stubMatchMedia,
  workoutInput,
} from '../test/helpers';
import { renderProgress } from '../test/render';

const path = (id: string, query = '') => `/progress/exercise/${encodeURIComponent(id)}${query}`;

describe('/progress/exercise/$id', () => {
  beforeAll(async () => {
    await Promise.all([
      import('../lazyPages'),
      import('../pages/ExercisePage'),
      import('./ExerciseDetail'),
    ]);
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubMatchMedia();
    await freshDb();
    await seedCatalog();
    await putSettings({});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says so when the exercise is not in the library', async () => {
    renderProgress(path('custom:00000000-0000-4000-8000-0000000000ff'));
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.exercise.notFoundTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(COPY.exercise.notFound)).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: COPY.pageTitle }),
    ).not.toBeInTheDocument();
  });

  it('shows records, one session row per workout and links to each workout', async () => {
    const first = await putSession(ago(14), BENCH_ID, 80, 8, 3);
    const second = await putSession(ago(7), BENCH_ID, 90, 5, 3);
    renderProgress(path(BENCH_ID));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Barbell Bench Press' }),
    ).toBeInTheDocument();
    const records = await screen.findByTestId('exercise-records');
    expect(records).toHaveTextContent(COPY.exercise.bestE1rm);
    expect(records).toHaveTextContent(/90/);
    const table = await screen.findByRole('grid', { name: COPY.exercise.sessionsTitle });
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(3);
    });
    const openLinks = within(table).getAllByRole('link');
    const hrefs = openLinks.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain(`/train/workout/${second}`);
    expect(hrefs).toContain(`/train/workout/${first}`);
    expect(screen.getByRole('link', { name: COPY.exercise.info })).toHaveAttribute(
      'href',
      `/train/exercises/${encodeURIComponent(BENCH_ID)}`,
    );
  });

  it('lists the best load at each rep count behind a toggle', async () => {
    await putSession(ago(3), BENCH_ID, 100, 5, 2);
    renderProgress(path(BENCH_ID));
    const details = await screen.findByTestId('rep-maxes');
    const table = await within(details).findByRole('grid', {
      name: COPY.exercise.repMaxes,
      hidden: true,
    });
    expect(
      await within(table).findByRole('row', { name: new RegExp(COPY.exercise.repLabel(5)) }),
    ).toBeInTheDocument();
  });

  it('switches the chart metric and writes it to the URL', async () => {
    const user = userEvent.setup();
    await putSession(ago(14), BENCH_ID, 80, 8, 3);
    await putSession(ago(7), BENCH_ID, 90, 5, 3);
    const { router } = renderProgress(path(BENCH_ID));
    await screen.findByRole('heading', {
      name: COPY.exercise.chartTitle(COPY.exercise.metrics.e1rm),
    });
    const metrics = screen.getByRole('radiogroup', { name: COPY.exercise.metricLabel });
    await user.click(within(metrics).getByRole('radio', { name: COPY.exercise.metrics.volume }));
    expect(
      await screen.findByRole('heading', {
        name: COPY.exercise.chartTitle(COPY.exercise.metrics.volume),
      }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ metric: 'volume' });
  });

  it('reads the metric and range from the URL and ignores unknown values', async () => {
    await putSession(ago(7), BENCH_ID, 90, 5, 3);
    renderProgress(path(BENCH_ID, '?metric=topSet&range=1Y'));
    expect(
      await screen.findByRole('heading', {
        name: COPY.exercise.chartTitle(COPY.exercise.metrics.topSet),
      }),
    ).toBeInTheDocument();
  });

  it('falls back to the default chart for an unknown metric', async () => {
    await putSession(ago(7), BENCH_ID, 90, 5, 3);
    renderProgress(path(BENCH_ID, '?metric=bogus'));
    expect(
      await screen.findByRole('heading', {
        name: COPY.exercise.chartTitle(COPY.exercise.metrics.e1rm),
      }),
    ).toBeInTheDocument();
  });

  it('prompts to log a session when none are completed', async () => {
    renderProgress(path(BENCH_ID));
    expect(await screen.findByText(COPY.exercise.sessionsEmpty)).toBeInTheDocument();
    expect(screen.getByText(COPY.exercise.chartEmpty)).toBeInTheDocument();
  });

  it('rounds the e1RM chart summary like the table (0.5 kg) and names the unit', async () => {
    await putSession(ago(14), BENCH_ID, 83, 7, 1);
    await putSession(ago(7), BENCH_ID, 91, 4, 1);
    renderProgress(path(BENCH_ID));
    const summary = await screen.findByText(/^e1RM: .* across 2 sessions\.$/);
    const values = [...summary.textContent.matchAll(/(\d+(?:\.\d+)?) kg/g)].map((m) =>
      Number(m[1]),
    );
    expect(values).toHaveLength(2);
    for (const value of values) expect(value * 2).toBe(Math.round(value * 2));
  });

  it('rounds the e1RM chart summary to whole pounds in lb', async () => {
    await putSettings({ mass: 'lb' });
    await putSession(ago(14), BENCH_ID, 70, 5, 1);
    await putSession(ago(7), BENCH_ID, 100, 5, 1);
    renderProgress(path(BENCH_ID));
    const summary = await screen.findByText(/lb to .* lb across 2 sessions\.$/);
    expect(summary.textContent).toMatch(/^e1RM: \d+ lb to \d+ lb across 2 sessions\.$/);
  });

  it('shows the RTS and Epley footnote only for an exercise that has an e1RM', async () => {
    renderProgress(path(BENCH_ID));
    await screen.findByText(COPY.exercise.sessionsEmpty);
    expect(screen.queryByText(COPY.exercise.footnote)).not.toBeInTheDocument();
  });

  it('shows the footnote once there is an e1RM', async () => {
    await putSession(ago(7), BENCH_ID, 90, 5, 3);
    renderProgress(path(BENCH_ID));
    expect(await screen.findByText(COPY.exercise.footnote)).toBeInTheDocument();
  });

  describe('a timed exercise', () => {
    const RUN_ID = 'fx:Running';
    beforeEach(async () => {
      await seedCatalog([
        makeCatalogExercise(RUN_ID, {
          name: 'Running',
          equipment: 'bodyweight',
          loadType: 'bodyweight',
          trackingMode: 'distanceTime',
          primaryMuscles: ['quadriceps'],
          secondaryMuscles: [],
          movementPattern: 'conditioning',
        }),
      ]);
    });

    it('shows the empty state, not an empty list, with no sessions', async () => {
      renderProgress(path(RUN_ID));
      const records = await screen.findByTestId('exercise-records');
      expect(records.tagName).toBe('P');
      expect(records).toHaveTextContent(COPY.exercise.sessionsEmpty);
      expect(screen.queryByText(COPY.exercise.footnote)).not.toBeInTheDocument();
    });

    it('formats the longest distance in the unit the latest session was logged in', async () => {
      const workout = workoutInput(ago(2));
      await put('workouts', workout);
      await put(
        'sets',
        setInput(workout.id, RUN_ID, ago(2), {
          weight: null,
          reps: null,
          durationSec: 1800,
          distance: { value: 3.1, unit: 'mi' },
        }),
      );
      renderProgress(path(RUN_ID));
      const records = await screen.findByTestId('exercise-records');
      expect(records).toHaveTextContent(COPY.exercise.bestDistance);
      expect(records).toHaveTextContent('3.10 mi');
    });
  });
});
