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
  return { ...actual, useBodyMetrics: vi.fn(actual.useBodyMetrics) };
});

const actualUseBodyMetrics = (await vi.importActual<typeof import('./data')>('./data'))
  .useBodyMetrics;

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
});
