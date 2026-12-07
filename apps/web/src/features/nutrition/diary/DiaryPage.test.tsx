import type React from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiaryEntry, NutritionSnapshot, WaterLog } from '@castiron/core/schema';
import {
  defaultSettings,
  defaultTargets,
  putMany,
  useByDay,
  useDayTargets,
  useNutritionDaily,
  useSettings,
  useTargets,
  type SettingsValue,
} from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { pushToast } from '@/ui/Toast';
import { useLocation } from '@tanstack/react-router';
import { emitDiaryCommand } from '../commandChannel';
import { entryInput } from '../data';
import { useMediaQuery } from '../useMediaQuery';
import {
  DIARY_ERROR_TEXT,
  DIARY_ERROR_TITLE,
  DiaryErrorBoundary,
  DiaryPage,
  DiaryRoute,
} from './DiaryPage';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());

/** The `href` of the last `navigate({ href })` call, or an empty string. */
function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useLocation: vi.fn(() => ({ pathname: `/food/${todayDay()}` })),
  Outlet: () => <div data-testid="outlet">Add food pane</div>,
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
const YESTERDAY = addDays(DAY, -1);

let settings: SettingsValue;
let entries: DiaryEntry[] | undefined;
let yesterdayEntries: DiaryEntry[];
let water: WaterLog[];

function snapshot(name: string, kcal: number, protein: number): NutritionSnapshot {
  return {
    foodKey: `usda:${name}`,
    source: 'usda',
    name,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: kcal, proteinG: protein } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: kcal, proteinG: protein },
  };
}

function entry(
  id: string,
  name: string,
  sectionIndex: number,
  kcal = 100,
  day: string = DAY,
): DiaryEntry {
  const sectionId = settings.diary.sections[sectionIndex]?.id ?? null;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const input = entryInput(
    snapshot(name, kcal, 10),
    { day, sectionId, loggedAt: new Date(y, m - 1, d, 8 + sectionIndex * 4, 0).getTime() },
    id,
  );
  return {
    ...input,
    v: 1,
    hlc: 'h',
    fieldHlc: {},
    deleted: false,
    updatedAt: 1,
  };
}

async function expectAccessible(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    // jsdom has no layout, so colours can't be computed here; the Playwright axe suites check contrast.
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((v) => v.id)).toEqual([]);
}

beforeEach(() => {
  settings = defaultSettings();
  entries = [];
  yesterdayEntries = [];
  water = [];
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(useTargets).mockImplementation(() => defaultTargets());
  vi.mocked(useDayTargets).mockReturnValue(null);
  vi.mocked(useNutritionDaily).mockReturnValue({
    value: [],
  } as unknown as ReturnType<typeof useNutritionDaily>);
  vi.mocked(useByDay).mockImplementation((table: string, day: string) => {
    if (table === 'waterLogs') return water;
    return day === YESTERDAY ? yesterdayEntries : entries;
  });
  navigateMock.mockClear();
  vi.mocked(putMany).mockClear();
  vi.mocked(pushToast).mockClear();
});

afterEach(() => {
  cleanup();
});

describe('nutrition/DiaryPage', () => {
  it('shows the empty day with add, quick add and copy-yesterday actions', async () => {
    yesterdayEntries = [entry('y1', 'Oats', 0, 300, YESTERDAY)];
    const user = userEvent.setup();
    const { container } = render(<DiaryPage day={DAY} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Food diary,');
    expect(screen.getByText('Nothing logged yet today')).toBeInTheDocument();
    await expectAccessible(container);

    await user.click(screen.getByRole('button', { name: 'Add food' }));
    expect(lastHref()).toMatch(new RegExp(`^/food/${DAY}/add\\?section=`));
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    expect(lastHref()).toContain('tab=quick');

    await user.click(screen.getByRole('button', { name: 'Copy all of yesterday' }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(putMany).mock.calls[0]?.[0]).toHaveLength(1);
  });

  it('says so when yesterday had nothing to copy', async () => {
    const user = userEvent.setup();
    render(<DiaryPage day={DAY} />);
    act(() => {
      emitDiaryCommand('copyYesterday');
    });
    await waitFor(() => {
      expect(pushToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Nothing was logged the day before.' }),
      );
    });
    expect(putMany).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'More actions for this day' }));
    expect(await screen.findByRole('menuitem', { name: 'Copy all of yesterday' })).toBeVisible();
  });

  it('shows a loading state before the day is read', () => {
    entries = undefined;
    render(<DiaryPage day={DAY} />);
    expect(screen.getByRole('status', { name: 'Loading this day' })).toBeInTheDocument();
  });

  it('groups entries by section with totals and stays accessible with many entries', async () => {
    entries = Array.from({ length: 40 }, (_, index) =>
      entry(`e${String(index)}`, `Food ${String(index)}`, index % 4, 50),
    );
    const { container } = render(<DiaryPage day={DAY} />);
    for (const section of settings.diary.sections) {
      expect(
        screen.getByRole('heading', { level: 2, name: new RegExp(section.name) }),
      ).toHaveTextContent('500');
    }
    expect(screen.getAllByRole('button', { name: /^Edit / })).toHaveLength(40);
    expect(container.textContent).toContain('2,000');
    await expectAccessible(container);
  });

  it('hides every energy number in numbers-light mode', () => {
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    entries = [entry('e1', 'Rice', 1, 200)];
    const { container } = render(<DiaryPage day={DAY} />);
    expect(container.textContent).not.toMatch(/kcal|kJ|cal\b/);
  });

  it('shows the timeline when the URL overrides the view, and the command toggles it', () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    render(<DiaryPage day={DAY} modeOverride="timeline" />);
    expect(screen.getByRole('heading', { level: 2, name: /By time/ })).toBeInTheDocument();
    act(() => {
      emitDiaryCommand('toggleMode');
    });
    expect(navigateMock).toHaveBeenLastCalledWith({ href: `/food/${DAY}?mode=sections` });
  });

  it('selects entries and shows the bulk bar', async () => {
    entries = [entry('e1', 'Rice', 1, 200), entry('e2', 'Beans', 1, 150)];
    const user = userEvent.setup();
    render(<DiaryPage day={DAY} />);
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('button', { name: /^Select Rice/ }));
    const bar = screen.getByRole('region', { name: 'Selected foods' });
    expect(within(bar).getByText('1 selected')).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Save as meal' })).toBeEnabled();
    await user.click(within(bar).getByRole('button', { name: 'Clear selection' }));
    expect(screen.queryByRole('region', { name: 'Selected foods' })).not.toBeInTheDocument();
  });

  it('opens an entry, deletes it and offers Undo', async () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    const user = userEvent.setup();
    render(<DiaryPage day={DAY} />);
    await user.click(screen.getByRole('button', { name: /^Edit Rice/ }));
    const sheet = await screen.findByTestId('entry-sheet');
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(pushToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'undo' }));
  });

  it('opens the micronutrients sheet', async () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    const user = userEvent.setup();
    render(<DiaryPage day={DAY} />);
    await user.click(screen.getByRole('button', { name: 'Micros' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('nutrition/DiaryErrorBoundary', () => {
  it('contains a render fault and retries', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    function Flaky() {
      if (fail) throw new Error('boom');
      return <p>Recovered</p>;
    }
    const user = userEvent.setup();
    render(
      <DiaryErrorBoundary>
        <Flaky />
      </DiaryErrorBoundary>,
    );
    expect(screen.getByText(DIARY_ERROR_TITLE)).toBeInTheDocument();
    expect(screen.getByText(DIARY_ERROR_TEXT)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(screen.getByText('Recovered')).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('nutrition/DiaryRoute', () => {
  it('renders only the diary on its own path', () => {
    render(<DiaryRoute />);
    expect(screen.getByTestId('diary-page')).toBeInTheDocument();
    expect(screen.queryByTestId('outlet')).not.toBeInTheDocument();
  });

  it('shows the child in place of the diary on iPhone and beside it on desktop', () => {
    vi.mocked(useLocation).mockReturnValue({ pathname: `/food/${DAY}/add` } as ReturnType<
      typeof useLocation
    >);
    const { unmount } = render(<DiaryRoute />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.queryByTestId('diary-page')).not.toBeInTheDocument();
    unmount();

    vi.mocked(useMediaQuery).mockReturnValue(true);
    render(<DiaryRoute />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByTestId('diary-page')).toBeInTheDocument();
  });
});
