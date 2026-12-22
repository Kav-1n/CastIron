import { act, cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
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
import { deleteDatabase, ensureMeta, getSettings, getTargets, listAll, openDb, put } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { formatEnergy } from '@/lib/format';
import { removeDeviceSessionData } from '@/lib/storage';
import { clearDraft, emptyDraft, readDraft, writeDraft } from './draft';
import { finishOnboarding, planOnboarding } from './finish';
import * as loading from './load';
import { onboardingSteps } from './slots';
import { visibleSteps } from './stepList';

const install = vi.hoisted(() => ({
  iosSafari: false,
  standalone: false,
  canPrompt: false,
  prompt: vi.fn(),
}));
vi.mock('@/lib/install', () => ({
  isIosSafari: () => install.iosSafari,
  isStandalone: () => install.standalone,
  useInstallPrompt: () => ({ canPrompt: install.canPrompt, prompt: install.prompt }),
}));

const { WelcomePage } = await import('./WelcomePage');
const { OnboardingPage } = await import('./OnboardingPage');

async function renderAt(
  path: string,
): Promise<{ history: ReturnType<typeof createMemoryHistory> }> {
  const root = createRootRoute({ component: Outlet });
  const history = createMemoryHistory({ initialEntries: [path] });
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/welcome', component: WelcomePage }),
    createRoute({
      getParentRoute: () => root,
      path: '/onboarding/$step',
      component: OnboardingPage,
    }),
    createRoute({ getParentRoute: () => root, path: '/today', component: () => <h1>Today</h1> }),
    createRoute({
      getParentRoute: () => root,
      path: '/account/signin',
      component: () => <h1>Sign in</h1>,
    }),
  ];
  const router = createRouter({ routeTree: root.addChildren(routes), history });
  render(<RouterProvider router={router} />);
  await router.load();
  return { history };
}

async function expectNoAxe(): Promise<void> {
  // `region` (no landmarks without the shell) and `role-img-alt` (react-aria's live announcer leaves an empty
  // role=img in its log region) are artifacts of rendering a page outside the app; Playwright runs full axe.
  const results = await axe.run(document.body, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
      'role-img-alt': { enabled: false },
    },
  });
  expect(
    results.violations.map(
      (violation) =>
        `${violation.id} ${violation.nodes.map((node) => node.html.slice(0, 120)).join(' | ')}`,
    ),
  ).toEqual([]);
}

beforeEach(async () => {
  install.iosSafari = false;
  install.standalone = false;
  install.canPrompt = false;
  install.prompt.mockReset();
  window.sessionStorage.clear();
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  cleanup();
  clearDraft();
  await deleteDatabase();
});

// These component tests drive real forms and IndexedDB; give them room when the machine is loaded.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

describe('WelcomePage', () => {
  it('shows the promise and the three ways in, and passes axe', async () => {
    await renderAt('/welcome');
    expect(await screen.findByRole('heading', { level: 1, name: 'Castiron' })).toBeInTheDocument();
    expect(
      screen.getByText('Strength training and nutrition, calm and yours.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Works offline, no account')).toBeInTheDocument();
    expect(screen.getByText('Free forever, zero ads')).toBeInTheDocument();
    expect(screen.getByText('Optional E2E encrypted sync')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get started' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'I already have an account' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Skip setup and go straight to app' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install Castiron' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'How to install' })).toBeNull();
    await expectNoAxe();
  });

  it('goes to the first step and to sign-in', async () => {
    const user = userEvent.setup();
    const { history } = await renderAt('/welcome');
    await user.click(await screen.findByRole('button', { name: 'I already have an account' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/account/signin');
    });
  });

  it('starts setup at the units step', async () => {
    const user = userEvent.setup();
    const { history } = await renderAt('/welcome');
    await user.click(await screen.findByRole('button', { name: 'Get started' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/units');
    });
  });

  it('skipping writes the completion once and opens Today', async () => {
    const user = userEvent.setup();
    const { history } = await renderAt('/welcome');
    await user.click(
      await screen.findByRole('button', { name: 'Skip setup and go straight to app' }),
    );
    await waitFor(() => {
      expect(history.location.pathname).toBe('/today');
    });
    const settings = await getSettings();
    expect(settings.onboardingCompletedAt).not.toBeNull();
  });

  it('skipping clears a half-finished draft', async () => {
    writeDraft({ ...emptyDraft('en-US'), focus: 'strength', goal: 'gain' });
    expect(readDraft()).not.toBeNull();
    const user = userEvent.setup();
    const { history } = await renderAt('/welcome');
    await user.click(
      await screen.findByRole('button', { name: 'Skip setup and go straight to app' }),
    );
    await waitFor(() => {
      expect(history.location.pathname).toBe('/today');
    });
    expect(readDraft()).toBeNull();
  });

  it('shows the Home Screen tip with the steps on iOS Safari outside the installed app', async () => {
    install.iosSafari = true;
    const user = userEvent.setup();
    await renderAt('/welcome');
    expect(
      await screen.findByText(
        "Add to Home Screen to keep your data safe from Safari's 7-day cleanup.",
      ),
    ).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'How to install' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Choose Add to Home Screen/)).toBeInTheDocument();
    await expectNoAxe();
  });

  it('hides the tip once the app is installed', async () => {
    install.iosSafari = true;
    install.standalone = true;
    await renderAt('/welcome');
    await screen.findByRole('heading', { name: 'Castiron' });
    expect(screen.queryByText(/7-day cleanup/)).toBeNull();
  });

  it('offers Install Castiron only when the browser can prompt', async () => {
    install.canPrompt = true;
    const user = userEvent.setup();
    await renderAt('/welcome');
    await user.click(await screen.findByRole('button', { name: 'Install Castiron' }));
    expect(install.prompt).toHaveBeenCalledTimes(1);
  });
});

describe('OnboardingPage', () => {
  it('walks units → focus → skip profile → program (Not now) → summary, then finishes with one settings write', async () => {
    const user = userEvent.setup();
    const { history } = await renderAt('/onboarding/units');

    const units = await screen.findByRole('heading', { level: 1, name: 'Units' });
    await waitFor(() => {
      expect(units).toHaveFocus();
    });
    expect(screen.getByRole('progressbar', { name: 'Step 1 of 6' })).toBeInTheDocument();
    await expectNoAxe();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your focus' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Step 2 of 6' })).toBeInTheDocument();
    await expectNoAxe();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'About you' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    // Skipping About you skips the goal and lands on the starter program step.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/onboarding/program');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your starting targets' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/onboarding/summary');
    expect(screen.queryByTestId('onboarding-slot-summary')).toBeNull();

    const finish = await screen.findByRole('button', { name: 'Start using Castiron' });
    await waitFor(() => {
      expect(finish).toBeEnabled();
    });
    await user.click(finish);
    await waitFor(() => {
      expect(history.location.pathname).toBe('/today');
    });
    const settings = await getSettings();
    expect(settings.onboardingCompletedAt).not.toBeNull();
    expect((await getTargets()).mode).toBe('off');
  });

  it('keeps the draft across a remount', async () => {
    const user = userEvent.setup();
    await renderAt('/onboarding/focus');
    await user.click(await screen.findByRole('radio', { name: /^Strength training/ }));
    cleanup();
    await renderAt('/onboarding/focus');
    expect(await screen.findByRole('radio', { name: /^Strength training/ })).toBeChecked();
  });

  it('(WIPE-EPOCH) removing the device data starts setup over and never writes the old draft back', async () => {
    const user = userEvent.setup();
    const empty = emptyDraft();
    writeDraft({
      ...empty,
      focus: 'strength',
      profile: { ...empty.profile, heightCm: 181, weightKg: 93.4 },
    });
    const { history } = await renderAt('/onboarding/focus');
    expect(await screen.findByRole('radio', { name: /^Strength training/ })).toBeChecked();

    // "Sign out, remove data" (here it runs in this tab; another tab's runs the same owners).
    act(() => {
      removeDeviceSessionData();
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Units' })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/onboarding/units');
    expect(screen.getByRole('progressbar', { name: 'Step 1 of 6' })).toBeInTheDocument();
    expect(readDraft()).toBeNull();

    // Moving on writes nothing; the first answer writes only what follows the removal.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const strength = await screen.findByRole('radio', { name: /^Strength training/ });
    expect(strength).not.toBeChecked();
    expect(readDraft()).toBeNull();
    await user.click(screen.getByRole('radio', { name: /^Nutrition tracking/ }));
    await waitFor(() => {
      expect(readDraft()?.focus).toBe('nutrition');
    });
    expect(readDraft()?.profile).toEqual(empty.profile);
  });

  it('remounts the flow on a second wipe and forgets the intervening answer', async () => {
    const user = userEvent.setup();
    await renderAt('/onboarding/focus');
    await screen.findByRole('heading', { name: 'Your focus' });
    act(() => {
      removeDeviceSessionData();
    });
    await screen.findByRole('heading', { name: 'Units' });
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('radio', { name: /^Strength training/ }));
    expect(readDraft()?.focus).toBe('strength');
    act(() => {
      removeDeviceSessionData();
    });
    await screen.findByRole('heading', { name: 'Units' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('radio', { name: /^Strength training/ })).not.toBeChecked();
    expect(readDraft()).toBeNull();
  });

  it('ignores a pre-wipe load that resolves after the reset', async () => {
    const pending = Promise.withResolvers<loading.LoadedOnboarding>();
    const old = await loading.loadOnboarding();
    const spy = vi.spyOn(loading, 'loadOnboarding').mockReturnValueOnce(pending.promise);
    try {
      await renderAt('/onboarding/focus');
      await waitFor(() => {
        expect(spy).toHaveBeenCalled();
      });
      act(() => {
        removeDeviceSessionData();
      });
      await screen.findByRole('heading', { name: 'Units' });
      await act(async () => {
        pending.resolve({ ...old, draft: { ...old.draft, focus: 'strength' } });
        await pending.promise;
      });
      expect(readDraft()).toBeNull();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByRole('radio', { name: /^Strength training/ })).not.toBeChecked();
    } finally {
      spy.mockRestore();
    }
  });

  it('the Numbers-light checkbox is part of the focus step', async () => {
    const user = userEvent.setup();
    await renderAt('/onboarding/focus');
    const box = await screen.findByRole('checkbox', { name: /Numbers-light mode/ });
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(box).toBeChecked();
  });

  it('Back returns to the previous step', async () => {
    const user = userEvent.setup();
    const { history } = await renderAt('/onboarding/focus');
    await user.click(await screen.findByRole('button', { name: 'Back' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/units');
    });
  });

  it('blocks Next on About you until the required answers are valid', async () => {
    await renderAt('/onboarding/profile');
    const heading = await screen.findByRole('heading', { level: 1, name: 'About you' });
    expect(heading).toBeInTheDocument();
    const form = heading.closest('form');
    expect(form).not.toBeNull();
    expect(within(form as HTMLElement).getByRole('button', { name: 'Next' })).toBeDisabled();
    await expectNoAxe();
  });

  it('(K120) keeps the default Activity level description on the profile step', async () => {
    await renderAt('/onboarding/profile');
    const group = await screen.findByRole('radiogroup', { name: 'Activity level' });
    expect(group).toHaveAccessibleDescription(
      'Includes your normal daily movement and planned workouts.',
    );
  });

  it('the goal step opens with the goal choices', async () => {
    await renderAt('/onboarding/goal');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your goal' })).toBeInTheDocument();
    await expectNoAxe();
  });

  it('visibleSteps omits program when no slot is registered or when focus is nutrition', () => {
    expect(visibleSteps([])).toEqual(['units', 'focus', 'profile', 'goal', 'summary']);
    expect(visibleSteps(onboardingSteps, 'both')).toEqual([
      'units',
      'focus',
      'profile',
      'goal',
      'program',
      'summary',
    ]);
    expect(visibleSteps(onboardingSteps, 'nutrition')).toEqual([
      'units',
      'focus',
      'profile',
      'goal',
      'summary',
    ]);
  });

  it('redirects /onboarding/program to summary when focus is nutrition', async () => {
    writeDraft({
      ...emptyDraft('en-US'),
      focus: 'nutrition',
      slots: { program: { decision: 'use', templateId: 'fullBody3' } },
    });
    const { history } = await renderAt('/onboarding/program');
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/summary');
    });
    expect(screen.queryByTestId('onboarding-slot-summary')).toBeNull();
  });

  it('program step shows Use this program and Not now (no Next), updates slot value, and Skip clears it', async () => {
    const user = userEvent.setup();
    const { history } = await renderAt('/onboarding/program');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use this program' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();

    // Primary action: Use this program -> summary displays starter program line.
    await user.click(screen.getByRole('button', { name: 'Use this program' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/summary');
    });
    expect(await screen.findByTestId('onboarding-slot-summary')).toHaveTextContent(
      /Starter program:/,
    );
    expect((readDraft()?.slots['program'] as { decision?: string } | undefined)?.decision).toBe(
      'use',
    );

    // Go back and click Not now -> summary hides starter program line, decision becomes notNow.
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/program');
    });
    await user.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/summary');
    });
    expect(screen.queryByTestId('onboarding-slot-summary')).toBeNull();
    expect((readDraft()?.slots['program'] as { decision?: string } | undefined)?.decision).toBe(
      'notNow',
    );

    // Go back and click top-bar Skip -> clears slots.program completely.
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/program');
    });
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/onboarding/summary');
    });
    expect(readDraft()?.slots['program']).toBeUndefined();
  });

  it('finishOnboarding drops stale program slot when focus is nutrition, and commits gym + program when focus includes strength', async () => {
    // 1. Stale slots.program left over before switching focus to nutrition -> dropped at finish.
    await finishOnboarding({
      ...emptyDraft('en-US'),
      focus: 'nutrition',
      skippedProfile: true,
      skippedGoal: true,
      slots: {
        program: {
          experience: 'beginner',
          daysPerWeek: 3,
          presetId: 'bodyweight',
          equipment: [],
          apparatus: [],
          templateId: 'fullBody3',
          decision: 'use',
        },
      },
    });
    expect((await getSettings()).gyms.list[0]?.name).not.toBe('Bodyweight');
    expect(await listAll('programs')).toHaveLength(0);
    expect(await listAll('routines')).toHaveLength(0);

    // 2. Focus 'both' + Bodyweight Use this program -> writes gym + program + 3 routines in one putMany.
    await finishOnboarding({
      ...emptyDraft('en-US'),
      focus: 'both',
      skippedProfile: true,
      skippedGoal: true,
      slots: {
        program: {
          experience: 'beginner',
          daysPerWeek: 3,
          presetId: 'bodyweight',
          equipment: [],
          apparatus: [],
          templateId: 'fullBody3',
          decision: 'use',
        },
      },
    });
    expect((await getSettings()).gyms.list[0]?.name).toBe('Bodyweight');
    expect((await getSettings()).gyms.list[0]?.equipment).toEqual([]);
    const programs = await listAll('programs');
    expect(programs).toHaveLength(1);
    expect(programs[0]?.templateId).toBe('fullBody3');
    expect(await listAll('routines')).toHaveLength(3);
  });

  it('finishOnboarding passes draft units to slot commit even when Units was skipped (en-US lb draft + 5/3/1)', async () => {
    // Settings in IndexedDB still have default kg (Units step was skipped without calling saveUnits).
    expect((await getSettings()).units.mass).toBe('kg');
    const lbDraft = emptyDraft('en-US');
    expect(lbDraft.units.mass).toBe('lb');

    await finishOnboarding({
      ...lbDraft,
      focus: 'strength',
      skippedProfile: true,
      skippedGoal: true,
      slots: {
        program: {
          experience: 'experienced',
          daysPerWeek: 4,
          presetId: 'fullGym',
          equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'kettlebell', 'band'],
          apparatus: ['bench', 'rack', 'pullupBar'],
          templateId: '531',
          decision: 'use',
        },
      },
    });

    expect((await getSettings()).units.mass).toBe('lb');
    const programs = await listAll('programs');
    const prog531 = programs.find((p) => p.templateId === '531');
    expect(prog531).toBeDefined();
    const tms = (
      prog531?.schemeState as
        { trainingMaxes?: Record<string, { value: number; unit: string }> } | undefined
    )?.trainingMaxes;
    expect(tms?.['squat']).toEqual({ value: 185, unit: 'lb' });
    expect(tms?.['bench']).toEqual({ value: 135, unit: 'lb' });
    expect(tms?.['deadlift']).toEqual({ value: 225, unit: 'lb' });
    expect(tms?.['ohp']).toEqual({ value: 95, unit: 'lb' });
  });

  it('(Q3-4-9) shows TARGETS_OFF_NOTICE rather than "Check your details above" when /onboarding/summary opens with an empty profile', async () => {
    await renderAt('/onboarding/summary');
    expect(
      await screen.findByText('Targets are off for now — you can set them anytime in Targets.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Check your details above/i)).toBeNull();
  });

  it('(Q3-4-13) shows only one primary button on /onboarding/program', async () => {
    await renderAt('/onboarding/program');
    await screen.findByRole('heading', { level: 1, name: 'Pick a starter program' });
    await screen.findByText('Full Body 3-day');
    const primaryAction = screen.getByRole('button', { name: 'Use this program' });
    const selectedTemplate = screen.getByRole('button', { name: 'Selected' });
    expect(primaryAction.className.split(/\s+/)).toContain('bg-accent');
    expect(selectedTemplate.className.split(/\s+/)).not.toContain('bg-accent');
    for (const selectBtn of screen.getAllByRole('button', { name: 'Select' })) {
      expect(selectBtn.className.split(/\s+/)).not.toContain('bg-accent');
    }
  });

  it('(Q3-4-14) offers optional Goal weight (BMI >= 18.5), Macro preset, and live kcal preview on /onboarding/goal', async () => {
    const user = userEvent.setup();
    writeDraft({
      ...emptyDraft('en-GB'),
      profile: {
        ...emptyDraft('en-GB').profile,
        equationSex: 'female',
        birthYear: 1994,
        birthMonth: 3,
        heightCm: 168,
        weightKg: 70,
        activityPal: 1.55,
      },
      goal: 'lose',
      ratePctPerWeek: 0.5,
    });
    await renderAt('/onboarding/goal');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your goal' })).toBeInTheDocument();

    // Live kg/wk and estimated daily kcal preview
    expect(await screen.findByText(/About .* a week.*kcal/i)).toBeInTheDocument();

    // Macro preset selector
    const highProtein = screen.getByRole('radio', { name: /^High protein/ });
    expect(highProtein).toBeInTheDocument();
    await user.click(highProtein);
    expect(highProtein).toBeChecked();

    // Optional Goal weight with BMI >= 18.5 validation
    const goalWeight = screen.getByLabelText(/Goal weight/i);
    await user.type(goalWeight, '40');
    expect(await screen.findByText(/BMI 18\.5/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.clear(goalWeight);
    await user.type(goalWeight, '62');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    });
  });

  it('(Q3-4-19) formats /onboarding/units example cleanly in Imperial (176.4 lb, 5 ft 10 in) and Metric (80.0 kg, 178 cm)', async () => {
    const user = userEvent.setup();
    writeDraft(emptyDraft('en-US'));
    await renderAt('/onboarding/units');
    expect(await screen.findByTestId('units-example')).toHaveTextContent(
      /176\.4 lb · 5 ft 10 in · 2,200 kcal · 8 fl oz/,
    );
    await user.click(screen.getByRole('radio', { name: /^Metric/ }));
    expect(screen.getByTestId('units-example')).toHaveTextContent(
      /80\.0 kg · 178 cm · 2,200 kcal · 250 ml/,
    );
  });

  it('(Q3-4-22) shows brief 1-line descriptions on /onboarding/focus options', async () => {
    await renderAt('/onboarding/focus');
    await screen.findByRole('heading', { level: 1, name: 'Your focus' });
    expect(screen.getByText(/starter program/i)).toBeInTheDocument();
    expect(screen.getByText(/skips the program step/i)).toBeInTheDocument();
  });

  it('(m1) GoalStep kcal preview uses seeded weigh-in and intake history to match planOnboarding', async () => {
    const today = todayDay();
    const draft = {
      ...emptyDraft('en-GB'),
      profile: {
        ...emptyDraft('en-GB').profile,
        equationSex: 'male' as const,
        birthYear: 1990,
        birthMonth: 6,
        heightCm: 180,
        weightKg: 82,
        activityPal: 1.55,
      },
      goal: 'lose' as const,
      ratePctPerWeek: 0.5,
    };
    await finishOnboarding(draft);

    // Seed 21 days of flat weight at 1,800 kcal/day intake so adaptive TDEE (~1,800) diverges sharply from formula (~2,700).
    for (let offset = -20; offset <= 0; offset += 1) {
      const day = addDays(today, offset);
      await put('bodyMetrics', {
        id: crypto.randomUUID(),
        kind: 'weight',
        day,
        loggedAt: Date.parse(`${day}T07:00:00Z`),
        measure: { value: 82, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      } as never);
      await put('diaryEntries', {
        id: crypto.randomUUID(),
        foodKey: null,
        source: 'quick',
        name: 'Quick add',
        brand: null,
        qty: 1,
        unit: 'serving',
        portionLabel: null,
        per: null,
        resolvedQty: null,
        portions: [],
        totals: { energyKcal: 1800 },
        day,
        loggedAt: Date.parse(`${day}T12:00:00Z`),
        meal: 'lunch',
      } as never);
    }

    const expectedPlan = await planOnboarding(draft, today);
    expect(expectedPlan.proposal?.status).toBe('ok');
    if (expectedPlan.proposal?.status !== 'ok') throw new Error('expected ok proposal');
    const expectedText = `about ${formatEnergy(expectedPlan.proposal.targets.energyKcal, 'kcal')}/day`;

    writeDraft(draft);
    await renderAt('/onboarding/goal');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your goal' })).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByText(new RegExp(expectedText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
      ).toBeInTheDocument();
    });
  });
});
