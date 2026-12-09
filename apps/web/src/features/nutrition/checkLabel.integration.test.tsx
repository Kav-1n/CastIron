/**
 * End-to-end checkLabel integration against the real repositories (fake-indexeddb): logging an implausible food from
 * barcode scan or Open Food Facts search stores `flags.checkLabel: true` on the diary entry, DiaryPage shows the
 * "Check the label" banner and Fix button, and saving the fixed custom food clears `flags.checkLabel` on the entry.
 */
import type React from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeDb,
  defaultSettings,
  deleteDatabase,
  ensureMeta,
  fillBootSnapshot,
  getDb,
  listByDay,
  listCustomFoods,
  put,
  type PutInput,
} from '@/db';
import { todayDay } from '@/lib/dates';
import { AddFoodPage } from './add/AddFoodPage';
import { DiaryPage } from './diary/DiaryPage';
import { LIBRARY_COPY } from './library/copy';
import { FoodEditor } from './library/foods/FoodEditor';
import { offLoggable, type OffFood } from './off/map';
import { ResultSheet } from './scan/ResultSheet';
import type { FoundFood } from './scan/lookup';
import { setSearchClientForTests, type SearchClient } from './search/client';

vi.setConfig({ testTimeout: 30_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted((): { state: Record<string, unknown> } => ({ state: {} }));
const offMatchesMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useMatches: ({ select }: { readonly select: (matches: unknown[]) => unknown }) => select([]),
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = {
      pathname: `/food/${todayDay()}/add`,
      searchStr: '',
      state: routerState.state,
    };
    return options?.select ? options.select(location) : location;
  },
  Outlet: () => <div data-testid="outlet" />,
  Link: ({ to, children }: { readonly to: string; readonly children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
  announceAssertive: vi.fn(),
}));

vi.mock('./useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMediaQuery: vi.fn(() => false),
}));

vi.mock('./off/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  searchOffProducts: (...args: unknown[]) => offMatchesMock(...args) as Promise<unknown>,
}));

const DAY = todayDay();
const GTIN = '04006381333931';

/** An Open Food Facts food whose protein exceeds its weight: `shouldCheckLabel` flags it. */
const FLAGGED_OFF_FOOD: OffFood = {
  name: 'Mystery protein bar',
  brand: 'Maker',
  basis: 'g',
  nutrients: { energyKcal: 400, proteinG: 150, carbsG: 10, fatG: 5 },
  servingSize: 50,
  servingUnit: 'g',
  household: '1 bar',
};

beforeEach(async () => {
  closeDb();
  await deleteDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  const settings = defaultSettings();
  await put('settings', {
    ...settings,
    privacy: { ...settings.privacy, offLookups: 'allow' },
  } as unknown as PutInput<'settings'>);
  // The first render reads settings from the boot snapshot, as in the app after boot(). Without it, a click that
  // lands before useSettings' live query resolves sees the default offLookups 'ask' and opens the consent dialog
  // (batch 6 at load 25-30, P1-review N1).
  await fillBootSnapshot(db);

  const emptySearch: SearchClient = {
    ready: () => Promise.resolve(0),
    search: (query: string) => Promise.resolve({ query, hits: [], total: 0 }),
    matchLines: () => Promise.resolve([]),
    setUsage: () => Promise.resolve(),
    refresh: () => Promise.resolve(true),
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(emptySearch);
  navigateMock.mockReset();
  offMatchesMock.mockReset();
  routerState.state = {};
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
  closeDb();
});

/** Opens the flagged entry in DiaryPage, verifies the banner, clicks Fix, saves a fixed custom food, and verifies the flag clears. */
async function fixFromDiaryAndVerifyCleared(
  user: ReturnType<typeof userEvent.setup>,
): Promise<void> {
  const diary = render(<DiaryPage day={DAY} />);
  const editRow = await screen.findByRole('button', { name: /^Edit Mystery protein bar/u });
  await user.click(editRow);
  const sheet = await screen.findByTestId('entry-sheet');
  expect(within(sheet).getByText(LIBRARY_COPY.checkLabelBanner)).toBeInTheDocument();
  await user.click(within(sheet).getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));

  const navCall = navigateMock.mock.calls.at(-1)?.[0] as {
    href: string;
    state?: { prefillCustomFood?: unknown };
  };
  const fixUrl = new URL(navCall.href, 'http://app.test');
  expect(fixUrl.pathname).toBe('/food/library/foods/new');
  const fixEntryId = fixUrl.searchParams.get('fixEntryId');
  expect(fixEntryId).toBeTruthy();
  diary.unmount();

  routerState.state = navCall.state ?? {};
  const onClose = vi.fn();
  const editor = render(
    <FoodEditor
      id="new"
      search={{
        ...(fixEntryId ? { fixEntryId } : {}),
        ...(fixUrl.searchParams.get('barcode')
          ? { barcode: fixUrl.searchParams.get('barcode') ?? undefined }
          : {}),
        ...(fixUrl.searchParams.get('returnTo')
          ? { returnTo: fixUrl.searchParams.get('returnTo') ?? undefined }
          : {}),
      }}
      onClose={onClose}
    />,
  );

  // Correct the implausible protein value and save as a custom food.
  const proteinBox = screen.getByRole('textbox', { name: /^Protein/u });
  await user.clear(proteinBox);
  await user.type(proteinBox, '20');
  await user.click(screen.getByRole('button', { name: LIBRARY_COPY.save }));
  await waitFor(() => {
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  editor.unmount();

  const customFoods = await listCustomFoods();
  expect(customFoods).toHaveLength(1);
  expect(customFoods[0]?.barcode).toBe(GTIN);

  const afterEntries = await listByDay('diaryEntries', DAY);
  expect(afterEntries).toHaveLength(1);
  expect(afterEntries[0]?.flags.checkLabel).toBe(false);
  expect(afterEntries[0]?.foodKey).toBe(`custom:${customFoods[0]?.id ?? ''}`);

  // Re-open the diary and confirm the banner and Fix button are gone.
  render(<DiaryPage day={DAY} />);
  await user.click(await screen.findByRole('button', { name: /^Edit Mystery protein bar/u }));
  const updatedSheet = await screen.findByTestId('entry-sheet');
  expect(within(updatedSheet).queryByText(LIBRARY_COPY.checkLabelBanner)).toBeNull();
  expect(
    within(updatedSheet).queryByRole('button', { name: LIBRARY_COPY.checkLabelFix }),
  ).toBeNull();
}

describe('checkLabel end-to-end (log -> diary banner -> Fix clears flag)', () => {
  it('sets flags.checkLabel from a scanned ResultSheet, shows the diary banner, and clears it on Fix', async () => {
    const user = userEvent.setup();
    const found: FoundFood = {
      kind: 'found',
      tier: 'off',
      gtin14: GTIN,
      food: offLoggable(GTIN, FLAGGED_OFF_FOOD),
      checkLabel: true,
      discontinued: false,
    };
    const onLogged = vi.fn();
    const scan = render(
      <ResultSheet
        found={found}
        day={DAY}
        section={undefined}
        headingLevel={2}
        fallbackReturnTo={`/food/${DAY}`}
        onLogged={onLogged}
        onCancel={() => undefined}
      />,
    );
    await user.click(screen.getByRole('button', { name: /^Add to /u }));
    await waitFor(() => {
      expect(onLogged).toHaveBeenCalledTimes(1);
    });
    scan.unmount();

    const entries = await listByDay('diaryEntries', DAY);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.flags.checkLabel).toBe(true);

    await fixFromDiaryAndVerifyCleared(user);
  });

  it('sets flags.checkLabel from Open Food Facts search in AddFoodPage, shows the diary banner, and clears it on Fix', async () => {
    const user = userEvent.setup();
    offMatchesMock.mockResolvedValue({
      status: 'ok',
      value: { matches: [{ gtin14: GTIN, food: FLAGGED_OFF_FOOD }] },
    });

    const add = render(<AddFoodPage day={DAY} search={{ q: 'mystery' }} />);
    await user.click(
      await screen.findByRole('button', { name: "Search Open Food Facts for 'mystery'" }),
    );
    const list = await screen.findByRole('list', { name: 'Open Food Facts results' });
    await user.click(within(list).getByRole('button', { name: /^Log /u }));
    await waitFor(async () => {
      expect(await listByDay('diaryEntries', DAY)).toHaveLength(1);
    });
    add.unmount();

    const entries = await listByDay('diaryEntries', DAY);
    expect(entries[0]?.flags.checkLabel).toBe(true);

    await fixFromDiaryAndVerifyCleared(user);
  });
});
