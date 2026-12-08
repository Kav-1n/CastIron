import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import {
  BENCH_ID,
  ago,
  freshDb,
  putSession,
  putSettings,
  seedCatalog,
  stubCanvas,
  stubMatchMedia,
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
    expect(await screen.findByText(COPY.exercise.notFoundTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.exercise.notFound)).toBeInTheDocument();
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
    expect(within(table).getAllByRole('row')).toHaveLength(3);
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
      within(table).getByRole('row', { name: new RegExp(COPY.exercise.repLabel(5)) }),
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
});
