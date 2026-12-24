import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDatabase, ensureMeta, getSettings, openDb, put } from '@/db';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { READ_ONLY_NOTICE } from '../copy';
import { addDays, todayDay } from '@/lib/dates';
import { TodayCardReadyContext } from '@/lib/quietLazy';
import { readStorage } from '@/lib/storage';

const nutrition = vi.hoisted((): { kcal: number | null; failed: boolean } => ({
  kcal: 900,
  failed: false,
}));

vi.mock('@/db', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/db')>();
  const dates = await import('@/lib/dates');
  return {
    ...original,
    useNutritionDaily: (from: string, to: string) => {
      if (nutrition.failed) return { value: undefined, status: 'error' };
      const rows = [];
      for (let day = from; day <= to; day = dates.addDays(day, 1)) {
        rows.push({
          day,
          entryCount: nutrition.kcal === null ? 0 : 3,
          energyKcal: nutrition.kcal,
          completeness: { manual: null },
        });
      }
      return { value: rows };
    },
  };
});

const { LowIntakeCard } = await import('./LowIntakeCard');
const { WellbeingSettings } = await import('./WellbeingSettings');
const { LowIntakeCard: LowIntakeTodayCard, TargetsSetupCard } = await import('../TodayCards');

async function renderPage(component: () => React.JSX.Element, path = '/page'): Promise<void> {
  const root = createRootRoute({ component: Outlet });
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/page', component }),
    createRoute({
      getParentRoute: () => root,
      path: '/targets',
      component: () => <h1>Targets</h1>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/onboarding/$step',
      component: () => <h1>Setup</h1>,
    }),
  ];
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
}

async function expectNoAxe(): Promise<void> {
  // `region` and `role-img-alt` are artifacts of rendering outside the app shell (see onboarding/pages.test.tsx).
  const results = await axe.run(document.body, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
      'role-img-alt': { enabled: false },
    },
  });
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

beforeEach(async () => {
  nutrition.kcal = 900;
  window.localStorage.clear();
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  cleanup();
  await deleteDatabase();
});

describe('LowIntakeCard', () => {
  it('tells Today it is done when the totals fail with nothing stored (TODAY-STILL L1)', async () => {
    nutrition.failed = true;
    const report = vi.fn();
    try {
      await renderPage(() => (
        <TodayCardReadyContext.Provider value={report}>
          <LowIntakeTodayCard />
        </TodayCardReadyContext.Provider>
      ));
      await waitFor(() => {
        expect(report).toHaveBeenCalled();
      });
      expect(screen.queryByText('Checking in on your intake')).not.toBeInTheDocument();
    } finally {
      nutrition.failed = false;
    }
  });

  it('shows the user’s own floor, a way to pause numbers, and support resources', async () => {
    const user = userEvent.setup();
    await renderPage(() => <LowIntakeCard />);
    expect(
      await screen.findByRole('heading', { name: 'Checking in on your intake' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/below 1,350 kcal for two weeks/)).toBeInTheDocument();
    // Never another floor, never a judging word.
    expect(document.body.textContent).not.toMatch(/1,200|1,500|failed|bad|too little/i);
    await expectNoAxe();

    const toggle = screen.getByRole('button', { name: 'Support resources' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const links = screen.getAllByRole('link');
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
      expect(link.getAttribute('href')).toMatch(/^https:\/\//);
      expect(link.textContent).not.toMatch(/\d{3}[ -]\d{3,4}/);
    }
    await expectNoAxe();
  });

  it('uses the floor of the equation sex the user chose', async () => {
    await put('settings', {
      ...(await getSettings()),
      profile: { ...(await getSettings()).profile, equationSex: 'female' },
    });
    await renderPage(() => <LowIntakeCard />);
    expect(await screen.findByText(/below 1,200 kcal for two weeks/)).toBeInTheDocument();
  });

  it('is absent when intake is at or above the floor, and when nothing was logged', async () => {
    nutrition.kcal = 2200;
    await renderPage(() => <LowIntakeCard />);
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Checking in on your intake' })).toBeNull();
    });
    cleanup();
    nutrition.kcal = null;
    await renderPage(() => <LowIntakeCard />);
    expect(screen.queryByRole('heading', { name: 'Checking in on your intake' })).toBeNull();
  });

  it('shows no number in Numbers-light and offers no Numbers-light button', async () => {
    await put('settings', { ...(await getSettings()), wellbeing: { numbersLight: true } });
    await renderPage(() => <LowIntakeCard />);
    await screen.findByText(/lower than our general minimum/);
    expect(document.body.textContent).not.toMatch(/\d{3,}|kcal|kJ/);
    expect(screen.queryByRole('button', { name: 'Turn on Numbers-light mode' })).toBeNull();
    await expectNoAxe();
  });

  it('turns Numbers-light on with one settings write', async () => {
    const user = userEvent.setup();
    await renderPage(() => <LowIntakeCard />);
    await user.click(await screen.findByRole('button', { name: 'Turn on Numbers-light mode' }));
    await waitFor(async () => {
      expect((await getSettings()).wellbeing.numbersLight).toBe(true);
    });
  });

  it('Dismiss hides the card for 14 days on this device', async () => {
    const user = userEvent.setup();
    await renderPage(() => <LowIntakeCard />);
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Checking in on your intake' })).toBeNull();
    });
    expect(readStorage('castiron.lowIntake.snoozedUntil')).toBe(addDays(todayDay(), 14));
  });
});

describe('WellbeingSettings', () => {
  it('toggles Numbers-light and links to targets and to setup, and passes axe', async () => {
    const user = userEvent.setup();
    await renderPage(() => <WellbeingSettings />);
    const toggle = await screen.findByRole('switch', { name: /^Numbers-light mode/ });
    expect(toggle).not.toBeChecked();
    expect(screen.getByRole('link', { name: 'Edit targets' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Run setup again' })).toBeInTheDocument();
    await expectNoAxe();
    await user.click(toggle);
    await waitFor(async () => {
      expect((await getSettings()).wellbeing.numbersLight).toBe(true);
    });
    await user.click(toggle);
    await waitFor(async () => {
      expect((await getSettings()).wellbeing.numbersLight).toBe(false);
    });
  });

  it('shows the pregnancy and lactation notice for a chosen stage, without numbers in Numbers-light', async () => {
    const settings = await getSettings();
    await put('settings', {
      ...settings,
      profile: { ...settings.profile, lifeStage: 'pregnancyT2' },
      wellbeing: { numbersLight: true },
    } as never);
    await renderPage(() => <WellbeingSettings />);
    expect(await screen.findByText(/Pregnancy & lactation mode is on/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+\s?(kcal|kJ)/);
  });

  it('shows the stage increment in the user’s energy unit', async () => {
    const settings = await getSettings();
    await put('settings', {
      ...settings,
      profile: { ...settings.profile, lifeStage: 'lactation0to6' },
    } as never);
    await renderPage(() => <WellbeingSettings />);
    expect(await screen.findByText(/IOM stage increments \(\+\d+ kcal/)).toBeInTheDocument();
  });

  it('is read-only for a settings record written by a newer Castiron', async () => {
    const user = userEvent.setup();
    const settings = await getSettings();
    await put('settings', { ...settings, id: SINGLETON_IDS.settings });
    const db = await openDb();
    await db.table('settings').update(SINGLETON_IDS.settings, { v: 2 });

    await renderPage(() => <WellbeingSettings />);
    expect(await screen.findByText(READ_ONLY_NOTICE)).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: /^Numbers-light mode/ });
    expect(toggle).toBeDisabled();
    expect(screen.getByRole('button', { name: /Pregnancy or lactation/ })).toBeDisabled();
    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(
      (
        (await db.table('settings').get(SINGLETON_IDS.settings)) as {
          wellbeing: { numbersLight: boolean };
        }
      ).wellbeing.numbersLight,
    ).toBe(false);
    await expectNoAxe();
  });
});

describe('TargetsSetupCard', () => {
  it('shows after a skipped setup until it is dismissed, then stays hidden on this device', async () => {
    const user = userEvent.setup();
    const settings = await getSettings();
    await put('settings', { ...settings, onboardingCompletedAt: 1_700_000_000_000 });
    await renderPage(() => <TargetsSetupCard />);
    expect(await screen.findByText('Finish setting up targets')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set up targets' })).toBeInTheDocument();
    await expectNoAxe();
    await user.click(screen.getByRole('button', { name: /dismiss/i }));
    await waitFor(() => {
      expect(screen.queryByText('Finish setting up targets')).toBeNull();
    });
    expect(readStorage('castiron.targetsSetup.dismissed')).toBe('1');
  });

  it('is absent before setup finished', async () => {
    await renderPage(() => <TargetsSetupCard />);
    await waitFor(() => {
      expect(screen.queryByText('Finish setting up targets')).toBeNull();
    });
  });

  it('is absent once the profile has an equation sex', async () => {
    const settings = await getSettings();
    await put('settings', {
      ...settings,
      onboardingCompletedAt: 1_700_000_000_000,
      profile: { ...settings.profile, equationSex: 'female' },
    } as never);
    await renderPage(() => <TargetsSetupCard />);
    await waitFor(() => {
      expect(screen.queryByText('Finish setting up targets')).toBeNull();
    });
  });

  it('Set up targets opens the editor', async () => {
    const user = userEvent.setup();
    const settings = await getSettings();
    await put('settings', { ...settings, onboardingCompletedAt: 1_700_000_000_000 });
    await renderPage(() => <TargetsSetupCard />);
    await user.click(await screen.findByRole('button', { name: 'Set up targets' }));
    expect(await screen.findByRole('heading', { name: 'Targets' })).toBeInTheDocument();
  });

  it('(Q3-4-22 & Q3-1-20) groups wellbeing rows in cards, explains Pregnancy or lactation, and drops the trailing period on the Wellbeing subtitle', async () => {
    await renderPage(() => <WellbeingSettings />);
    expect(
      await screen.findByText(/Disables weight-loss targets and adds IOM stage increments/i),
    ).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Wellbeing' });
    expect(group.querySelectorAll('[data-ui="card"]').length).toBeGreaterThanOrEqual(2);
    const { contributions } = await import('../index');
    const section = contributions.settingsSections?.find((s) => s.id === 'wellbeing');
    expect(section?.description?.endsWith('.')).toBe(false);
    await expectNoAxe();
  });
});
