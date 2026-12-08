import type React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiaryEntry, NutritionSnapshot } from '@castiron/core/schema';
import {
  defaultSettings,
  defaultTargets,
  useByDay,
  useDayTargets,
  useNutritionDaily,
  useSettings,
  useTargets,
} from '@/db';
import { todayDay } from '@/lib/dates';
import { entryInput } from '../data';
import { LIBRARY_COPY } from '../library/copy';
import { DiaryPage } from './DiaryPage';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useMatches: ({ select }: { readonly select: (matches: unknown[]) => unknown }) => select([]),
  Outlet: () => <div data-testid="outlet" />,
  Link: ({ to, children }: { readonly to: string; readonly children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  useTargets: vi.fn(),
  useDayTargets: vi.fn(),
  useByDay: vi.fn(),
  useNutritionDaily: vi.fn(),
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve()),
  upsertByKey: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
}));

vi.mock('../useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMediaQuery: vi.fn(() => false),
}));

const DAY = todayDay();
let entries: DiaryEntry[];

/** A logged barcode food measured in ml whose gram basis gives a density of 1.5 g/ml. */
function flaggedEntry(foodKey: string, checkLabel: boolean): DiaryEntry {
  const snap: NutritionSnapshot = {
    foodKey,
    source: 'off',
    name: 'Syrup',
    brand: 'Maker',
    qty: 100,
    unit: 'ml',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 300, proteinG: 1 } },
    resolvedQty: 150,
    portions: [],
    totals: { energyKcal: 450, proteinG: 1.5 },
  };
  const input = entryInput(
    snap,
    { day: DAY, sectionId: null, loggedAt: Date.now(), flags: { checkLabel } },
    'e1',
  );
  return { ...input, v: 1, hlc: 'h', fieldHlc: {}, deleted: false, updatedAt: 1 };
}

beforeEach(() => {
  entries = [];
  navigateMock.mockClear();
  vi.mocked(useSettings).mockImplementation(() => defaultSettings());
  vi.mocked(useTargets).mockImplementation(() => defaultTargets());
  vi.mocked(useDayTargets).mockReturnValue(null);
  vi.mocked(useNutritionDaily).mockImplementation(
    (from: string) =>
      ({
        value: [{ day: from, entryCount: entries.length, nutrients: {} }],
        status: 'ready',
      }) as unknown as ReturnType<typeof useNutritionDaily>,
  );
  vi.mocked(useByDay).mockImplementation((table: string) => (table === 'waterLogs' ? [] : entries));
});

afterEach(cleanup);

async function openSheet(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: /^Edit Syrup/u }));
  return screen.findByTestId('entry-sheet');
}

/** The prefill the Fix button hands to the creator, and the href it navigates to. */
function fixCall(): { readonly href: URL; readonly prefill: Record<string, unknown> } {
  const call = navigateMock.mock.calls.at(-1)?.[0] as {
    href: string;
    state: { prefillCustomFood: Record<string, unknown> };
  };
  return { href: new URL(call.href, 'http://app.test'), prefill: call.state.prefillCustomFood };
}

describe('Check the label on a diary entry', () => {
  it('keeps the barcode and the density when the entry of an Open Food Facts product is fixed', async () => {
    entries = [flaggedEntry('off:4006381333931', true)];
    render(<DiaryPage day={DAY} />);
    const sheet = await openSheet();
    expect(within(sheet).getByText(LIBRARY_COPY.checkLabelBanner)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    const { href, prefill } = fixCall();
    expect(href.pathname).toBe('/food/library/foods/new');
    expect(href.searchParams.get('barcode')).toBe('04006381333931');
    expect(href.searchParams.get('fixEntryId')).toBe('e1');
    expect(href.searchParams.get('returnTo')).toBe(`/food/${DAY}`);
    expect(prefill).toMatchObject({ name: 'Syrup', barcode: '04006381333931', gPerMl: 1.5 });
  });

  it('keeps the GTIN-14 of a USDA Branded entry', async () => {
    entries = [flaggedEntry('upc:00036000291452', true)];
    render(<DiaryPage day={DAY} />);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    expect(fixCall().href.searchParams.get('barcode')).toBe('00036000291452');
  });

  it('sends no barcode for a food without one', async () => {
    entries = [flaggedEntry('usda:170000', true)];
    render(<DiaryPage day={DAY} />);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    const { href, prefill } = fixCall();
    expect(href.searchParams.has('barcode')).toBe(false);
    expect(prefill['barcode']).toBeNull();
  });

  it('shows neither the notice nor the Fix button when the entry is not flagged', async () => {
    entries = [flaggedEntry('off:4006381333931', false)];
    render(<DiaryPage day={DAY} />);
    const sheet = await openSheet();
    expect(within(sheet).queryByText(LIBRARY_COPY.checkLabelBanner)).toBeNull();
    expect(within(sheet).queryByRole('button', { name: LIBRARY_COPY.checkLabelFix })).toBeNull();
  });

  it('disables Fix for a read-only entry from a newer app version', async () => {
    entries = [{ ...flaggedEntry('off:4006381333931', true), v: 2 }];
    render(<DiaryPage day={DAY} />);
    const sheet = await openSheet();
    expect(within(sheet).getByText(LIBRARY_COPY.checkLabelBanner)).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: LIBRARY_COPY.checkLabelFix })).toBeDisabled();
  });
});
