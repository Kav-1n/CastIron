import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, put } from '@/db';
import { resetToastsForTests } from '@/ui/Toast';
import * as data from './data';
import { COPY } from './text';
import {
  freshDb,
  putSettings,
  putWeighIn,
  stubCanvas,
  uuid,
  waistFields,
  weighInFields,
} from './test/helpers';
import { renderBody } from './test/render';

vi.mock('./data', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./data')>();
  return {
    ...actual,
    useBodyMetrics: vi.fn(actual.useBodyMetrics),
    useWeightTrendState: vi.fn(actual.useWeightTrendState),
  };
});

const actualData = await vi.importActual<typeof import('./data')>('./data');
const actualUseBodyMetrics = actualData.useBodyMetrics;
const actualUseWeightTrendState = actualData.useWeightTrendState;

function stubMatchMedia() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

async function seedSeries() {
  await putWeighIn('2026-11-20', 80.2);
  await putWeighIn('2026-11-27', 79.8);
  await putWeighIn('2026-12-01', 79.5);
}

describe('/body', () => {
  beforeAll(async () => {
    // Pre-warm the lazy route modules so Vite transform time never races a findBy timeout under load.
    await Promise.all([import('./BodyPage'), import('./MetricSheet')]);
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubMatchMedia();
    vi.mocked(data.useBodyMetrics).mockImplementation(actualUseBodyMetrics);
    vi.mocked(data.useWeightTrendState).mockImplementation(actualUseWeightTrendState);
    await freshDb();
  });

  afterEach(() => {
    resetToastsForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the empty state with the spec copy and a way to log the first weigh-in', async () => {
    renderBody();
    expect(await screen.findByRole('heading', { level: 1, name: 'Body' })).toBeInTheDocument();
    expect(await screen.findByText('No weigh-ins yet')).toBeInTheDocument();
    expect(screen.getByText(COPY.emptyWeight)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Log weigh-in' }).length).toBeGreaterThan(0);
  });

  it('shows the trend summary and a table with Date, Weight, Trend and Excluded', async () => {
    await seedSeries();
    renderBody();
    const table = await screen.findByRole('table', { name: 'Recent weigh-ins' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent.trim());
    expect(headers.slice(0, 4)).toEqual(['Date', 'Weight', 'Trend', 'Excluded']);
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('79.5 kg')).toBeInTheDocument();
    expect((await screen.findAllByText(/^Trend \d+\.\d kg/)).length).toBeGreaterThan(0);
  });

  it('shows a long note without breaking the row', async () => {
    const note = 'After a long trip and a very late dinner, so this one runs high '
      .repeat(5)
      .trim();
    await putWeighIn('2026-12-01', 80, { note });
    renderBody();
    expect(await screen.findByText(note)).toBeInTheDocument();
  });

  it('hides every weight in Numbers-light and keeps logging available', async () => {
    await putSettings({ numbersLight: true });
    await seedSeries();
    renderBody();
    expect(await screen.findByText('Numbers-light is on')).toBeInTheDocument();
    expect(screen.getByText(COPY.numbersLightWeight)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Recent weigh-ins' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d\d\.\d\s?kg/);
    expect(screen.getByRole('button', { name: 'Log weigh-in' })).toBeInTheDocument();
  });

  it('shows a row from a newer version as read-only, with no row menu', async () => {
    await seedSeries();
    const row = weighInFields('2026-12-02', 79.4);
    await getDb().bodyMetrics.put({
      ...row,
      v: 999,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      deviceId: 'other',
      hlc: '0000000000000-0000-other',
    } as never);
    renderBody();
    expect(await screen.findByText(COPY.readOnly)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Actions for weigh-in/ })).toHaveLength(3);
  });

  it('still works with the network down (everything is local)', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    await seedSeries();
    renderBody();
    expect(await screen.findByRole('table', { name: 'Recent weigh-ins' })).toBeInTheDocument();
  });

  it('shows the error state with a retry when the data cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(data.useBodyMetrics).mockImplementation(() => {
      throw new Error('IndexedDB is unavailable');
    });
    const user = userEvent.setup();
    renderBody();
    expect(await screen.findByText("Body couldn't load")).toBeInTheDocument();
    vi.mocked(data.useBodyMetrics).mockImplementation(actualUseBodyMetrics);
    await user.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByText('No weigh-ins yet')).toBeInTheDocument();
  });

  it('keeps the history and measurements usable when only the trend fails, and retries it', async () => {
    await seedSeries();
    vi.mocked(data.useWeightTrendState).mockReturnValue({ trend: undefined, status: 'error' });
    const user = userEvent.setup();
    renderBody();
    // Never stuck on the skeleton: the trend slot reports the problem and the rest of the page works.
    expect(await screen.findByText("The trend couldn't load")).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: /loading your body data/i })).toBeNull();
    expect(screen.getByRole('table', { name: 'Recent weigh-ins' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Measurements' })).toBeInTheDocument();
    vi.mocked(data.useWeightTrendState).mockImplementation(actualUseWeightTrendState);
    await user.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect((await screen.findAllByText(/^Trend \d+\.\d kg/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("The trend couldn't load")).toBeNull();
  });

  it('reads the chart range from the URL and keeps it when it changes', async () => {
    await seedSeries();
    const user = userEvent.setup();
    const { router } = renderBody('/body?range=90d');
    const group = await screen.findByRole('radiogroup', { name: 'Weight trend time range' });
    expect(within(group).getByRole('radio', { name: '90D' })).toBeChecked();
    await user.click(within(group).getByRole('radio', { name: '1Y' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ range: '1y' });
    });
    await user.click(within(group).getByRole('radio', { name: '30D' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('ignores an unknown range and shows 30D', async () => {
    await seedSeries();
    renderBody('/body?range=forever');
    const group = await screen.findByRole('radiogroup', { name: 'Weight trend time range' });
    expect(within(group).getByRole('radio', { name: '30D' })).toBeChecked();
  });

  it('returns focus to + Measure when the measurement sheet closes', async () => {
    await seedSeries();
    const user = userEvent.setup();
    renderBody();
    const trigger = await screen.findByRole('button', { name: 'Measure' });
    await user.click(trigger);
    expect(await screen.findByRole('dialog', { name: 'Log measurement' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('returns focus to the empty state button when its sheet closes', async () => {
    const user = userEvent.setup();
    renderBody();
    await screen.findByText('No weigh-ins yet');
    const buttons = screen.getAllByRole('button', { name: 'Log weigh-in' });
    const trigger = buttons[buttons.length - 1] as HTMLElement;
    await user.click(trigger);
    expect(await screen.findByRole('dialog', { name: 'Log weigh-in' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('opens the weigh-in sheet once for ?sheet=weight and then drops the param', async () => {
    const { router } = renderBody('/body?sheet=weight');
    expect(await screen.findByRole('dialog', { name: 'Log weigh-in' })).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
    expect(router.state.location.pathname).toBe('/body');
  });

  it('opens the measurement sheet for ?sheet=measure', async () => {
    renderBody('/body?sheet=measure');
    expect(await screen.findByRole('dialog', { name: 'Log measurement' })).toBeInTheDocument();
  });

  it('ignores an unknown sheet value', async () => {
    renderBody('/body?sheet=bogus');
    expect(await screen.findByRole('heading', { level: 1, name: 'Body' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists the latest measurement per kind', async () => {
    await put('bodyMetrics', waistFields('2026-12-01', 88));
    renderBody();
    expect(await screen.findByRole('heading', { name: 'Measurements' })).toBeInTheDocument();
    expect(await screen.findByText(/88(\.0)? cm/)).toBeInTheDocument();
  });

  it('keeps unique ids for rows it seeds', () => {
    expect(uuid()).not.toBe(uuid());
  });

  it('(Q3-4-13) shows at most one primary button on empty /body', async () => {
    renderBody();
    await screen.findByText('No weigh-ins yet');
    const [headerButton, emptyStateButton] = screen.getAllByRole('button', {
      name: 'Log weigh-in',
    });
    expect(headerButton).toBeDefined();
    expect(emptyStateButton).toBeDefined();
    expect(headerButton?.className.split(/\s+/)).not.toContain('bg-accent');
    expect(emptyStateButton?.className.split(/\s+/)).toContain('bg-accent');
  });
});
