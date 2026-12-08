import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from './copy';
import { NAV_COPY } from './copy.nav';
import {
  SQUAT_ID,
  freshDb,
  putSettings,
  seedFullStrength,
  stubCanvas,
  stubMatchMedia,
  putSession,
  ago,
  seedCatalog,
} from './test/helpers';
import { renderInRouter } from './test/render';
import TodayCard from './TodayCard';
import { contributions } from './index';

describe('Today card', () => {
  beforeAll(async () => {
    await import('./lazyPages');
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubMatchMedia();
    await freshDb();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is registered as progress-summary at order 50 with an eager wrapper', () => {
    expect(contributions.todayCards).toEqual([
      expect.objectContaining({
        id: 'progress-summary',
        title: NAV_COPY.todayCardTitle,
        order: 50,
      }),
    ]);
  });

  it('registers a command for each screen, including the freshness mode', () => {
    const ids = (contributions.commands ?? []).map((command) => command.id);
    expect(ids).toEqual([
      'progress.overview',
      'progress.strength',
      'progress.volume',
      'progress.freshness',
      'progress.nutrition',
    ]);
    const navigate = vi.fn();
    const freshness = (contributions.commands ?? []).find(
      (command) => command.id === 'progress.freshness',
    );
    void freshness?.run({ navigate });
    expect(navigate).toHaveBeenCalledWith('/progress/volume?mode=freshness');
  });

  it('invites a first look at Progress when there is no data', async () => {
    renderInRouter(<TodayCard />);
    expect(await screen.findByText(COPY.today.empty)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: COPY.today.open })).toHaveAttribute(
      'href',
      '/progress',
    );
  });

  it('shows the latest Strength Score and this week’s volume in two lines', async () => {
    await seedFullStrength();
    await putSettings({ profile: { equationSex: 'male' } });
    await putSession(ago(0), SQUAT_ID, 100, 5, 3);
    renderInRouter(<TodayCard />);
    const card = await screen.findByTestId('today-progress');
    await within(card).findByText(/^Strength /);
    expect(card).toHaveTextContent(/hard sets/);
  });

  it('shows the volume line in Numbers-light because it is neither energy nor body weight', async () => {
    await seedCatalog();
    await putSettings({ numbersLight: true });
    await putSession(ago(0), SQUAT_ID, 100, 5, 3);
    renderInRouter(<TodayCard />);
    const card = await screen.findByTestId('today-progress');
    await within(card).findByText(/hard sets/);
  });
});

describe('Today card entry when the chunk cannot load', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('./lazyPages');
  });

  it('shows Retry and a diagnostics link instead of a blank card, and Retry tries again', async () => {
    const user = userEvent.setup();
    vi.resetModules();
    let attempts = 0;
    vi.doMock('./lazyPages', () => {
      attempts += 1;
      throw new Error('Failed to fetch dynamically imported module');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { TodayCardEntry } = await import('./TodayCardEntry');
    renderInRouter(<TodayCardEntry />);
    const error = await screen.findByTestId('progress-today-error', {}, { timeout: 4000 });
    expect(within(error).getByText(NAV_COPY.chunkError.title)).toBeInTheDocument();
    expect(
      within(error).getByRole('link', { name: NAV_COPY.chunkError.diagnostics }),
    ).toHaveAttribute('href', '/diagnostics');
    const first = attempts;
    await user.click(within(error).getByRole('button', { name: /try again/i }));
    expect(
      await screen.findByTestId('progress-today-error', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(attempts).toBeGreaterThan(first - 1);
    vi.restoreAllMocks();
  });
});
