import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, put, useSettings, type SettingsValue } from '@/db';
import { createOffLimiter, setOffLimiterForTests } from './limiter';
import {
  OFF_FAILED_TEXT,
  OFF_SEARCH_LOADING,
  OFF_SEARCH_OFFLINE,
  OFF_WAITING_TEXT,
} from '../scan/copy';
import { OffSearch, type OffSearchContext } from './OffSearch';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = {
      pathname: '/food/2026-12-07/add',
      searchStr: '?tab=search&q=oats',
      state: {},
    };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  put: vi.fn(() => Promise.resolve()),
  putFoodCache: vi.fn(() => Promise.resolve({})),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

const HITS = {
  hits: [
    {
      code: '5010477348630',
      product_name: 'Rolled oat cookies',
      brands: ['xx:Example Bakery'],
      serving_size: '30 g',
      serving_quantity: 30,
      nutrition_data_per: '100g',
      nutriments: {
        'energy-kcal_100g': 452,
        proteins_100g: 6.8,
        carbohydrates_100g: 64,
        fat_100g: 18.4,
      },
    },
    {
      code: '4260031871036',
      product_name: 'Oat drink, barista',
      brands: ['xx:Example Oat Co'],
      nutrition_data_per: '100ml',
      nutriments: {
        'energy-kcal_100g': 59,
        proteins_100g: 1,
        carbohydrates_100g: 6.7,
        fat_100g: 3,
      },
    },
    { code: '0000000000000', product_name: 'No energy', nutriments: {} },
  ],
  count: 3,
};

let settings: SettingsValue;
let requests: string[];
let reply: () => Promise<Response>;

function setOffLookups(value: 'allow' | 'ask' | 'deny'): void {
  settings = {
    ...defaultSettings(),
    privacy: { ...defaultSettings().privacy, offLookups: value },
  };
}

const context: OffSearchContext = {
  where: 'Snacks',
  energyUnit: 'kcal',
  numbersLight: false,
  onOpen: vi.fn(),
  onLog: vi.fn(),
};

function show(query = 'oats'): void {
  render(<OffSearch query={query} fallbackReturnTo="/food/2026-12-07" context={context} />);
}

const pressSearch = async (user: ReturnType<typeof userEvent.setup>, q = 'oats') => {
  await user.click(screen.getByRole('button', { name: `Search Open Food Facts for '${q}'` }));
};

beforeEach(() => {
  setOffLookups('ask');
  requests = [];
  reply = () =>
    Promise.resolve(
      new Response(JSON.stringify(HITS), { headers: { 'content-type': 'application/json' } }),
    );
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(put).mockClear();
  vi.mocked(context.onOpen).mockClear();
  vi.mocked(context.onLog).mockClear();
  setOffLimiterForTests(createOffLimiter({ intervalMs: 0 }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      requests.push(url);
      return reply();
    }),
  );
});

afterEach(() => {
  cleanup();
  setOffLimiterForTests(null);
  vi.unstubAllGlobals();
});

describe('OffSearch', () => {
  it('sends nothing until the button is pressed, then asks before the first request', async () => {
    const user = userEvent.setup();
    show();
    expect(requests).toEqual([]);
    await pressSearch(user);
    const dialog = await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' });
    expect(dialog).toHaveTextContent('your search words and your IP address');
    expect(requests).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: 'Look up once' }));
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
    expect(requests).toHaveLength(1);
    expect(new URL(requests[0] ?? '').searchParams.get('q')).toBe('oats');
    // "Look up once" saves nothing.
    expect(vi.mocked(put)).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        /Product data from Open Food Facts, available under the Open Database License/,
      ),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Open Food Facts results' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    // The search API's brand tag shows without its language prefix.
    expect(list).toHaveTextContent('Example Bakery');
    expect(list).not.toHaveTextContent('xx:');
  });

  it('"Always allow" saves the setting once and searches', async () => {
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Always allow' }));
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
    expect(vi.mocked(put)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(put).mock.calls[0]?.[1]).toMatchObject({ privacy: { offLookups: 'allow' } });
  });

  it('searches with no dialog when lookups are allowed', async () => {
    setOffLookups('allow');
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it('never sends when lookups are denied and points to privacy settings', async () => {
    setOffLookups('deny');
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    expect(
      await screen.findByText('Open Food Facts lookups are off in your privacy settings.'),
    ).toBeInTheDocument();
    expect(requests).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Privacy settings' }));
    expect(navigateMock).toHaveBeenCalledWith({ href: '/settings/privacy' });
  });

  it('says when nothing matched', async () => {
    setOffLookups('allow');
    reply = () => Promise.resolve(new Response(JSON.stringify({ hits: [], count: 0 })));
    const user = userEvent.setup();
    show('zzzz');
    await pressSearch(user, 'zzzz');
    expect(
      await screen.findByText('Open Food Facts has no matches for that name'),
    ).toBeInTheDocument();
  });

  it('shows a calm failure with "Try again" for a server error, and retries', async () => {
    setOffLookups('allow');
    reply = () => Promise.resolve(new Response('{}', { status: 503 }));
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    reply = () => Promise.resolve(new Response(JSON.stringify(HITS)));
    await user.click(retry);
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
    expect(requests).toHaveLength(2);
  });

  it('says it is offline when the request cannot connect', async () => {
    setOffLookups('allow');
    reply = () => Promise.reject(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    expect(
      await screen.findByText('Offline — connect to search Open Food Facts'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('disables the button while the browser is offline', async () => {
    setOffLookups('allow');
    show();
    const button = screen.getByRole('button', { name: "Search Open Food Facts for 'oats'" });
    expect(button).toBeEnabled();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await waitFor(() => {
      expect(button).toBeDisabled();
    });
    expect(screen.getByText('Offline — connect to search Open Food Facts')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('says it will search again in a moment while the shared throttle holds the request back', async () => {
    setOffLookups('allow');
    const limiter = createOffLimiter({ intervalMs: 300 });
    setOffLimiterForTests(limiter);
    await limiter.run(() => Promise.resolve(null));
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    expect(await screen.findByText('Searching again in a moment')).toBeInTheDocument();
    expect(requests).toEqual([]);
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
    expect(requests).toHaveLength(1);
  });

  it('drops the old failure card and disables "Try again" while the retry runs', async () => {
    setOffLookups('allow');
    reply = () => Promise.resolve(new Response('{}', { status: 503 }));
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(OFF_FAILED_TEXT)).toBeInTheDocument();
    let release: (response: Response) => void = () => undefined;
    reply = () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      });
    await user.click(retry);
    // The retry is pending: the old outcome is gone and nothing can be pressed twice.
    expect(await screen.findByText(OFF_SEARCH_LOADING)).toBeInTheDocument();
    expect(screen.queryByText(OFF_FAILED_TEXT)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(
      screen.getByRole('button', { name: "Search Open Food Facts for 'oats'" }),
    ).toBeDisabled();
    await act(async () => {
      release(new Response(JSON.stringify(HITS)));
      await Promise.resolve();
    });
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
    expect(requests).toHaveLength(2);
  });

  it('shows no stale failure card while the throttle holds a retry back', async () => {
    setOffLookups('allow');
    reply = () => Promise.resolve(new Response('{}', { status: 503 }));
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    const limiter = createOffLimiter({ intervalMs: 300 });
    setOffLimiterForTests(limiter);
    await limiter.run(() => Promise.resolve(null));
    reply = () => Promise.resolve(new Response(JSON.stringify(HITS)));
    await user.click(retry);
    expect(await screen.findByText(OFF_WAITING_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(OFF_FAILED_TEXT)).toBeNull();
    expect(await screen.findByText('2 Open Food Facts matches')).toBeInTheDocument();
  });

  it('shows the offline message once when the browser is offline and the request failed', async () => {
    setOffLookups('allow');
    reply = () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      window.dispatchEvent(new Event('offline'));
      return Promise.reject(new TypeError('Failed to fetch'));
    };
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    await waitFor(() => {
      expect(screen.getAllByText(OFF_SEARCH_OFFLINE)).toHaveLength(1);
    });
    // Let the failed request settle, then count again: still one.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getAllByText(OFF_SEARCH_OFFLINE)).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('"Look up once" covers a retry of the same search, but a new search asks again', async () => {
    const user = userEvent.setup();
    reply = () => Promise.resolve(new Response('{}', { status: 503 }));
    const view = render(
      <OffSearch query="oats" fallbackReturnTo="/food/2026-12-07" context={context} />,
    );
    await pressSearch(user);
    const dialog = await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' });
    await user.click(within(dialog).getByRole('button', { name: 'Look up once' }));
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    // The retry went straight out: no second question.
    await waitFor(() => {
      expect(requests).toHaveLength(2);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    // Another search is a new lookup and asks again.
    view.rerender(<OffSearch query="rice" fallbackReturnTo="/food/2026-12-07" context={context} />);
    await pressSearch(user, 'rice');
    expect(
      await screen.findByRole('dialog', { name: 'Look up on Open Food Facts?' }),
    ).toBeInTheDocument();
    expect(requests).toHaveLength(2);
  });

  it('opens and logs a hit through the usual row actions', async () => {
    setOffLookups('allow');
    const user = userEvent.setup();
    show();
    await pressSearch(user);
    const list = await screen.findByRole('list', { name: 'Open Food Facts results' });
    await user.click(within(list).getByRole('button', { name: /^Rolled oat cookies/ }));
    expect(vi.mocked(context.onOpen)).toHaveBeenCalledTimes(1);
    await user.click(within(list).getAllByRole('button', { name: /^Log / })[0] as HTMLElement);
    expect(vi.mocked(context.onLog)).toHaveBeenCalledTimes(1);
  });
});
