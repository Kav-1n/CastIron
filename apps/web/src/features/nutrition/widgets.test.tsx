import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { Component, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiaryEntry, WaterLog } from '@castiron/core/schema';
import {
  defaultSettings,
  defaultTargets,
  getSettings,
  put,
  putMany,
  upsertByKey,
  useByDay,
  useDayTargets,
  useNutritionDaily,
  useSettings,
  useTargets,
  type SettingsValue,
} from '@/db';
import { todayDay } from '@/lib/dates';
import { announcePolite } from '@/ui/Toast';
import { ErrorState } from '@/ui/Feedback';
import { contributions } from './index';
import { sumNutrient } from './format';
import {
  DiarySettingsSection,
  SECTION_TIME_ERROR,
  moveItem,
  nextStartsAt,
} from './settings/DiarySettingsSection';
import { WaterPanel } from './diary/WaterPanel';
import { NutritionCard } from './today/NutritionCard';
import { WaterCard } from './today/WaterCard';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  Link: ({ to, children }: { readonly to: string; readonly children: ReactNode }) => (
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
  getSettings: vi.fn(),
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve()),
  upsertByKey: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

const DAY = todayDay();
let settings: SettingsValue;
let entries: DiaryEntry[] | undefined;
let water: WaterLog[] | undefined;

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

/** The diary settings of the last settings write. */
function lastDiary(): SettingsValue['diary'] | undefined {
  const calls = vi.mocked(put).mock.calls as unknown as [string, unknown][];
  const value = calls.filter(([table]) => table === 'settings').at(-1)?.[1];
  return (value as SettingsValue | undefined)?.diary;
}

beforeEach(() => {
  settings = defaultSettings();
  entries = [];
  water = [];
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(useTargets).mockImplementation(() => ({ ...defaultTargets(), waterMl: 2000 }));
  vi.mocked(useDayTargets).mockReturnValue(null);
  vi.mocked(useByDay).mockImplementation((table: string) =>
    table === 'waterLogs' ? water : entries,
  );
  vi.mocked(useNutritionDaily).mockImplementation(
    (from: string) =>
      ({
        value:
          entries === undefined
            ? undefined
            : [
                {
                  day: from,
                  entryCount: entries.length,
                  nutrients: {
                    energyKcal: sumNutrient(entries, 'energyKcal'),
                    proteinG: sumNutrient(entries, 'proteinG'),
                  },
                },
              ],
        status: entries === undefined ? 'computing' : 'ready',
      }) as unknown as ReturnType<typeof useNutritionDaily>,
  );
  vi.mocked(getSettings).mockImplementation(() => Promise.resolve(settings));
  navigateMock.mockClear();
  vi.mocked(put).mockClear();
  vi.mocked(putMany).mockClear();
  vi.mocked(upsertByKey).mockClear();
  vi.mocked(announcePolite).mockClear();
});

afterEach(() => {
  cleanup();
});

describe('nutrition/settings helpers', () => {
  it('starts a new section an hour after the latest, capped at 23:00', () => {
    expect(nextStartsAt([{ id: 'a', name: 'A', startsAt: '08:00' }])).toBe('09:00');
    expect(nextStartsAt([{ id: 'a', name: 'A', startsAt: '23:30' }])).toBe('23:00');
    expect(nextStartsAt([])).toBe('01:00');
  });

  it('moves items within range only', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], -1, 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('nutrition/DiarySettingsSection', () => {
  it('saves the view, what is left, and micros', async () => {
    const user = userEvent.setup();
    const { container } = render(<DiarySettingsSection />);
    await expectAccessible(container);

    await user.click(screen.getByRole('radio', { name: 'Timeline' }));
    await waitFor(() => {
      expect(lastDiary()?.mode).toBe('timeline');
    });

    await user.click(screen.getByRole('switch', { name: /Show what's left/ }));
    await waitFor(() => {
      expect(lastDiary()?.showRemaining).toBe(!settings.diary.showRemaining);
    });

    const [firstMicro] = screen.getAllByRole('checkbox');
    if (!firstMicro) throw new Error('no micro checkboxes');
    const writes = vi.mocked(put).mock.calls.length;
    await user.click(firstMicro);
    await waitFor(() => {
      expect(vi.mocked(put).mock.calls.length).toBe(writes + 1);
    });
  });

  it('reorders, removes, adds and renames sections', async () => {
    const user = userEvent.setup();
    render(<DiarySettingsSection />);
    const [first] = settings.diary.sections;
    if (!first) throw new Error('no default sections');
    await user.click(screen.getByRole('button', { name: `Move ${first.name} down` }));
    await waitFor(() => {
      expect(lastDiary()?.sections[1]?.id).toBe(first.id);
    });
    expect(announcePolite).toHaveBeenCalledWith(`${first.name} moved to position 2 of 4`);

    await user.click(screen.getByRole('button', { name: `Remove ${first.name}` }));
    await waitFor(() => {
      expect(lastDiary()?.sections).toHaveLength(3);
    });

    await user.click(screen.getByRole('button', { name: 'Add section' }));
    await waitFor(() => {
      expect(lastDiary()?.sections.at(-1)?.name).toBe('Section 5');
    });

    const [row] = screen.getAllByTestId('diary-section-row');
    if (!row) throw new Error('no section rows');
    const name = within(row).getByRole('textbox', { name: 'Section name' });
    await user.clear(name);
    expect(within(row).getByText('Give the section a name.')).toBeInTheDocument();
    await user.type(name, 'Early');
    await user.tab();
    await waitFor(() => {
      expect(lastDiary()?.sections[0]?.name).toBe('Early');
    });
    const time = within(row).getByRole('textbox', { name: 'Starts at' });
    await user.clear(time);
    await user.type(time, '06:15');
    await user.tab();
    await waitFor(() => {
      expect(lastDiary()?.sections[0]?.startsAt).toBe('06:15');
    });
  });

  it('puts its group headings one level below the Diary title (h2 on iPhone, h3 on desktop)', () => {
    render(<DiarySettingsSection />);
    for (const name of ['View', 'Sections', 'Water presets']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    cleanup();
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: true,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      render(<DiarySettingsSection />);
      for (const name of ['View', 'Sections', 'Water presets']) {
        expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('takes a bare start time from the standard keyboard and shows it as HH:MM', async () => {
    const user = userEvent.setup();
    render(<DiarySettingsSection />);
    const [row] = screen.getAllByTestId('diary-section-row');
    if (!row) throw new Error('no section rows');
    const time = within(row).getByRole('textbox', { name: 'Starts at' });
    expect(time).not.toHaveAttribute('inputmode');
    await user.clear(time);
    await user.type(time, '545');
    await user.tab();
    expect(time).toHaveValue('05:45');
    await waitFor(() => {
      expect(lastDiary()?.sections[0]?.startsAt).toBe('05:45');
    });
    await user.clear(time);
    await user.type(time, '6.5');
    expect(within(row).getByText(SECTION_TIME_ERROR)).toBeInTheDocument();
    const writes = vi.mocked(put).mock.calls.length;
    await user.tab();
    expect(time).toHaveValue('6.5');
    expect(vi.mocked(put).mock.calls.length).toBe(writes);
  });

  it('accepts 12-hour "1:30 p.m." in Starts at without truncating and saves 13:30', async () => {
    const user = userEvent.setup();
    render(<DiarySettingsSection />);
    const [row] = screen.getAllByTestId('diary-section-row');
    if (!row) throw new Error('no section rows');
    const time = within(row).getByRole('textbox', { name: 'Starts at' });
    await user.clear(time);
    await user.type(time, '1:30 p.m.');
    expect(time).toHaveValue('1:30 p.m.');
    await user.tab();
    expect(time).toHaveValue('13:30');
    await waitFor(() => {
      expect(lastDiary()?.sections[0]?.startsAt).toBe('13:30');
    });
  });

  it('adds and removes water presets', async () => {
    const user = userEvent.setup();
    render(<DiarySettingsSection />);
    const preset = screen.getByRole('textbox', { name: /New preset/ });
    await user.type(preset, 'abc');
    await user.click(screen.getByRole('button', { name: 'Add preset' }));
    expect(screen.getByText(/Enter an amount above 0/)).toBeInTheDocument();
    await user.clear(preset);
    await user.type(preset, '500');
    await user.click(screen.getByRole('button', { name: 'Add preset' }));
    await waitFor(() => {
      expect(lastDiary()?.waterPresets).toHaveLength(2);
    });
    await user.click(screen.getByRole('button', { name: /^Remove 250/ }));
    await waitFor(() => {
      expect(lastDiary()?.waterPresets).toHaveLength(0);
    });
  });

  it('explains when there are no presets', () => {
    settings = { ...settings, diary: { ...settings.diary, waterPresets: [] } };
    render(<DiarySettingsSection />);
    expect(screen.getByText(/No presets/)).toBeInTheDocument();
  });
});

describe('nutrition/WaterPanel (NU-5)', () => {
  it('logs a preset and a custom amount, and removes a log', async () => {
    water = [
      {
        id: 'w1',
        day: DAY,
        loggedAt: new Date().getTime(),
        amount: { value: 250, unit: 'ml' },
      } as unknown as WaterLog,
    ];
    const user = userEvent.setup();
    const { container } = render(
      <WaterPanel day={DAY} logs={water} settings={settings} targetMl={2000} />,
    );
    expect(screen.getByRole('meter', { name: 'Water today' })).toBeInTheDocument();
    await expectAccessible(container);

    await user.click(screen.getByRole('button', { name: /^Add 250/ }));
    await waitFor(() => {
      expect(put).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole('button', { name: 'Custom amount' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add water' });
    await user.click(within(dialog).getByRole('button', { name: 'Add water' }));
    expect(within(dialog).getByText(/Enter an amount greater than 0/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Amount (ml)' }), '330');
    await user.click(within(dialog).getByRole('button', { name: 'Add water' }));
    await waitFor(() => {
      expect(put).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^Remove 250/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledWith([{ op: 'remove', table: 'waterLogs', id: 'w1' }]);
    });
  });

  it('shows the total without a target', () => {
    render(<WaterPanel day={DAY} logs={[]} settings={settings} targetMl={null} />);
    expect(screen.getByText(/today$/)).toBeInTheDocument();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
  });
});

describe('nutrition/Today cards', () => {
  it('shows today’s nutrition and opens the diary or Add Food', async () => {
    const user = userEvent.setup();
    const { container } = render(<NutritionCard />);
    expect(screen.getByText('0 kcal logged today')).toBeInTheDocument();
    expect(screen.queryByText(/— kcal/)).not.toBeInTheDocument();
    expect(screen.getByText('Log your first meal to start tracking today')).toBeInTheDocument();
    await expectAccessible(container);
    await user.click(screen.getByRole('button', { name: 'Open diary' }));
    expect(navigateMock).toHaveBeenLastCalledWith({ href: `/food/${DAY}` });
    await user.click(screen.getByRole('button', { name: 'Log food' }));
    expect(navigateMock).toHaveBeenLastCalledWith({ href: `/food/${DAY}/add?tab=recent` });
  });

  it('follows screens/today.md empty states for targets-on and Numbers-light (Q3-1-18)', () => {
    // Targets off + Numbers-light
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    const first = render(<NutritionCard />);
    expect(screen.getByText('0 g protein logged today')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set nutrition targets' })).toBeInTheDocument();
    expect(first.container.textContent).not.toMatch(/kcal|kJ/);
    first.unmount();

    // Targets on + standard mode
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: false } };
    vi.mocked(useDayTargets).mockReturnValue({
      targets: { ...defaultTargets(), energyKcal: 2200, proteinG: 165 },
    } as unknown as ReturnType<typeof useDayTargets>);
    const second = render(<NutritionCard />);
    expect(screen.getByText('0 / 2,200 kcal')).toBeInTheDocument();
    expect(screen.getByText('Log your first meal to start tracking today')).toBeInTheDocument();
    second.unmount();

    // Targets on + Numbers-light
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    const third = render(<NutritionCard />);
    expect(screen.getByText('0 / 165 g')).toBeInTheDocument();
    expect(screen.getByText('Log your first meal to start tracking today')).toBeInTheDocument();
    expect(third.container.textContent).not.toMatch(/kcal|kJ/);
    third.unmount();
  });

  it('offers to set targets when the day has none, and saves the remaining toggle', async () => {
    const user = userEvent.setup();
    render(<NutritionCard />);
    expect(screen.getByRole('link', { name: 'Set nutrition targets' })).toHaveAttribute(
      'href',
      '/targets',
    );
    cleanup();
    vi.mocked(useDayTargets).mockReturnValue({
      targets: { ...defaultTargets(), energyKcal: 2000, proteinG: 120 },
    } as unknown as ReturnType<typeof useDayTargets>);
    render(<NutritionCard />);
    expect(screen.queryByRole('link', { name: 'Set nutrition targets' })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('radio', { name: settings.diary.showRemaining ? 'Consumed' : 'Remaining' }),
    );
    await waitFor(() => {
      expect(lastDiary()?.showRemaining).toBe(!settings.diary.showRemaining);
    });
  });

  it('shows the loading state', () => {
    entries = undefined;
    render(<NutritionCard />);
    expect(screen.getByRole('status', { name: "Loading today's nutrition" })).toBeInTheDocument();
  });

  it('shows the water card', () => {
    render(<WaterCard />);
    expect(screen.getByRole('heading', { level: 2, name: 'Water' })).toBeInTheDocument();
  });

  it('hands a failed first derive to the card boundary, whose Try again derives again', async () => {
    /** Stands in for the shell's CardErrorBoundary (features can't import src/app): Try again remounts the card. */
    class CardBoundary extends Component<{ readonly children: ReactNode }, { failed: boolean }> {
      override state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      override render() {
        return this.state.failed ? (
          <ErrorState
            title="Couldn't load this card"
            onRetry={() => {
              this.setState({ failed: false });
            }}
          />
        ) : (
          this.props.children
        );
      }
    }
    let deriveOk = false;
    // Like useDerived: a first derive that fails keeps status 'error' with no value for the life of the component
    // that hit it; only a new mount derives again.
    vi.mocked(useNutritionDaily).mockImplementation(function useDailyMock(from: string) {
      const [failed] = useState(() => !deriveOk);
      return (failed
        ? { value: undefined, status: 'error', stale: true }
        : {
            value: [{ day: from, entryCount: 0, nutrients: {} }],
            status: 'fresh',
            stale: false,
          }) as unknown as ReturnType<typeof useNutritionDaily>;
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(
      <CardBoundary>
        <NutritionCard />
      </CardBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this card");
    expect(screen.queryByRole('status', { name: "Loading today's nutrition" })).toBeNull();
    deriveOk = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Log your first meal to start tracking today')).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('nutrition contributions', () => {
  it('registers cards, settings and quick actions', async () => {
    expect(contributions.todayCards?.map((card) => card.order)).toEqual([20, 21]);
    expect(contributions.settingsSections?.[0]?.id).toBe('diary');
    const navigate = vi.fn(() => Promise.resolve());
    const actions = contributions.quickActions ?? [];
    const run = async (id: string): Promise<void> => {
      const action = actions.find((candidate) => candidate.id === id);
      if (!action?.run) throw new Error(`no quick action ${id}`);
      await action.run({ navigate });
    };
    await run('nutrition.logFood');
    expect(navigate).toHaveBeenLastCalledWith(`/food/${DAY}/add?tab=recent`);
    await run('nutrition.quickAdd');
    expect(navigate).toHaveBeenLastCalledWith(`/food/${DAY}/add?tab=quick`);
    await run('nutrition.water');
    expect(put).toHaveBeenCalledTimes(1);
    settings = { ...settings, diary: { ...settings.diary, waterPresets: [] } };
    await run('nutrition.water');
    expect(navigate).toHaveBeenLastCalledWith(`/food/${DAY}`);
  });
});
