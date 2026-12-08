import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import * as derived from '../derived';
import {
  BENCH_ID,
  SQUAT_ID,
  ago,
  freshDb,
  putDiaryDays,
  putSession,
  putSettings,
  putWeighIn,
  seedCatalog,
  seedFullStrength,
  stubCanvas,
  stubMatchMedia,
} from '../test/helpers';
import { renderProgress } from '../test/render';

// Lets one test make the Strength card's hook fail while the rest of `derived` stays real.
const failing = vi.hoisted(() => ({ mode: 'off' }));
vi.mock('../derived', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../derived')>();
  return {
    ...actual,
    useStrengthHistory: (): ReturnType<typeof actual.useStrengthHistory> => {
      if (failing.mode === 'throw') throw new Error('boom');
      if (failing.mode === 'error')
        return { status: 'error', value: undefined, error: new Error('derived failed') } as never;
      return actual.useStrengthHistory();
    },
  };
});

describe('/progress', () => {
  beforeAll(async () => {
    await Promise.all([
      import('../lazyPages'),
      import('../pages/OverviewPage'),
      import('./CalendarCard'),
    ]);
  }, 180_000);

  beforeEach(async () => {
    failing.mode = 'off';
    stubCanvas();
    stubMatchMedia(true);
    await freshDb();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the module mock wired to the real implementation by default', () => {
    expect(typeof derived.useWeeklyVolume).toBe('function');
  });

  it('shows all five cards, each with an empty state on a new install', async () => {
    renderProgress('/progress');
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.pageTitle }),
    ).toBeInTheDocument();
    expect(await screen.findByText(COPY.overview.strengthEmpty)).toBeInTheDocument();
    expect(await screen.findByText(COPY.overview.volumeEmpty)).toBeInTheDocument();
    expect(await screen.findByText(COPY.overview.nutritionEmpty)).toBeInTheDocument();
    expect(await screen.findByText(COPY.overview.bodyEmpty)).toBeInTheDocument();
    expect(await screen.findByTestId('calendar-summary')).toHaveTextContent(
      /No workouts in the last 12 weeks/,
    );
    expect(await screen.findByText(COPY.overview.recentPrsEmpty)).toBeInTheDocument();
  });

  it('shows the section links with the current one marked', async () => {
    renderProgress('/progress');
    const nav = await screen.findByRole('navigation', { name: COPY.subNavLabel });
    expect(within(nav).getByRole('link', { name: COPY.nav.overview })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getAllByRole('link')).toHaveLength(5);
  });

  it('summarises every area with data and links to each detail screen', async () => {
    await seedFullStrength();
    await putSettings({ profile: { equationSex: 'male' } });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120 });
    await putWeighIn(ago(2), 81);
    await putWeighIn(ago(1), 81.2);
    renderProgress('/progress');
    const strength = await screen.findByTestId('overview-strength');
    await within(strength).findByText(/\d+\/\d+|Building|\d+/);
    expect(
      await within(await screen.findByTestId('overview-nutrition')).findByText(
        /5 of 7 days logged · protein/,
      ),
    ).toBeInTheDocument();
    expect(
      await within(await screen.findByTestId('overview-body')).findByText(/^Trend /),
    ).toBeInTheDocument();
    const calendar = await screen.findByTestId('calendar-summary');
    expect(calendar).toHaveTextContent(/\d+ days? with a workout in the last 12 weeks/);
    const hrefs = screen
      .getAllByRole('link', { name: COPY.seeDetails })
      .map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(
      expect.arrayContaining(['/progress/strength', '/progress/volume', '/progress/nutrition']),
    );
  });

  it('says the body trend once, with the weekly rate to 2 decimals', async () => {
    await putSettings({ profile: { equationSex: 'male' } });
    for (let i = 0; i <= 14; i += 1) await putWeighIn(ago(14 - i), 80 - i * 0.05);
    renderProgress('/progress');
    const body = await screen.findByTestId('overview-body');
    const sentence = await within(body).findAllByText(/^Trend /);
    expect(sentence).toHaveLength(1);
    expect(sentence[0]).toHaveTextContent(/[−+]\d+\.\d{2} kg per week/);
    expect(screen.queryByTestId('body-trend-summary')).not.toBeInTheDocument();
  });

  it('shows the latest trend value when the last weigh-in is older than 90 days', async () => {
    await putSettings({ profile: { equationSex: 'male' } });
    await putWeighIn(ago(130), 82);
    await putWeighIn(ago(120), 81.6);
    renderProgress('/progress');
    const body = await screen.findByTestId('overview-body');
    expect(await within(body).findByTestId('body-trend-summary')).toHaveTextContent(
      /^Trend 8[12]\.\d kg/,
    );
    expect(within(body).queryByText(COPY.overview.bodyEmpty)).not.toBeInTheDocument();
  });

  it('lists recent personal records on desktop widths', async () => {
    await seedCatalog();
    await putSession(ago(20), BENCH_ID, 90, 5, 3);
    await putSession(ago(5), BENCH_ID, 100, 5, 3);
    await putSession(ago(21), SQUAT_ID, 120, 5, 3);
    await putSession(ago(3), SQUAT_ID, 140, 5, 3);
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    await within(prs).findByText(/Barbell Bench Press/);
    expect(within(prs).getAllByRole('listitem')).toHaveLength(2);
    expect(prs).toHaveTextContent(/Barbell Back Squat/);
  });

  it('hides recent personal records below the desktop width', async () => {
    stubMatchMedia(false);
    renderProgress('/progress');
    await screen.findByTestId('calendar-summary');
    expect(screen.queryByTestId('recent-prs')).not.toBeInTheDocument();
  });

  it('opens the calendar as a table of weeks', async () => {
    const user = userEvent.setup();
    await seedCatalog();
    await putSession(ago(2), BENCH_ID, 80, 8, 3);
    renderProgress('/progress');
    const details = await screen.findByTestId('calendar-table');
    await user.click(within(details).getByText(COPY.overview.calendarTableToggle));
    const table = await within(details).findByRole('grid', { name: COPY.overview.calendarLabel });
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(13);
    });
  });

  it('hides the body card and every energy and body-weight figure in Numbers-light', async () => {
    await seedFullStrength();
    await putSettings({ numbersLight: true, profile: { equationSex: 'male' } });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120 });
    await putWeighIn(ago(1), 81.2);
    renderProgress('/progress');
    await screen.findByTestId('overview-nutrition');
    await screen.findByTestId('calendar-summary');
    expect(screen.queryByTestId('overview-body')).not.toBeInTheDocument();
    expect(screen.queryByTestId('body-trend-summary')).not.toBeInTheDocument();
    expect(screen.queryByText(COPY.overview.bodyCard)).not.toBeInTheDocument();
    const text = document.body.textContent;
    expect(text).not.toMatch(/kcal|kJ/);
    expect(text).not.toMatch(/81\.2/);
  });

  it('isolates a card that throws while it renders: the others stay, and Retry recovers it', async () => {
    const user = userEvent.setup();
    failing.mode = 'throw';
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderProgress('/progress');
    const alert = await screen.findByTestId('progress-card-error');
    expect(
      within(alert).getByRole('heading', {
        name: COPY.cardError.title(COPY.overview.strengthCard),
      }),
    ).toBeInTheDocument();
    expect(within(alert).getByRole('link', { name: COPY.cardError.diagnostics })).toHaveAttribute(
      'href',
      '/diagnostics',
    );
    expect(await screen.findByText(COPY.overview.volumeEmpty)).toBeInTheDocument();
    expect(await screen.findByText(COPY.overview.nutritionEmpty)).toBeInTheDocument();
    failing.mode = 'off';
    await user.click(within(alert).getByRole('button', { name: COPY.cardError.retry }));
    expect(await screen.findByText(COPY.overview.strengthEmpty)).toBeInTheDocument();
    expect(screen.queryByTestId('progress-card-error')).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('shows a card-level error when a derived value fails to compute, with Retry and a diagnostics link', async () => {
    failing.mode = 'error';
    renderProgress('/progress');
    const alert = await screen.findByTestId('progress-card-error');
    expect(within(alert).getByRole('button', { name: COPY.cardError.retry })).toBeInTheDocument();
    expect(within(alert).getByRole('link', { name: COPY.cardError.diagnostics })).toHaveAttribute(
      'href',
      '/diagnostics',
    );
    expect(await screen.findByText(COPY.overview.volumeEmpty)).toBeInTheDocument();
  });
});
