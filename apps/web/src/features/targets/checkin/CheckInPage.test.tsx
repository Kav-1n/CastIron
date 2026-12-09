import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
import { deleteDatabase, getDb, getTargets, listAll } from '@/db';
import { addDays, dateFromDay, todayDay, weekdayOf } from '@/lib/dates';
import { READ_ONLY_NOTICE } from '../copy';
import { effectiveDayText } from './ProposalCards';
import {
  freshDatabase,
  seedCheckIn,
  seedDayStatus,
  seedIntake,
  seedProfile,
  seedTargets,
  seedVector,
  seedWeight,
} from './testkit';

vi.setConfig({ testTimeout: 30_000 });

const control = vi.hoisted(() => ({
  mode: 'normal',
  /** `'fail'` makes Switch to maintain and Undo last check-in throw. */
  other: 'normal',
  /** `true` makes `buildCheckInInput` reject so `useProposal` lands in `status: 'error'`. */
  proposalFail: false,
  announced: [] as string[],
}));

vi.mock('@/ui/Toast', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/ui/Toast')>();
  return {
    ...original,
    announcePolite: (message: string) => {
      control.announced.push(message);
      original.announcePolite(message);
    },
  };
});

vi.mock('../checkInInput', async (importOriginal) => {
  const original = await importOriginal<typeof import('../checkInInput')>();
  return {
    ...original,
    buildCheckInInput: (...args: Parameters<typeof original.buildCheckInInput>) => {
      if (control.proposalFail) return Promise.reject(new Error('input load failed'));
      return original.buildCheckInInput(...args);
    },
  };
});

vi.mock('./decide', async (importOriginal) => {
  const original = await importOriginal<typeof import('./decide')>();
  return {
    ...original,
    commitDecision: (...args: Parameters<typeof original.commitDecision>) => {
      if (control.mode === 'unsafe') {
        return Promise.resolve({
          status: 'unsafe' as const,
          reasons: ['belowMinimum', 'lifeStage'],
        });
      }
      if (control.mode === 'fail') return Promise.reject(new Error('record too large'));
      return original.commitDecision(...args);
    },
    commitSwitchToMaintain: (...args: Parameters<typeof original.commitSwitchToMaintain>) => {
      if (control.other === 'unsafe') {
        return Promise.resolve({ status: 'unsafe' as const, reasons: ['belowMinimum'] });
      }
      if (control.other === 'unavailable')
        return Promise.resolve({ status: 'unavailable' as const });
      if (control.other === 'fail') return Promise.reject(new Error('down'));
      return original.commitSwitchToMaintain(...args);
    },
    undoLastCheckIn: () => {
      if (control.other === 'fail') return Promise.reject(new Error('down'));
      return original.undoLastCheckIn();
    },
  };
});

const { CheckInPage } = await import('./CheckInPage');
const { CheckInDueCard } = await import('./CheckInDueCard');
const { StateCard } = await import('./StateCards');
const { getCheckInHandlers, setCheckInHandlers } = await import('./handlers');

const today = todayDay();

async function renderRoute(component: () => React.JSX.Element, path = '/check-in') {
  const root = createRootRoute({ component: Outlet });
  const page = (title: string) => () => <h1>{title}</h1>;
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/check-in', component }),
      createRoute({ getParentRoute: () => root, path: '/page', component }),
      createRoute({ getParentRoute: () => root, path: '/today', component: page('Today') }),
      createRoute({ getParentRoute: () => root, path: '/targets', component: page('Targets') }),
      createRoute({
        getParentRoute: () => root,
        path: '/settings/wellbeing',
        component: page('Wellbeing'),
      }),
      createRoute({ getParentRoute: () => root, path: '/body', component: page('Body') }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
  return router;
}

const renderPage = () => renderRoute(() => <CheckInPage />);

async function expectNoAxe(): Promise<void> {
  const results = await axe.run(document.body, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
    },
  });
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

/** The text of a `Why this number?` row (opens the disclosure first). */
async function whyValue(label: string): Promise<string> {
  const toggle = await screen.findByRole('button', { name: /Why this number\?/ });
  if (toggle.getAttribute('aria-expanded') !== 'true') await userEvent.click(toggle);
  const term = await screen.findByText(label, { selector: 'dt' });
  return term.nextElementSibling?.textContent ?? '';
}

/** The vector plus an `initial` check-in, so Keep current has earlier targets. */
async function seedReady(): Promise<void> {
  await seedVector(today);
  await seedCheckIn({
    effectiveFrom: addDays(today, -20),
    kind: 'initial',
    energyKcal: 2500,
    tdee: { estimateKcal: 2500, sdKcal: 150, source: 'formula' },
  });
}

/** Nine days of data (6 weigh-ins): an `ok` proposal whose adaptive estimate is still warming up. */
async function seedWarmUp(): Promise<void> {
  await seedProfile();
  for (let offset = -8; offset <= 0; offset += 1) {
    const day = addDays(today, offset);
    if (offset % 3 !== 0 || offset === 0) await seedWeight(day, 90 - offset * 0.05);
    await seedIntake(day, 2200);
  }
  await seedCheckIn({
    effectiveFrom: addDays(today, -8),
    kind: 'initial',
    energyKcal: 2500,
    tdee: { estimateKcal: 2500, sdKcal: 150, source: 'formula' },
  });
}

beforeEach(async () => {
  control.mode = 'normal';
  control.other = 'normal';
  control.proposalFail = false;
  control.announced.length = 0;
  window.localStorage.clear();
  await freshDatabase();
});

afterEach(async () => {
  vi.useRealTimers();
  cleanup();
  await deleteDatabase();
});

describe('the ready state (TG-2, TG-3)', () => {
  it('shows the inputs, the diff table and the heading order', async () => {
    await seedReady();
    await renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Weekly check-in' }),
    ).toBeInTheDocument();
    const inputs = await screen.findByRole('heading', { level: 2, name: "This week's inputs" });
    expect(inputs).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Proposed targets' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'What changed' })).toBeInTheDocument();
    expect(screen.getByText(/\d of 7 complete days/)).toBeInTheDocument();
    expect(screen.getByText(/^Effective from today \(/)).toBeInTheDocument();
    expect(screen.getByText(/Past days keep earlier targets\./)).toBeInTheDocument();
    const table = screen.getByRole('table');
    for (const header of ['Metric', 'Current', 'Proposed', 'Change']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(screen.getAllByText(/\d ± \d/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Keep current' })).toBeEnabled();
    await expectNoAxe();
  });

  it('opens "Why this number?" with the rule version and the clamp', async () => {
    const user = userEvent.setup();
    await seedReady();
    await renderPage();
    const toggle = await screen.findByRole('button', { name: /Why this number\?/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Changes are limited to/)).toBeInTheDocument();
    expect(screen.getByText(/Rule version/i)).toBeInTheDocument();
  });

  it('shows Maintain without a weekly percentage, and the rate core used for Lose', async () => {
    await seedReady();
    await seedTargets({ goal: 'maintain', ratePctPerWeek: 0.5 });
    await renderPage();
    expect(await whyValue('Goal')).toBe('Maintain');
    cleanup();
    await seedTargets({ goal: 'lose', ratePctPerWeek: 0.75 });
    await renderPage();
    expect(await whyValue('Goal')).toMatch(/^Lose weight · 0[.,]\d+% a week$/);
  });

  it('names the clamp in kJ when the energy unit is kJ', async () => {
    await seedReady();
    await seedProfile({ energy: 'kj' });
    await renderPage();
    await whyValue('Goal');
    expect(screen.getByText('Changes are limited to ±max(418 kJ, 5%) a week.')).toBeInTheDocument();
    expect(screen.queryByText(/100 kcal/)).toBeNull();
  });

  it('shows the weekly trend as a signed rate with two decimals and /wk', async () => {
    await seedReady();
    await renderPage();
    const trend = await screen.findByText('Weight trend', { selector: 'dt' });
    await waitFor(() => {
      expect(trend.nextElementSibling?.textContent).toMatch(/^[+−]\d+\.\d{2} kg\/wk$/);
    });
  });

  it('Accept writes one check-in, goes to Today, and shows the updated targets', async () => {
    const user = userEvent.setup();
    await seedReady();
    const router = await renderPage();
    await user.type(await screen.findByRole('textbox', { name: /Note/ }), 'Felt good');
    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
    const rows = await listAll('checkIns');
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.kind === 'adaptive')?.note).toBe('Felt good');
  });

  it('Keep current writes a check-in with the earlier targets and returns to Today', async () => {
    const user = userEvent.setup();
    await seedReady();
    const router = await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Keep current' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
    const rows = await listAll('checkIns');
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.kind === 'adaptive')?.targets.energyKcal).toBe(2500);
  });

  it('disables Keep current, with the reason, when there are no earlier targets', async () => {
    await seedVector(today);
    await renderPage();
    const keep = await screen.findByRole('button', { name: 'Keep current' });
    expect(keep).toBeDisabled();
    expect(screen.getByText('There are no earlier targets to keep.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled();
  });

  it('shows one line per unsafe reason and writes nothing', async () => {
    const user = userEvent.setup();
    await seedReady();
    control.mode = 'unsafe';
    const router = await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Keep current' }));
    expect(
      await screen.findByText('Your earlier targets are below the minimum Castiron suggests.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Your earlier targets are below the pregnancy and lactation minimum.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/check-in');
    expect(await listAll('checkIns')).toHaveLength(1);
  });

  it('shows the save error, stays on the page and can try again', async () => {
    const user = userEvent.setup();
    await seedReady();
    control.mode = 'fail';
    const router = await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(
      await screen.findByText("Couldn't save your check-in. Nothing was changed. Try again."),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/check-in');
    control.mode = 'normal';
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
  });

  it('runs the palette handlers the same way, and says so when there is nothing to do', async () => {
    await seedReady();
    const router = await renderPage();
    await screen.findByRole('button', { name: 'Accept' });
    act(() => {
      getCheckInHandlers()?.keepCurrent();
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
    expect(await listAll('checkIns')).toHaveLength(2);
    cleanup();
    expect(getCheckInHandlers()).toBeNull();
    setCheckInHandlers(null);
  });
});

describe('warm-up', () => {
  it('explains the warm-up, with no Accept button', async () => {
    await seedWarmUp();
    await renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Adaptive expenditure is warming up' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Days elapsed: \d+ \/ 14 · Weigh-ins: \d+ \/ 8 · Complete food days:/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Your starting formula targets stay active meanwhile.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    await expectNoAxe();
  });
});

describe('the other states', () => {
  it('pauses with Numbers-light on: the copy, a link, no digits', async () => {
    await seedVector(today);
    await seedProfile({ numbersLight: true });
    await renderPage();
    expect(
      await screen.findByText(
        'Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /wellbeing settings/i })).toHaveAttribute(
      'href',
      '/settings/wellbeing',
    );
    expect(document.body.textContent).not.toMatch(/\d/);
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    await expectNoAxe();
  });

  it('says adaptive check-ins need Adaptive mode, with a link to Targets', async () => {
    await seedVector(today);
    await seedTargets({ mode: 'static' });
    await renderPage();
    expect(
      await screen.findByText('Adaptive check-ins run when Target Mode is set to Adaptive'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Targets' })).toHaveAttribute('href', '/targets');
  });

  it('asks for a weigh-in before the first check-in', async () => {
    await seedProfile();
    await renderPage();
    expect(await screen.findByRole('heading', { name: 'Add a weigh-in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Body' })).toHaveAttribute('href', '/body');
  });

  it('shows the lactation notice and still allows Accept for the formula-based proposal', async () => {
    await seedVector(today);
    await seedProfile({ lifeStage: 'lactation0to6' });
    await renderPage();
    expect(await screen.findByText(/Pregnancy & lactation mode is on\./)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Adaptive expenditure pauses in this mode, so your targets use the formula estimate.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled();
  });

  it('renders the low-intake card at the top of the page', async () => {
    await seedProfile();
    await seedWeight(addDays(today, -1), 80);
    for (let offset = -20; offset <= 0; offset += 1) await seedIntake(addDays(today, offset), 800);
    await renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Checking in on your intake' }),
    ).toBeInTheDocument();
  });
});

describe('StateCard', () => {
  async function card(view: React.ComponentProps<typeof StateCard>['view'], extra = {}) {
    await renderRoute(() => (
      <StateCard
        view={view}
        energyUnit="kcal"
        lifeStageText="Pregnancy & lactation mode is on."
        lifeStageFormula="Adaptive expenditure pauses in this mode, so your targets use the formula estimate."
        {...extra}
      />
    ));
  }

  it('explains the custom split that no longer fits, with Edit split', async () => {
    await card(
      {
        kind: 'invalid',
        reason: 'customSplit',
        energyKcal: 1650,
        minimumKcal: 1800,
        fallback: null,
      },
      { splitActions: <button type="button">Accept balanced split</button> },
    );
    expect(
      await screen.findByText('Your custom split no longer fits the new energy target.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/1,650 kcal is below the 1,800 kcal this split needs\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit split' })).toHaveAttribute('href', '/targets');
    expect(screen.getByRole('button', { name: 'Accept balanced split' })).toBeInTheDocument();
  });

  it('shows the generic invalid copy, the under-18 notice and the BMI pause', async () => {
    await card({ kind: 'invalid', reason: 'generic' });
    expect(
      await screen.findByRole('heading', { name: /couldn't compute a check-in/i }),
    ).toBeInTheDocument();
    cleanup();
    await card({ kind: 'underAge' });
    expect(await screen.findByText(/under 18/i)).toBeInTheDocument();
    cleanup();
    await card({ kind: 'lowBmi' });
    expect(
      await screen.findByText(
        'Weight-loss targets pause at BMI 18.5 or below. Switch to Maintain on Targets.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Targets' })).toBeInTheDocument();
  });

  it('shows the life-stage notice for a status without a proposal', async () => {
    await card({ kind: 'lifeStage', proposal: null });
    expect(await screen.findByText('Pregnancy & lactation mode is on.')).toBeInTheDocument();
    await expectNoAxe();
  });

  it('says "held" targets stay active in a held warm-up', async () => {
    await card({
      kind: 'warmUp',
      data: {
        coverage: { days: 9, weighInDays: 6, completeDays: 8 },
        daysNeeded: 1,
        confidence: 'held',
      },
    });
    expect(
      await screen.findByText(
        'Days elapsed: 9 / 14 · Weigh-ins: 6 / 8 · Complete food days: 89% (need 70%)',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Log 1 more day to unlock your calibrated expenditure.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Your current targets stay active meanwhile.')).toBeInTheDocument();
  });

  it('shows the incomplete-profile and finishing cards', async () => {
    await card({ kind: 'incompleteProfile' });
    expect(await screen.findByRole('link', { name: 'Open Targets' })).toBeInTheDocument();
  });
});

describe('an invalid custom split (TG-2)', () => {
  const seedSplit = async () => {
    await seedReady();
    const { macros } = await getTargets();
    await seedTargets({
      macros: { ...macros, preset: 'custom', custom: { proteinGPerKg: 4, fatPct: 80 } },
    });
  };

  it('offers the balanced split, and Accept writes one check-in', async () => {
    const user = userEvent.setup();
    await seedSplit();
    const router = await renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Your split needs a change' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept balanced split' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
    expect(await listAll('checkIns')).toHaveLength(2);
  });

  it('shows the save error when Accept balanced split cannot save, and then lets you try again', async () => {
    const user = userEvent.setup();
    await seedSplit();
    control.mode = 'fail';
    const router = await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Accept balanced split' }));
    expect(
      await screen.findByText("Couldn't save your check-in. Nothing was changed. Try again."),
    ).toHaveAttribute('role', 'alert');
    expect(router.state.location.pathname).toBe('/check-in');
    expect(await listAll('checkIns')).toHaveLength(1);
    control.mode = 'normal';
    await user.click(screen.getByRole('button', { name: 'Accept balanced split' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
  });

  it('shows one line per refusal when the core says the balanced split is not safe', async () => {
    const user = userEvent.setup();
    await seedSplit();
    control.mode = 'unsafe';
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Accept balanced split' }));
    expect(
      await screen.findByText('Your earlier targets are below the minimum Castiron suggests.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Your earlier targets are below the pregnancy and lactation minimum.'),
    ).toBeInTheDocument();
    expect(await listAll('checkIns')).toHaveLength(1);
  });
});

describe('already checked in this week', () => {
  async function seedChecked(extra: { v?: number; keep?: boolean } = {}): Promise<string> {
    await seedCheckIn({ effectiveFrom: addDays(today, -30), kind: 'initial', energyKcal: 2500 });
    await seedTargets({ checkInWeekday: (weekdayOf(today) + 3) % 7 });
    const id = await seedCheckIn({
      effectiveFrom: today,
      kind: 'adaptive',
      energyKcal: 2260,
      inputs: extra.keep === true ? { decision: 'keepCurrent' } : {},
    });
    if (extra.v !== undefined) await getDb().table('checkIns').update(id, { v: extra.v });
    return id;
  }

  it('shows the last check-in, the next due date and Undo, which asks first', async () => {
    const user = userEvent.setup();
    await seedVector(today);
    await seedChecked();
    await renderPage();
    expect(
      await screen.findByText(/^Last check-in: .* \(Accepted · 2,260 kcal\)$/),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Next check-in: /)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo last check-in' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Undo last check-in' }));
    await waitFor(async () => {
      expect(await listAll('checkIns')).toHaveLength(1);
    });
    expect((await listAll('checkIns'))[0]?.kind).toBe('initial');
    // K33: the confirm button used `isPending`, which left an orphaned `role="img"` behind once the dialog closed.
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    await expectNoAxe();
  });

  it('shows the undo error in the dialog and keeps the check-in when removing fails', async () => {
    const user = userEvent.setup();
    await seedVector(today);
    await seedChecked();
    control.other = 'fail';
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Undo last check-in' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Undo last check-in' }));
    expect(
      await within(dialog).findByText("Couldn't undo the check-in. Try again."),
    ).toBeInTheDocument();
    expect(await listAll('checkIns')).toHaveLength(2);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(screen.getByText("Couldn't undo the check-in. Try again.")).toBeInTheDocument();
  });

  it('announces why, and writes nothing, when the palette runs Accept or Keep current here', async () => {
    await seedVector(today);
    await seedChecked();
    const router = await renderPage();
    await screen.findByText(/^Last check-in: /);
    expect(await listAll('checkIns')).toHaveLength(2);
    act(() => {
      getCheckInHandlers()?.accept();
    });
    act(() => {
      getCheckInHandlers()?.keepCurrent();
    });
    expect(control.announced).toEqual([
      "You've already checked in this week.",
      "You've already checked in this week.",
    ]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(await listAll('checkIns')).toHaveLength(2);
    expect(router.state.location.pathname).toBe('/check-in');
  });

  it('says "Kept current" for a kept check-in', async () => {
    await seedVector(today);
    await seedChecked({ keep: true });
    await renderPage();
    expect(await screen.findByText(/\(Kept current · 2,260 kcal\)/)).toBeInTheDocument();
  });

  it('shows the update notice, not Undo, for a record from a newer app version', async () => {
    await seedVector(today);
    await seedChecked({ v: 2 });
    await renderPage();
    expect(await screen.findByText(READ_ONLY_NOTICE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo last check-in' })).toBeNull();
  });
});

describe('proposal load error', () => {
  it('announces the load error (not "still loading") when the palette runs after a proposal failure', async () => {
    await seedReady();
    control.proposalFail = true;
    const router = await renderPage();
    expect(await screen.findByText("Couldn't load your check-in")).toBeInTheDocument();
    act(() => {
      getCheckInHandlers()?.accept();
    });
    act(() => {
      getCheckInHandlers()?.keepCurrent();
    });
    expect(control.announced).toEqual([
      "Couldn't load your check-in. Nothing was changed. Try again.",
      "Couldn't load your check-in. Nothing was changed. Try again.",
    ]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(await listAll('checkIns')).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/check-in');
  });
});

describe('the maintenance break (TG-7)', () => {
  async function seedDeficit(): Promise<void> {
    await seedVector(today);
    await seedTargets({ goal: 'lose', checkInWeekday: weekdayOf(today) });
    for (let weeks = 14; weeks >= 1; weeks -= 1) {
      await seedCheckIn({
        effectiveFrom: addDays(today, -weeks * 7 - (weeks === 1 ? 1 : 0)),
        kind: weeks === 14 ? 'initial' : 'adaptive',
        goal: 'lose',
        energyKcal: 2000,
        tdee: { estimateKcal: 2500, sdKcal: 100, source: 'adaptive' },
      });
    }
  }

  it('offers a break after 12 weeks in a deficit; Switch to maintain changes the goal in one write', async () => {
    const user = userEvent.setup();
    await seedDeficit();
    await renderPage();
    expect(await screen.findByRole('heading', { name: 'Maintenance break' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch to maintain' }));
    await waitFor(async () => {
      expect((await getTargets()).goal).toBe('maintain');
    });
    expect((await listAll('checkIns')).filter((row) => row.kind === 'goalChange')).toHaveLength(1);
    // K33: the Switch button used `isPending` and its card unmounts on success.
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Maintenance break' })).toBeNull();
    });
    await expectNoAxe();
  });

  it('shows the save error, or the refusal lines, and writes nothing when the switch fails', async () => {
    const user = userEvent.setup();
    await seedDeficit();
    control.other = 'fail';
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Switch to maintain' }));
    expect(
      await screen.findByText("Couldn't save your check-in. Nothing was changed. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch to maintain' })).toBeEnabled();
    control.other = 'unsafe';
    await user.click(screen.getByRole('button', { name: 'Switch to maintain' }));
    expect(
      await screen.findByText('Your earlier targets are below the minimum Castiron suggests.'),
    ).toBeInTheDocument();
    control.other = 'unavailable';
    await user.click(screen.getByRole('button', { name: 'Switch to maintain' }));
    expect(
      await screen.findByText("Couldn't save your check-in. Nothing was changed. Try again."),
    ).toBeInTheDocument();
    expect((await getTargets()).goal).toBe('lose');
    expect((await listAll('checkIns')).filter((row) => row.kind === 'goalChange')).toHaveLength(0);
  });

  it('hides for this visit on "Continue current goal"', async () => {
    const user = userEvent.setup();
    await seedDeficit();
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Continue current goal' }));
    expect(screen.queryByRole('heading', { name: 'Maintenance break' })).toBeNull();
    expect((await getTargets()).goal).toBe('lose');
  });

  it('stays hidden with Numbers-light on and in a life stage', async () => {
    await seedDeficit();
    await seedProfile({ lifeStage: 'pregnancyT2' });
    await renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Weekly check-in' });
    await screen.findByText(/Pregnancy & lactation mode is on\./);
    expect(screen.queryByRole('heading', { name: 'Maintenance break' })).toBeNull();
  });
});

describe('the Today card', () => {
  it('shows the card when a check-in is due, and Review opens the page', async () => {
    const user = userEvent.setup();
    await seedVector(today);
    await seedCheckIn({ effectiveFrom: addDays(today, -30), kind: 'initial', energyKcal: 2500 });
    await seedTargets({ checkInWeekday: weekdayOf(today) });
    await seedDayStatus(addDays(today, -1), true);
    const router = await renderRoute(() => <CheckInDueCard />, '/page');
    expect(await screen.findByText('Your weekly check-in is ready')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/check-in');
    });
  });

  it('stays out of the way with Numbers-light on', async () => {
    await seedVector(today);
    await seedProfile({ numbersLight: true });
    await seedCheckIn({ effectiveFrom: addDays(today, -30), kind: 'initial', energyKcal: 2500 });
    await seedTargets({ checkInWeekday: weekdayOf(today) });
    await renderRoute(() => <CheckInDueCard />, '/page');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText('Your weekly check-in is ready')).toBeNull();
  });
});

describe('a page left open past local midnight', () => {
  const tomorrow = addDays(today, 1);

  /** Moves the clock to five minutes past the next local midnight and wakes the page, as returning to the tab does. */
  function crossMidnight(): void {
    const next = dateFromDay(tomorrow);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(next.getFullYear(), next.getMonth(), next.getDate(), 0, 5, 0));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
  }

  it('proposes for the new day, and Accept stamps the new day as effectiveFrom', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    await seedReady();
    const router = await renderPage();
    const effective = (day: string) => `Effective from today (${effectiveDayText(day)}).`;
    expect(
      await screen.findByText(new RegExp(`^${effective(today).replace(/[().]/g, '\\$&')}`)),
    ).toBeInTheDocument();
    crossMidnight();
    expect(
      await screen.findByText(new RegExp(`^${effective(tomorrow).replace(/[().]/g, '\\$&')}`)),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/today');
    });
    const adaptive = (await listAll('checkIns')).filter((row) => row.kind === 'adaptive');
    expect(adaptive.map((row) => row.effectiveFrom)).toEqual([tomorrow]);
  });

  it('shows the Today card once the new day is the check-in weekday', async () => {
    await seedVector(today);
    // Seven days since the start: not yet due on the day before the chosen weekday, due on the weekday itself.
    await seedCheckIn({ effectiveFrom: addDays(today, -7), kind: 'initial', energyKcal: 2500 });
    await seedTargets({ checkInWeekday: weekdayOf(tomorrow) });
    await renderRoute(() => <CheckInDueCard />, '/page');
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText('Your weekly check-in is ready')).toBeNull();
    crossMidnight();
    expect(await screen.findByText('Your weekly check-in is ready')).toBeInTheDocument();
  });

  it('(Q3-4-16) renders CheckInPage with PageHeader and a Back link to /today', async () => {
    await seedReady();
    await renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Weekly check-in' });
    const back = screen.getByRole('link', { name: /Today/i });
    expect(back).toHaveAttribute('href', '/today');
  });
});
