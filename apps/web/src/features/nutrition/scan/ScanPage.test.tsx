import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, put, useSettings, type SettingsValue } from '@/db';
import { todayDay } from '@/lib/dates';
import { announcePolite } from '@/ui/Toast';
import { logEntries } from '../data';
import { resetUpcBaseUrlForTests } from './lookup';
import { createOffLimiter } from '../off/limiter';
import { setOffLimiterForTests } from '../off/limiter';
import { setScanClientForTests, type ScanClient } from './client';
import { parseScanFoodSearch } from '../routes';
import { ScanPage, hrefWithBarcode } from './ScanPage';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const locationState = vi.hoisted(() => ({ href: '/food/2026-12-07/scan' }));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const [pathname = '', searchStr = ''] = locationState.href.split('?');
    const location = { pathname, searchStr: searchStr === '' ? '' : `?${searchStr}`, state: {} };
    return options?.select ? options.select(location) : location;
  },
}));

const cacheRows = vi.hoisted(
  () => new Map<string, { key: string; gtin: string | null; food: unknown }>(),
);
const customFoods = vi.hoisted((): { current: unknown[] } => ({ current: [] }));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  put: vi.fn(() => Promise.resolve()),
  findCustomFoodsByBarcode: vi.fn(() => Promise.resolve(customFoods.current)),
  getFoodCacheByGtin: vi.fn((gtin: string) =>
    Promise.resolve([...cacheRows.values()].find((row) => row.gtin === gtin)),
  ),
  putFoodCache: vi.fn((input: { key: string; gtin: string | null; food: unknown }) => {
    cacheRows.set(input.key, input);
    return Promise.resolve({ ...input, fetchedAt: 1, lastUsedAt: 1 });
  }),
  touchFoodCache: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

vi.mock('../data', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logEntries: vi.fn(() => Promise.resolve(['entry-1'])),
}));

const DAY = todayDay();
const GTIN = '00011110869562';
const SHARD_ITEM = {
  basis: 'g',
  brand: 'Kroger',
  discontinued: false,
  fdcId: 2063932,
  household: '1 Bar',
  name: 'Chewy Granola Bar',
  nutrients: { energyKcal: 417, carbsG: 75, fatG: 10.42, proteinG: 4.17 },
  servingSize: 24,
  servingUnit: 'g',
};

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

let settings: SettingsValue;
let offRequests: string[];
let shard: 'hit' | 'miss';
let offReply: () => Response;

function fakeClient(init = true): ScanClient {
  return {
    init: () => Promise.resolve(init),
    scan: () => Promise.resolve(null),
    decodeFrame: () => Promise.resolve(null),
    failed: !init,
    dispose: () => undefined,
  };
}

function setSettings(patch: (value: SettingsValue) => SettingsValue): void {
  settings = patch(settings);
}

beforeEach(() => {
  settings = defaultSettings();
  offRequests = [];
  shard = 'miss';
  offReply = () => json({ status: 0 }, 404);
  cacheRows.clear();
  customFoods.current = [];
  navigateMock.mockClear();
  locationState.href = `/food/${DAY}/scan`;
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(logEntries).mockClear();
  vi.mocked(put).mockClear();
  vi.mocked(announcePolite).mockClear();
  resetUpcBaseUrlForTests();
  setScanClientForTests(fakeClient());
  setOffLimiterForTests(createOffLimiter({ intervalMs: 0 }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      await Promise.resolve();
      const url = urlOf(input);
      if (url === '/data/manifest.json') return json({ upc: { baseUrl: '/data/upc/2026-10-29/' } });
      if (url.startsWith('/data/upc/')) {
        return shard === 'hit'
          ? json({ format: 1, release: '2026-10-29', items: { [GTIN]: SHARD_ITEM } })
          : json({}, 404);
      }
      if (url.includes('openfoodfacts.org')) {
        offRequests.push(url);
        return offReply();
      }
      throw new Error(`unstubbed request ${url}`);
    }),
  );
});

afterEach(() => {
  cleanup();
  setScanClientForTests(null);
  setOffLimiterForTests(null);
  vi.unstubAllGlobals();
});

function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

async function enterManually(text: string): Promise<void> {
  const user = userEvent.setup();
  // No camera API in jsdom, so the manual field is already shown; the button is the way in otherwise.
  const field = await screen.findByLabelText('Barcode number');
  await user.clear(field);
  await user.type(field, `${text}{Enter}`);
}

describe('ScanPage manual entry (the keyboard path)', () => {
  it('shows the manual field when the camera is unavailable and explains bad input', async () => {
    render(<ScanPage day={DAY} search={{}} />);
    expect(await screen.findByText(/Camera access is off/)).toBeInTheDocument();
    await enterManually('1234');
    expect(await screen.findByText(/8, 11, 12, 13 or 14 digits/)).toBeInTheDocument();
    await enterManually('012345678900');
    expect(await screen.findByText(/digits don't match/)).toBeInTheDocument();
    await enterManually('');
    expect(await screen.findByText(/Enter the digits printed/)).toBeInTheDocument();
    expect(offRequests).toEqual([]);
  });

  it('looks up a USDA shard item and opens the serving picker with no Open Food Facts request', async () => {
    shard = 'hit';
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const result = await screen.findByTestId('scan-result');
    expect(within(result).getByText('Chewy Granola Bar')).toBeInTheDocument();
    expect(offRequests).toEqual([]);
    expect(vi.mocked(announcePolite)).toHaveBeenCalledWith('Found Chewy Granola Bar, Kroger');
  });

  it('logs the found food in one write and returns to the diary', async () => {
    shard = 'hit';
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const result = await screen.findByTestId('scan-result');
    await user.click(within(result).getByRole('button', { name: /^(add|log)/i }));
    await waitFor(() => {
      expect(vi.mocked(logEntries)).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(lastHref()).toBe(`/food/${DAY}`);
    });
    const [entries] = vi.mocked(logEntries).mock.calls[0] ?? [];
    expect(entries).toHaveLength(1);
    expect(entries?.[0]?.placement.flags).toBeUndefined();
  });
});

describe('ScanPage consent and Open Food Facts', () => {
  it('asks first on a shard miss: nothing is sent to Open Food Facts until a choice is made', async () => {
    const user = userEvent.setup();
    offReply = () =>
      json({
        status: 1,
        product: {
          code: '0011110869562',
          product_name: 'Open Bar',
          brands: 'Acme',
          nutriments: { 'energy-kcal_100g': 300 },
        },
      });
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const dialog = await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' });
    expect(within(dialog).getByText(/openfoodfacts\.org/)).toBeInTheDocument();
    expect(offRequests).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Look up once' }));
    const result = await screen.findByTestId('scan-result');
    expect(within(result).getByText('Open Bar')).toBeInTheDocument();
    expect(offRequests).toHaveLength(1);
    expect(put).not.toHaveBeenCalled();
    expect(within(result).getByText(/Open Database License/)).toBeInTheDocument();
    expect(cacheRows.has(`off:${GTIN}`)).toBe(true);
  });

  it('Always allow saves the setting once, then looks up', async () => {
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const dialog = await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' });
    await user.click(within(dialog).getByRole('button', { name: 'Always allow' }));
    await waitFor(() => {
      expect(put).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(put).mock.calls[0]?.[1]).toMatchObject({ privacy: { offLookups: 'allow' } });
    expect(await screen.findByText(/wasn't found/)).toBeInTheDocument();
    expect(offRequests).toHaveLength(1);
  });

  it('Create custom food from the dialog links to the editor with the barcode and a safe returnTo', async () => {
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const dialog = await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' });
    await user.click(within(dialog).getByRole('button', { name: 'Create custom food' }));
    expect(lastHref()).toBe(
      `/food/library/foods/new?barcode=${GTIN}&returnTo=${encodeURIComponent(`/food/${DAY}`)}`,
    );
    expect(offRequests).toEqual([]);
  });

  it('makes no request and says so when lookups are denied in settings', async () => {
    setSettings((value) => ({ ...value, privacy: { ...value.privacy, offLookups: 'deny' } }));
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    expect(
      await screen.findByText('Open Food Facts lookups are off in your privacy settings.'),
    ).toBeInTheDocument();
    expect(offRequests).toEqual([]);
  });

  it('goes straight to Open Food Facts when allowed, and a TypeError shows the offline card with a retry', async () => {
    setSettings((value) => ({ ...value, privacy: { ...value.privacy, offLookups: 'allow' } }));
    offReply = () => {
      throw new TypeError('Failed to fetch');
    };
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    expect(await screen.findByText(/You're offline/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(offRequests).toHaveLength(1);
  });

  it('shows a calm store-code card with zero requests', async () => {
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('00412345000001');
    expect(await screen.findByText('Store barcode')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create custom food' })).toBeInTheDocument();
    expect(offRequests).toEqual([]);
    expect(vi.mocked(fetch)).not.toHaveBeenCalledWith(
      expect.stringContaining('/data/upc/'),
      expect.anything(),
    );
  });
});

describe('ScanPage check label, Numbers-light and the unavailable reader', () => {
  const odd = {
    status: 1,
    product: {
      code: '0011110869562',
      product_name: 'Odd Bar',
      nutriments: { 'energy-kcal_100g': 1500 },
    },
  };

  it('warns "Check the label" and records the flag when logged', async () => {
    setSettings((value) => ({ ...value, privacy: { ...value.privacy, offLookups: 'allow' } }));
    offReply = () => json(odd);
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const result = await screen.findByTestId('scan-result');
    expect(within(result).getByText(/Check the label/)).toBeInTheDocument();
    await user.click(within(result).getByRole('button', { name: /^(add|log)/i }));
    await waitFor(() => {
      expect(vi.mocked(logEntries)).toHaveBeenCalledTimes(1);
    });
    const [entries] = vi.mocked(logEntries).mock.calls[0] ?? [];
    expect(entries?.[0]?.placement.flags).toEqual({ checkLabel: true });
  });

  it('Fix opens the custom-food editor with the barcode, a safe returnTo and the food as router state', async () => {
    setSettings((value) => ({ ...value, privacy: { ...value.privacy, offLookups: 'allow' } }));
    offReply = () => json(odd);
    locationState.href = `/food/${DAY}/scan?section=lunch`;
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{ section: 'lunch' }} />);
    await enterManually('011110869562');
    const result = await screen.findByTestId('scan-result');
    await user.click(within(result).getByRole('button', { name: /Fix/ }));
    const call = navigateMock.mock.calls.at(-1)?.[0] as {
      href: string;
      state: { prefillCustomFood: { name: string } };
    };
    expect(call.href).toBe(
      `/food/library/foods/new?barcode=${GTIN}&returnTo=${encodeURIComponent(`/food/${DAY}/scan?section=lunch`)}`,
    );
    expect(call.state.prefillCustomFood).toMatchObject({ name: 'Odd Bar', barcode: GTIN });
  });

  it('shows no energy numbers anywhere on a result when Numbers-light is on', async () => {
    shard = 'hit';
    setSettings((value) => ({ ...value, wellbeing: { ...value.wellbeing, numbersLight: true } }));
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const result = await screen.findByTestId('scan-result');
    const text = result.textContent;
    expect(text).not.toMatch(/\b417\b/);
    expect(text).not.toMatch(/\d\s*(kcal|cal|kJ)\b/i);
  });

  it('says the scanner is unavailable when the reader cannot start, and still offers the field', async () => {
    setScanClientForTests(fakeClient(false));
    render(<ScanPage day={DAY} search={{}} />);
    expect(await screen.findByText('Scanner unavailable')).toBeInTheDocument();
    expect(screen.getByLabelText('Barcode number')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText('Barcode number')).toHaveFocus();
    });
  });
});

describe('ScanPage camera states and cards', () => {
  const desktop = (): void => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: true,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  };

  it('says why the camera is off inside the viewfinder, once, instead of leaving it empty', async () => {
    render(<ScanPage day={DAY} search={{}} />);
    const note = await screen.findByText(/Camera access is off/);
    expect(screen.getAllByText(/Camera access is off/)).toHaveLength(1);
    const viewfinder = screen.getByLabelText('Camera preview').parentElement;
    expect(viewfinder).toContainElement(note);
  });

  it.each([
    ['a phone', false, 2],
    ['a desktop', true, 3],
  ])('puts the unavailable heading at the right level on %s', async (_name, isDesktop, level) => {
    if (isDesktop) desktop();
    setScanClientForTests(fakeClient(false));
    render(<ScanPage day={DAY} search={{}} />);
    expect(
      await screen.findByRole('heading', { name: 'Scanner unavailable', level }),
    ).toBeInTheDocument();
  });

  it('a coupon code gets "Scan again" and "Search foods", never "Create custom food", and search opens the search tab', async () => {
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{ section: 'snacks' }} />);
    await enterManually('9812345678902');
    const card = await screen.findByTestId('scan-card');
    expect(within(card).getByRole('heading', { name: 'Not a food barcode' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Scan again' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Create custom food' })).toBeNull();
    await user.click(within(card).getByRole('button', { name: 'Search foods' }));
    const url = new URL(lastHref(), 'http://localhost');
    expect(url.pathname).toBe(`/food/${DAY}/add`);
    expect(url.searchParams.get('tab')).toBe('search');
    expect(url.searchParams.get('section')).toBe('snacks');
  });

  it('"Look up once" covers a retry of the same code, but another code asks again', async () => {
    const user = userEvent.setup();
    offReply = () => json({}, 503);
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const dialog = await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' });
    await user.click(within(dialog).getByRole('button', { name: 'Look up once' }));
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(offRequests).toHaveLength(2);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Scan again' }));
    await enterManually('011110869562');
    expect(
      await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' }),
    ).toBeInTheDocument();
    expect(offRequests).toHaveLength(2);
  });
});

describe('ScanPage from a form (returnTo)', () => {
  const returnTo = '/food/library/foods/new?name=Oat%20bar&returnTo=%2Ffood%2F2026-12-07';

  it('hands a valid barcode back with no lookup, keeping the form address intact', async () => {
    render(<ScanPage day={DAY} search={{ returnTo }} />);
    await enterManually('011110869562');
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalled();
    });
    const href = lastHref();
    const url = new URL(href, 'http://localhost');
    expect(url.pathname).toBe('/food/library/foods/new');
    expect(url.searchParams.get('barcode')).toBe(GTIN);
    expect(url.searchParams.get('name')).toBe('Oat bar');
    expect(url.searchParams.get('returnTo')).toBe('/food/2026-12-07');
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('shows only "Back to form" for a variable-measure code, and hands a store code straight back', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ScanPage day={DAY} search={{ returnTo }} />);
    await enterManually('00212345000007');
    expect(await screen.findByText('Store barcode')).toBeInTheDocument();
    const card = screen.getByTestId('scan-card');
    expect(
      within(card)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Back to form']);
    await user.click(within(card).getByRole('button', { name: 'Back to form' }));
    expect(new URL(lastHref(), 'http://localhost').searchParams.has('barcode')).toBe(false);
    unmount();
    navigateMock.mockClear();
    render(<ScanPage day={DAY} search={{ returnTo }} />);
    await enterManually('00412345000001');
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalled();
    });
    expect(new URL(lastHref(), 'http://localhost').searchParams.get('barcode')).toBe(
      '00412345000001',
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('closing returns to the form without a barcode', async () => {
    const user = userEvent.setup();
    render(<ScanPage day={DAY} search={{ returnTo }} />);
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    const url = new URL(lastHref(), 'http://localhost');
    expect(url.pathname).toBe('/food/library/foods/new');
    expect(url.searchParams.has('barcode')).toBe(false);
  });
});

describe('hrefWithBarcode', () => {
  it('sets or removes barcode and keeps nested encoded returnTo and fixEntryId', () => {
    const base =
      '/food/library/foods/new?returnTo=%2Ffood%2F2026-12-07%2Fadd%3Fq%3Doats&fixEntryId=e1';
    const withCode = new URL(hrefWithBarcode(base, GTIN), 'http://localhost');
    expect(withCode.searchParams.get('barcode')).toBe(GTIN);
    expect(withCode.searchParams.get('returnTo')).toBe('/food/2026-12-07/add?q=oats');
    expect(withCode.searchParams.get('fixEntryId')).toBe('e1');
    expect(hrefWithBarcode(hrefWithBarcode(base, GTIN), null)).toContain('fixEntryId=e1');
    expect(hrefWithBarcode(hrefWithBarcode(base, GTIN), null)).not.toContain('barcode');
  });
});

describe('ScanPage with a hand-edited returnTo', () => {
  it.each(['//evil.example', 'https://evil.example', '/food/\\evil'])(
    'ignores %s and opens the serving picker as usual',
    async (returnTo) => {
      shard = 'hit';
      render(<ScanPage day={DAY} search={parseScanFoodSearch({ returnTo })} />);
      await enterManually('011110869562');
      expect(await screen.findByTestId('scan-result')).toBeInTheDocument();
      expect(navigateMock).not.toHaveBeenCalled();
    },
  );
});

describe('ScanPage UX audit fixes (Q3-2-5, Q3-2-13)', () => {
  it('does not show "wasn\'t found" heading on offline or server failures, and does not outrank "Look up once" in consent (Q3-2-5)', async () => {
    setSettings((value) => ({ ...value, privacy: { ...value.privacy, offLookups: 'allow' } }));
    offReply = () => new Response('down', { status: 503 });
    const first = render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const card = await screen.findByTestId('scan-card');
    expect(within(card).queryByRole('heading', { name: /wasn't found/i })).not.toBeInTheDocument();
    expect(
      within(card).getByRole('heading', { name: /Couldn't reach Open Food Facts/i }),
    ).toBeInTheDocument();
    first.unmount();

    offReply = () => {
      throw new TypeError('Failed to fetch');
    };
    const second = render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const offlineCard = await screen.findByTestId('scan-card');
    expect(
      within(offlineCard).queryByRole('heading', { name: /wasn't found/i }),
    ).not.toBeInTheDocument();
    expect(
      within(offlineCard).getByRole('heading', { name: /You're offline/i }),
    ).toBeInTheDocument();
    second.unmount();

    // Consent dialog: "Look up once" is primary and "Always allow" is not primary.
    setSettings((value) => ({ ...value, privacy: { ...value.privacy, offLookups: 'ask' } }));
    render(<ScanPage day={DAY} search={{}} />);
    await enterManually('011110869562');
    const dialog = await screen.findByTestId('off-consent');
    const once = within(dialog).getByRole('button', { name: 'Look up once' });
    const always = within(dialog).getByRole('button', { name: 'Always allow' });
    expect(once.className).toContain('bg-accent');
    expect(always.className).not.toContain('bg-accent');
  });

  it('wraps the scan page heading instead of truncating it at 200% text (Q3-2-13)', () => {
    render(<ScanPage day={DAY} search={{}} />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Scan barcode' });
    expect(heading.className).not.toMatch(/\btruncate\b/);
  });
});
