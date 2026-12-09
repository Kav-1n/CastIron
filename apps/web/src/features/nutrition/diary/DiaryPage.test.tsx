import type React from 'react';
import { useState } from 'react';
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
import { emitDiaryCommand } from '../commandChannel';
import { entryInput } from '../data';
import { sumNutrient } from '../format';
import { useMediaQuery } from '../useMediaQuery';
import {
  DIARY_ERROR_TEXT,
  DIARY_ERROR_TITLE,
  DiaryErrorBoundary,
  DiaryPage,
  DiaryRoute,
  childLayoutOf,
} from './DiaryPage';
import { MICROS_ERROR_TITLE, MicrosSheet } from './MicrosSheet';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
/** The route matches useMatches sees; a test sets the child under the day. */
const routeMatches = vi.hoisted(() => ({
  current: [] as { fullPath: string; staticData: { foodLayout?: 'pane' | 'modal' } }[],
}));

/** The `href` of the last `navigate({ href })` call, or an empty string. */
function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useLocation: ({
    select,
  }: { readonly select?: (loc: { readonly state: Record<string, unknown> }) => unknown } = {}) => {
    const loc = { state: {} };
    return select ? select(loc) : loc;
  },
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useMatches: ({
    select,
  }: {
    readonly select: (matches: typeof routeMatches.current) => unknown;
  }) => select(routeMatches.current),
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
  useCatalogStatus: vi.fn(() => ({ status: 'ready', release: '2026.10' })),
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

/** What the nutritionDaily derivation gives for one day: sums of every recorded nutrient, by core rules. */
function dayRowOf(day: string, list: readonly DiaryEntry[]) {
  const keys = new Set(list.flatMap((item) => Object.keys(item.totals)));
  return {
    day,
    entryCount: list.length,
    nutrients: Object.fromEntries([...keys].map((key) => [key, sumNutrient(list, key)])),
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
  vi.mocked(useNutritionDaily).mockImplementation(
    (from: string) =>
      ({
        value: [dayRowOf(from, from === YESTERDAY ? yesterdayEntries : (entries ?? []))],
        status: 'ready',
      }) as unknown as ReturnType<typeof useNutritionDaily>,
  );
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

    // The empty state keeps its own actions; the phone header group (NAV-A P1) has the same names.
    const header = screen.getByRole('group', { name: 'Log food' });
    const outsideHeader = (name: string): HTMLElement => {
      const button = screen
        .getAllByRole('button', { name })
        .find((candidate) => !header.contains(candidate));
      if (!button) throw new Error(`No ${name} button outside the header`);
      return button;
    };
    await user.click(outsideHeader('Add food'));
    expect(lastHref()).toMatch(new RegExp(`^/food/${DAY}/add\\?section=`));
    await user.click(outsideHeader('Quick add'));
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
    // Sections show their macros instead of energy (D1 content.md §3.3), and fiber stays in the header.
    expect(screen.getByRole('heading', { level: 2, name: /Lunch/ })).toHaveTextContent('P 10 g');
    expect(screen.getByTestId('macro-summary')).toHaveTextContent(/fiber/);
  });

  it('shows a skeleton in the header until the day totals are derived', () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    vi.mocked(useNutritionDaily).mockReturnValue({
      value: undefined,
      status: 'computing',
    } as unknown as ReturnType<typeof useNutritionDaily>);
    render(<DiaryPage day={DAY} />);
    expect(screen.getByRole('status', { name: "Loading this day's totals" })).toBeInTheDocument();
    // The section still sums its own entries; only the day header waits for the derivation.
    expect(screen.queryByTestId('macro-summary')).not.toBeInTheDocument();
  });

  it('takes the header totals from the day derivation, not the listed entries', () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    vi.mocked(useNutritionDaily).mockReturnValue({
      value: [
        {
          day: DAY,
          entryCount: 1,
          nutrients: { energyKcal: { sum: 1234, known: 1, unknown: 0 } },
        },
      ],
      status: 'ready',
    } as unknown as ReturnType<typeof useNutritionDaily>);
    const { container } = render(<DiaryPage day={DAY} />);
    expect(container.textContent).toContain('1,234');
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

  it('returns focus to main[tabindex=-1] when deleting the last entry removes its section heading', async () => {
    entries = [entry('e1', 'Rice', 0, 200)];
    const user = userEvent.setup();
    const view = render(
      <main id="main-content" tabIndex={-1}>
        <DiaryPage day={DAY} />
      </main>,
    );
    const main = screen.getByRole('main');

    await user.click(screen.getByRole('button', { name: /^Edit Rice/ }));
    const sheet = await screen.findByTestId('entry-sheet');
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });

    // Wait for focusAfterDelete's setTimeout(refocus, 0) while the live query has not yet removed
    // the section, then re-render with entries cleared (unmounting EntryList and its H2).
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 10);
    });
    entries = [];
    view.rerender(
      <main id="main-content" tabIndex={-1}>
        <DiaryPage day={DAY} />
      </main>,
    );

    expect(screen.getByText('Nothing logged yet today')).toBeInTheDocument();
    expect(document.activeElement).toBe(main);
  });

  it('opens the micronutrients sheet with the day sums', async () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    vi.mocked(useNutritionDaily).mockReturnValue({
      value: [
        {
          day: DAY,
          entryCount: 1,
          nutrients: { sodiumMg: { sum: 480, known: 1, unknown: 0 } },
        },
      ],
      status: 'ready',
    } as unknown as ReturnType<typeof useNutritionDaily>);
    const user = userEvent.setup();
    render(<DiaryPage day={DAY} />);
    await user.click(screen.getByRole('button', { name: 'Micronutrients' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('480 mg');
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

describe('nutrition/day derive failures', () => {
  /** False until the test lets the next derive succeed. */
  let deriveOk = false;

  beforeEach(() => {
    deriveOk = false;
    entries = [entry('e1', 'Rice', 1, 200)];
    // Like useDerived: a first derive that fails keeps status 'error' with no value for the life of the component
    // that hit it (it stops retrying); only a new mount derives again.
    vi.mocked(useNutritionDaily).mockImplementation(function useDailyMock(from: string) {
      const [failed] = useState(() => !deriveOk);
      return (failed
        ? { value: undefined, status: 'error', stale: true }
        : {
            value: [
              {
                day: from,
                entryCount: 1,
                nutrients: { sodiumMg: { sum: 480, known: 1, unknown: 0 } },
              },
            ],
            status: 'fresh',
            stale: false,
          }) as unknown as ReturnType<typeof useNutritionDaily>;
    });
  });

  it('shows the diary error instead of a skeleton forever, and Try again derives again', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(
      <DiaryErrorBoundary>
        <DiaryPage day={DAY} />
      </DiaryErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(DIARY_ERROR_TITLE);
    expect(screen.queryByRole('status', { name: "Loading this day's totals" })).toBeNull();
    deriveOk = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('macro-summary')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    spy.mockRestore();
  });

  it('shows an error inside the micronutrients sheet, and Try again derives again', async () => {
    const user = userEvent.setup();
    render(
      <MicrosSheet
        isOpen
        onOpenChange={() => undefined}
        day={DAY}
        dayLabel="Today"
        settings={settings}
        energyTargetKcal={null}
      />,
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(MICROS_ERROR_TITLE);
    expect(within(dialog).queryByRole('status', { name: 'Loading micronutrients' })).toBeNull();
    deriveOk = true;
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(dialog).toHaveTextContent('480 mg');
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });
});

describe('nutrition/DiaryRoute', () => {
  afterEach(() => {
    routeMatches.current = [];
    vi.mocked(useMediaQuery).mockReturnValue(false);
  });

  it('renders only the diary on its own path', () => {
    routeMatches.current = [{ fullPath: '/food/$day', staticData: {} }];
    render(<DiaryRoute />);
    expect(screen.getByTestId('diary-page')).toBeInTheDocument();
    expect(screen.queryByTestId('outlet')).not.toBeInTheDocument();
  });

  it('shows a pane child in place of the diary on iPhone and beside it on desktop', () => {
    routeMatches.current = [
      { fullPath: '/food/$day', staticData: {} },
      { fullPath: '/food/$day/add', staticData: { foodLayout: 'pane' } },
    ];
    const { container, unmount } = render(<DiaryRoute />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.queryByTestId('diary-page')).not.toBeInTheDocument();
    unmount();

    vi.mocked(useMediaQuery).mockReturnValue(true);
    const desktop = render(<DiaryRoute />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByTestId('diary-page')).toBeInTheDocument();
    expect(desktop.container.querySelector('[data-split-pane]')).not.toBeNull();
    expect(container.querySelector('[data-split-pane]')).toBeNull();
  });

  it('renders a modal child over the full-width diary on desktop, without a split pane', () => {
    routeMatches.current = [
      { fullPath: '/food/$day', staticData: {} },
      { fullPath: '/food/$day/scan', staticData: { foodLayout: 'modal' } },
    ];
    vi.mocked(useMediaQuery).mockReturnValue(true);
    const { container } = render(<DiaryRoute />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByTestId('diary-page')).toBeInTheDocument();
    expect(container.querySelector('[data-split-pane]')).toBeNull();
  });

  it('treats a day child without a layout as a pane', () => {
    expect(childLayoutOf([{ fullPath: '/food/$day' }])).toBeNull();
    expect(childLayoutOf([{ fullPath: '/food/$day' }, { fullPath: '/food/$day/new' }])).toBe(
      'pane',
    );
    expect(
      childLayoutOf([{ fullPath: '/food/$day/scan', staticData: { foodLayout: 'modal' } }]),
    ).toBe('modal');
  });

  it('mounts the always-ready Add Food split pane on desktop /food/$day (Q3-2-8)', async () => {
    routeMatches.current = [{ fullPath: '/food/$day', staticData: {} }];
    vi.mocked(useMediaQuery).mockReturnValue(true);
    const { container } = render(<DiaryRoute />);
    expect(screen.getByTestId('diary-page')).toBeInTheDocument();
    expect(container.querySelector('[data-split-pane]')).not.toBeNull();
    expect(await screen.findByTestId('add-food-page')).toBeInTheDocument();
  });
});

describe('DiaryPage UX audit fixes (Q3-2-1, Q3-2-6, Q3-2-10, Q3-2-16, Q3-2-19)', () => {
  it('shows "Food" as the visible heading and unsticks the multi-row header on tight viewports (Q3-2-1)', () => {
    const { container } = render(<DiaryPage day={DAY} />);
    const h1 = screen.getByRole('heading', { level: 1, name: /^Food diary/ });
    // Visible heading is concise "Food" without duplicating the DateStrip date.
    const visibleText = [...h1.childNodes]
      .filter((node) => !(node instanceof HTMLElement && node.classList.contains('sr-only')))
      .map((node) => node.textContent)
      .join('')
      .trim();
    expect(visibleText).toBe('Food');
    const header = container.querySelector('header');
    expect(header?.className).toContain('max-lg:static');
  });

  it('guards WaterPanel while diary totals load and sizes targets-off skeleton compactly (Q3-2-6)', () => {
    entries = [];
    vi.mocked(useNutritionDaily).mockReturnValue({
      value: undefined,
      status: 'computing',
    } as unknown as ReturnType<typeof useNutritionDaily>);
    render(<DiaryPage day={DAY} />);
    expect(screen.queryByRole('button', { name: /Add .* water/i })).not.toBeInTheDocument();
    const skeleton = screen.getByRole('status', { name: "Loading this day's totals" });
    expect(skeleton.className).not.toContain('min-h-[340px]');
  });

  it('uses an unambiguous Remaining/Consumed toggle in MacroSummary (Q3-2-10)', () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    render(<DiaryPage day={DAY} />);
    const summary = screen.getByTestId('macro-summary');
    // Should not display the imperative "Show remaining" while remaining is already active.
    expect(
      within(summary).queryByRole('button', { name: 'Show remaining' }),
    ).not.toBeInTheDocument();
  });

  it('uses accurate past-day copy for WaterPanel and empty days (Q3-2-16)', () => {
    entries = [];
    const yesterday = addDays(DAY, -1);
    render(<DiaryPage day={yesterday} />);
    expect(screen.queryByText(/Water today/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/0 ml today/i)).not.toBeInTheDocument();
    expect(screen.getByText('Nothing logged yesterday')).toBeInTheDocument();
  });

  it('shows inline P · C · F macros on standard diary rows and cards diary panels (Q3-2-19)', () => {
    entries = [entry('e1', 'Rice', 1, 200)];
    const { container } = render(<DiaryPage day={DAY} />);
    const row = screen.getByRole('button', { name: /^Edit Rice/ });
    expect(row).toHaveTextContent(/P 10 g/);
    const nowrapTokens = [...row.querySelectorAll('span.whitespace-nowrap')].map(
      (el) => el.textContent,
    );
    expect(nowrapTokens).toEqual(expect.arrayContaining(['100 g', 'P 10 g', '200 kcal']));
    const lunchHeading = screen.getByRole('heading', { level: 2, name: /^Lunch/ });
    expect(lunchHeading.querySelector('span.whitespace-nowrap')?.textContent).toBe('200 kcal');
    expect(container.querySelectorAll('[data-ui="card"]').length).toBeGreaterThanOrEqual(3);
  });

  it('names each empty-section "Copy yesterday" button with its section (Q3F-2 N9)', () => {
    entries = [entry('e1', 'Oats', 0, 300)];
    render(<DiaryPage day={DAY} />);
    expect(screen.getByRole('button', { name: "Copy yesterday's Lunch" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Copy yesterday's Dinner" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Copy yesterday's Snacks" })).toBeInTheDocument();
  });

  it('supports a custom title on DiaryErrorBoundary for the embedded Add Food pane (Q3F-2 F8)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Boom(): React.ReactNode {
      throw new Error('boom');
    }
    try {
      render(
        <DiaryErrorBoundary title="Couldn't load Add Food">
          <Boom />
        </DiaryErrorBoundary>,
      );
      expect(screen.getByText("Couldn't load Add Food")).toBeInTheDocument();
      expect(screen.queryByText(DIARY_ERROR_TITLE)).not.toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('DiaryPage phone header actions (NAV-A P1)', () => {
  afterEach(() => {
    vi.mocked(useMediaQuery).mockReturnValue(false);
  });

  it('puts Scan, Quick add and Add food in the phone header, each one tap to its flow', async () => {
    entries = [entry('e1', 'Oats', 0, 300)];
    const user = userEvent.setup();
    const { container } = render(<DiaryPage day={DAY} />);
    const header = screen.getByRole('group', { name: 'Log food' });
    expect(container.querySelector('header')?.contains(header)).toBe(true);
    const actions = within(header);
    expect(actions.getAllByRole('button')).toEqual([
      actions.getByRole('button', { name: 'Scan' }),
      actions.getByRole('button', { name: 'Quick add' }),
      actions.getByRole('button', { name: 'Add food' }),
    ]);

    await user.click(actions.getByRole('button', { name: 'Scan' }));
    expect(lastHref()).toMatch(new RegExp(`^/food/${DAY}/scan\\?section=`));
    await user.click(actions.getByRole('button', { name: 'Quick add' }));
    expect(lastHref()).toMatch(new RegExp(`^/food/${DAY}/add\\?section=[^&]+&tab=quick$`));
    await user.click(actions.getByRole('button', { name: 'Add food' }));
    expect(lastHref()).toMatch(new RegExp(`^/food/${DAY}/add\\?section=[^&]+&tab=recent$`));

    // Q3F-2's phone-only Scan and Quick buttons under the summary moved up into the header.
    expect(screen.getAllByRole('button', { name: 'Scan' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Quick$/ })).not.toBeInTheDocument();
    // The per-meal "+" buttons stay.
    expect(screen.getAllByRole('button', { name: /^Add food to / }).length).toBeGreaterThan(0);
    await expectAccessible(container);
  });

  it('leaves the desktop header without the phone actions', () => {
    vi.mocked(useMediaQuery).mockReturnValue(true);
    entries = [entry('e1', 'Oats', 0, 300)];
    render(<DiaryPage day={DAY} />);
    expect(screen.queryByRole('group', { name: 'Log food' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Scan' })).not.toBeInTheDocument();
  });
});
