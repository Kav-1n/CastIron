import type { Page, Route } from '@playwright/test';
import { expect, test } from './support/test';

/**
 * FIX-ONBOARDING-FOOTER (round 2):
 * - F2 (a): advancing via Next into a lazy step keeps the current step on screen with Next pending
 *   until the chunk loads (no skeleton, Back still works, failed chunks land on StepChunkBoundary).
 * - F2 (b) & F3: reloading or deep-linking into a lazy step disables all footer actions (including
 *   "Use this program" and "Not now") while the skeleton shows, so no press straddles the commit
 *   and unseen programs are never committed.
 * - N2: covers summary's "Working out your targets" and the initial "Loading setup" state.
 */

test.use({ serviceWorkers: 'block' });

const VALID_DRAFT = {
  units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' },
  focus: 'both',
  numbersLight: false,
  profile: {
    equationSex: 'female',
    birthYear: 1994,
    birthMonth: 3,
    heightCm: 168,
    weightKg: 70,
    activityPal: 1.55,
    lifeStage: 'none',
    confirmedHeightCm: null,
    confirmedWeightKg: null,
  },
  goal: 'maintain',
  ratePctPerWeek: 0,
  goalWeightKg: null,
  macroPreset: 'balanced',
  skippedProfile: false,
  skippedGoal: false,
  slots: {},
};

async function seedDraft(page: Page): Promise<void> {
  await page.addInitScript((draft) => {
    if (!window.sessionStorage.getItem('castiron.onboarding.draft')) {
      // Match the tab and device epochs so boot accepts this draft as current.
      window.localStorage.setItem('castiron.dataEpoch', 'e2e-epoch');
      window.sessionStorage.setItem('castiron.dataEpoch.tab', 'e2e-epoch');
      window.sessionStorage.setItem('castiron.onboarding.draft', JSON.stringify(draft));
    }
  }, VALID_DRAFT);
}

async function holdChunk(page: Page, pattern: RegExp): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route: Route) => {
    await gate;
    await route.continue();
  });
  return release;
}

test.describe('onboarding footer loading states (F2, F3, N2)', () => {
  test('Next from step 4 stays on step 4 with Next pending while Program loads, then Not now works', async ({
    page,
  }) => {
    await seedDraft(page);
    const release = await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/goal');
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();

    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    await nextBtn.click();

    // Next responds immediately with aria-busy while step 4 remains on screen (no skeleton).
    await expect(nextBtn).toHaveAttribute('aria-busy', 'true');
    await expect(page).toHaveURL(/\/onboarding\/goal$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeEnabled();

    // Release the Program chunk: step 5 renders loaded content right away and Not now works.
    release();
    await expect(page).toHaveURL(/\/onboarding\/program$/, { timeout: 15_000 });
    await expect(page.getByText('Recommended for you')).toBeVisible();
    const notNow = page.getByRole('button', { name: 'Not now', exact: true });
    await expect(notNow).toBeEnabled();
    await notNow.click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
  });

  test('Back stays enabled and navigates to Profile while Next is pending on Program chunk', async ({
    page,
  }) => {
    await seedDraft(page);
    await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/goal');
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();

    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    await nextBtn.click();
    await expect(nextBtn).toHaveAttribute('aria-busy', 'true');

    const backBtn = page.getByRole('button', { name: 'Back', exact: true });
    await expect(backBtn).toBeEnabled();
    await backBtn.click();

    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
  });

  test('reload on /onboarding/program disables footer during skeleton, blocks Use this program, then enables', async ({
    page,
  }) => {
    const release = await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/program');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
    await expect(page.getByText('Recommended for you')).toHaveCount(0);

    const useProgram = page.getByRole('button', { name: 'Use this program', exact: true });
    const notNow = page.getByRole('button', { name: 'Not now', exact: true });
    await expect(useProgram).toBeDisabled();
    await expect(notNow).toBeDisabled();
    // Header Back and Skip remain enabled during the skeleton.
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeEnabled();

    // Even a forced click on Use this program during the skeleton must not commit a program.
    await useProgram.click({ force: true });
    await expect(page).toHaveURL(/\/onboarding\/program$/);
    const draftDuringLoad = await page.evaluate(() => {
      const raw = window.sessionStorage.getItem('castiron.onboarding.draft');
      return raw ? (JSON.parse(raw) as { slots?: Record<string, unknown> }) : null;
    });
    expect(draftDuringLoad?.slots?.['program']).toBeUndefined();

    // Once the chunk arrives, both footer actions enable and work.
    release();
    await expect(page.getByText('Recommended for you')).toBeVisible({ timeout: 15_000 });
    await expect(useProgram).toBeEnabled();
    await expect(notNow).toBeEnabled();
    await notNow.click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
  });

  test('summary disables Start using Castiron while Working out your targets loads, then enables it', async ({
    page,
  }) => {
    await seedDraft(page);
    const release = await holdChunk(page, /\/assets\/kit-[^/]+\.js/);

    await page.goto('/onboarding/summary');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Your starting targets' }),
    ).toBeVisible();
    await expect(page.getByRole('status', { name: 'Working out your targets' })).toBeVisible();
    const finishBtn = page.getByRole('button', { name: 'Start using Castiron', exact: true });
    await expect(finishBtn).toBeDisabled();

    release();
    await expect(page.getByTestId('summary-energy')).toContainText(/kcal/, { timeout: 15_000 });
    await expect(finishBtn).toBeEnabled();
  });

  test('Loading setup shows no footer actions and opens Units once setup reads resolve', async ({
    page,
  }) => {
    // Gate IndexedDB reads after /welcome boots so "Loading setup" stays visible on Get started.
    await page.addInitScript(() => {
      const origGet = Reflect.get<IDBObjectStore, 'get'>(IDBObjectStore.prototype, 'get');
      const pending: (() => void)[] = [];
      let armed = false;
      const win = window as unknown as {
        __armSetupGate?: () => void;
        __releaseSetup?: () => void;
      };
      win.__armSetupGate = () => {
        armed = true;
      };
      win.__releaseSetup = () => {
        armed = false;
        while (pending.length > 0) pending.shift()?.();
      };
      IDBObjectStore.prototype.get = function patchedGet(
        this: IDBObjectStore,
        query: IDBValidKey | IDBKeyRange,
      ) {
        const req = origGet.call(this, query);
        if (!armed) return req;
        let handler: ((this: IDBRequest, ev: Event) => unknown) | null = null;
        let savedEvent: Event | null = null;
        Object.defineProperty(req, 'onsuccess', {
          configurable: true,
          get: () => handler,
          set: (fn: ((this: IDBRequest, ev: Event) => unknown) | null) => {
            handler = fn;
            if (!armed && savedEvent && fn) fn.call(req, savedEvent);
          },
        });
        req.addEventListener('success', (ev) => {
          if (!armed) {
            handler?.call(req, ev);
          } else {
            savedEvent = ev;
            pending.push(() => {
              if (savedEvent) handler?.call(req, savedEvent);
            });
          }
        });
        return req;
      };
    });

    await page.goto('/welcome');
    const getStarted = page.getByRole('button', { name: 'Get started', exact: true });
    await expect(getStarted).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => {
      (window as unknown as { __armSetupGate?: () => void }).__armSetupGate?.();
    });
    await getStarted.click();

    await expect(page.getByRole('status', { name: 'Loading setup' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('form footer')).toHaveCount(0);

    await page.evaluate(() => {
      (window as unknown as { __releaseSetup?: () => void }).__releaseSetup?.();
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
  });

  test('Next from step 4 falls through to step 5 disabled skeleton after pending timeout, and Skip moves on', async ({
    page,
  }) => {
    await page.clock.install();
    await seedDraft(page);
    await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/goal');
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();
    await page.clock.pauseAt(Date.now() + 1_000);

    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    await nextBtn.click();
    await expect(nextBtn).toHaveAttribute('aria-busy', 'true');
    await expect(page).toHaveURL(/\/onboarding\/goal$/);

    // Just before STEP_TRANSITION_TIMEOUT_MS (4 s), step 4 is still pending on screen.
    await page.clock.runFor(3_900);
    await expect(page).toHaveURL(/\/onboarding\/goal$/);

    // Crossing 4 s commits to step 5 with disabled footer actions.
    await page.clock.runFor(200);
    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Use this program', exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Not now', exact: true })).toBeDisabled();

    // Header Skip stays enabled on the skeleton and advances to summary.
    const skipBtn = page.getByRole('button', { name: 'Skip', exact: true });
    await expect(skipBtn).toBeEnabled();
    await skipBtn.click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
  });

  test('header Skip while Next is pending on step 4 moves to step 5 at once with clock paused', async ({
    page,
  }) => {
    await page.clock.install();
    await seedDraft(page);
    await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/goal');
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();

    // Pause the clock after load so the 4 s fallback timer cannot fire; only Skip can commit step 5.
    await page.clock.pauseAt(Date.now() + 1_000);
    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    await nextBtn.click();
    await expect(nextBtn).toHaveAttribute('aria-busy', 'true');

    const skipBtn = page.getByRole('button', { name: 'Skip', exact: true });
    await expect(skipBtn).toBeEnabled();
    await skipBtn.click();

    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Use this program', exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Not now', exact: true })).toBeDisabled();

    // A second tap on Skip leaves the stalled step for summary immediately.
    await skipBtn.click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
  });

  test('header Skip on Profile with Program chunk held shows pending state on Skip (not Next) until timeout', async ({
    page,
  }) => {
    await page.clock.install();
    await seedDraft(page);
    await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading questions' })).toBeHidden({
      timeout: 15_000,
    });
    await page.clock.pauseAt(Date.now() + 1_000);

    const skipBtn = page.getByRole('button', { name: 'Skip', exact: true });
    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    await expect(nextBtn).toBeEnabled();
    await skipBtn.click();

    // Pending state appears on the Skip button that was tapped, never on Next.
    await expect(skipBtn).toHaveAttribute('aria-busy', 'true');
    await expect(nextBtn).not.toHaveAttribute('aria-busy', 'true');
    await expect(nextBtn).toBeDisabled();
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeEnabled();

    // After the 4 s timeout, step 5 skeleton shows with disabled footer and enabled Skip.
    await page.clock.runFor(4_100);
    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
    await expect(skipBtn).not.toHaveAttribute('aria-busy', 'true');
    await expect(skipBtn).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Use this program', exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Not now', exact: true })).toBeDisabled();

    await skipBtn.click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
  });
});

test.describe('onboarding Next forward chunk failure (F2a)', () => {
  test.use({
    allowedConsoleErrors: [
      new RegExp(
        [
          'Failed to load resource',
          'Importing a module script failed',
          'Failed to fetch dynamically imported module',
          'error loading dynamically imported module',
        ].join('|'),
        'i',
      ),
    ],
  });

  test('Next from step 4 advances to step 5 error card when Program chunk aborts (no dead tap)', async ({
    page,
  }) => {
    await seedDraft(page);
    await page.route(/\/assets\/ProgramOnboardingStep-[^/]+\.js/, (route: Route) =>
      route.abort('internetdisconnected'),
    );

    await page.goto('/onboarding/goal');
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();

    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/program$/, { timeout: 20_000 });
    await expect(page.getByText("This step didn't load")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  });
});
