import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import * as derived from '../derived';
import {
  BENCH_ID,
  CURL_ID,
  PRESS_ID,
  ROW_ID,
  SQUAT_ID,
  ago,
  freshDb,
  markCatalogReady,
  putDayStatus,
  putDiaryDays,
  putDiaryEntry,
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

// Lets one test make the recent records load fail while the hook stays real for the rest.
const prsFailing = vi.hoisted(() => ({ on: false }));
vi.mock('./useRecentPrs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useRecentPrs')>();
  return {
    ...actual,
    useRecentPrs: (today: Parameters<typeof actual.useRecentPrs>[0]) => {
      const state = actual.useRecentPrs(today);
      return prsFailing.on ? { prs: undefined, failed: true } : state;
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
    prsFailing.on = false;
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
    await markCatalogReady();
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
    // Today is logged but not marked complete, so the card counts the 6 days before it (r1).
    expect(
      await within(await screen.findByTestId('overview-nutrition')).findByText(
        /4 of 6 days logged · protein/,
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

  it('[r1] 6 full days and an unfinished today: the card counts 6 of 6, like the detail screen', async () => {
    await putDiaryDays(6, { energyKcal: 2200, proteinG: 120 }, 1);
    await putDiaryEntry(ago(0), { energyKcal: 600, proteinG: 30 });
    renderProgress('/progress');
    const card = await screen.findByTestId('overview-nutrition');
    expect(
      await within(card).findByText(COPY.overview.nutritionLine(6, 6, '120 g')),
    ).toBeInTheDocument();
    expect(within(card).getByTestId('overview-nutrition-today')).toHaveTextContent(
      COPY.nutrition.todayCounts,
    );
    // Marked complete, today counts: 7 of 7, and the light day pulls protein down to (6 × 120 + 30) / 7.
    await putDayStatus(ago(0), true);
    expect(
      await within(card).findByText(COPY.overview.nutritionLine(7, 7, '107 g')),
    ).toBeInTheDocument();
    expect(within(card).queryByTestId('overview-nutrition-today')).not.toBeInTheDocument();
  });

  it('[r1] 2 finished days and an unfinished today: the card says today counts once complete', async () => {
    await putDiaryDays(2, { energyKcal: 2200, proteinG: 120 }, 1);
    await putDiaryEntry(ago(0), { energyKcal: 600, proteinG: 30 });
    renderProgress('/progress');
    const card = await screen.findByTestId('overview-nutrition');
    expect(await within(card).findByText(COPY.overview.nutritionEmpty)).toBeInTheDocument();
    expect(within(card).getByTestId('overview-nutrition-today')).toHaveTextContent(
      COPY.nutrition.todayCounts,
    );
    expect(within(card).queryByText(/days logged/)).not.toBeInTheDocument();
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

  it('lists recent personal records on desktop widths with links to each exercise', async () => {
    await seedCatalog();
    await putSession(ago(20), BENCH_ID, 90, 5, 3);
    await putSession(ago(5), BENCH_ID, 100, 5, 3);
    await putSession(ago(21), SQUAT_ID, 120, 5, 3);
    await putSession(ago(3), SQUAT_ID, 140, 5, 3);
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    const benchLink = await within(prs).findByRole('link', { name: 'Barbell Bench Press' });
    expect(benchLink).toHaveAttribute('href', `/progress/exercise/${encodeURIComponent(BENCH_ID)}`);
    const squatLink = within(prs).getByRole('link', { name: 'Barbell Back Squat' });
    expect(squatLink).toHaveAttribute('href', `/progress/exercise/${encodeURIComponent(SQUAT_ID)}`);
    expect(within(prs).getAllByRole('listitem')).toHaveLength(2);
  });

  it('[Q3-3-13] lists recent personal records on a phone too, three of them, with short dates', async () => {
    stubMatchMedia(false);
    await seedCatalog();
    const lifts = [BENCH_ID, SQUAT_ID, ROW_ID, PRESS_ID, CURL_ID] as const;
    for (const [i, id] of lifts.entries()) {
      await putSession(ago(30 + i), id, 50, 5, 3);
      await putSession(ago(10 + i), id, 60, 5, 3);
    }
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    await within(prs).findByText(/Barbell Bench Press/);
    const items = within(prs).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    // CSS shows the first three below `lg`; the rest carry `hidden lg:block`.
    expect(items.map((li) => li.classList.contains('hidden'))).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(prs).not.toHaveTextContent(/, \d{4}|\/\d{2}\//);
  });

  it('[Q3-3-13] says the recent records could not be loaded when the load fails, not that there are none', async () => {
    await markCatalogReady();
    prsFailing.on = true;
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    expect(await within(prs).findByText(COPY.overview.recentPrsError)).toBeInTheDocument();
    expect(within(prs).queryByText(COPY.overview.recentPrsEmpty)).not.toBeInTheDocument();
    expect(within(prs).queryByRole('status')).not.toBeInTheDocument();
  });

  it('[Q3-3-13] holds the recent records space with a loading skeleton until the catalog is ready', async () => {
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    expect(within(prs).getByRole('status', { name: COPY.loading })).toBeInTheDocument();
    await markCatalogReady();
    expect(await within(prs).findByText(COPY.overview.recentPrsEmpty)).toBeInTheDocument();
    expect(within(prs).queryByRole('status')).not.toBeInTheDocument();
  });

  it('[Q3-3-13] a set logged while the overview is open does not rescan every table for records', async () => {
    await seedCatalog();
    await putSession(ago(20), BENCH_ID, 90, 5, 3);
    await putSession(ago(5), BENCH_ID, 100, 5, 3);
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    await within(prs).findByText(/Barbell Bench Press/);
    const summary = await screen.findByTestId('calendar-summary');
    await waitFor(() => {
      expect(summary).toHaveTextContent(/^2 days with a workout/);
    });
    // A new record today. The calendar, which revalidates on every write, picks it up; the records list keeps
    // its stored value until the next visit instead of re-reading every set, workout and weigh-in.
    await putSession(ago(30), CURL_ID, 30, 8, 3);
    await putSession(ago(0), CURL_ID, 40, 8, 3);
    await waitFor(() => {
      expect(summary).toHaveTextContent(/^4 days with a workout/);
    });
    expect(prs).not.toHaveTextContent(/Barbell Biceps Curl/);
  });

  it('shows the new record on the next visit', async () => {
    await seedCatalog();
    await putSession(ago(30), CURL_ID, 30, 8, 3);
    await putSession(ago(0), CURL_ID, 40, 8, 3);
    renderProgress('/progress');
    const prs = await screen.findByTestId('recent-prs');
    expect(await within(prs).findByText(/Barbell Biceps Curl/)).toBeInTheDocument();
  });

  it('[Q3-3-28] labels the calendar rows with weekdays from the week start, and its first week', async () => {
    await seedCatalog();
    await putSettings({ weekStart: 1 });
    await putSession(ago(2), BENCH_ID, 80, 8, 3);
    renderProgress('/progress');
    await screen.findByTestId('calendar-summary');
    const letters = (await screen.findAllByTestId('calendar-weekday')).map((t) => t.textContent);
    expect(letters).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(screen.getByTestId('calendar-first-week').textContent).toMatch(
      /^[A-Z][a-z]{2} \d{1,2}$/,
    );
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
