import { expect, expectNoAxeViolations, test } from '../support/journey';
import { localDay, returningSettings, seedJourney } from '../support/records';
import {
  A11Y_IDS,
  MODAL_AXE_OPTIONS,
  PALETTE_AXE_OPTIONS,
  a11yTimeoutMs,
  applyTheme,
  buildLoadedA11yDataset,
  gotoAndWaitForHeading,
  navigateSpaAndWaitForHeading,
} from './helpers';

/**
 * Q4 Deliverable 7 — Comprehensive axe-core WCAG 2.0–2.2 A/AA + best-practice sweep.
 *
 * Covers every route in `docs/design/ia.md` §2 in empty, loaded, and error states, every primary
 * sheet and dialog open, light + dark themes, `prefers-contrast: more` (both themes), and Chromium
 * `forced-colors: active` with the `components.md` §5.1 `data-ui` contract.
 */

const THEMES = ['light', 'dark'] as const;

async function scanRoutesBothThemes(
  page: Parameters<typeof expectNoAxeViolations>[0],
  routes: readonly string[],
): Promise<void> {
  for (let i = 0; i < routes.length; i += 1) {
    const route = routes[i];
    if (!route) continue;
    await navigateSpaAndWaitForHeading(page, route);
    // Alternate theme order across consecutive routes so each route only flips theme once.
    const order = i % 2 === 0 ? THEMES : (['dark', 'light'] as const);
    for (const theme of order) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }
  }
}

test.describe('Q4 axe sweep — empty states (light & dark)', () => {
  test('onboarding & welcome routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await scanRoutesBothThemes(page, [
      '/welcome',
      '/onboarding/units',
      '/onboarding/focus',
      '/onboarding/profile',
      '/onboarding/goal',
      '/onboarding/program',
      '/onboarding/summary',
    ]);
  });

  test('empty core tabs, food, scan, and ask-ai routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/today',
      `/food/${today}`,
      `/food/${today}/add`,
      `/food/${today}/scan`,
      `/food/${today}/ask-ai`,
    ]);
  });

  test('empty food library routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/food/library/foods',
      '/food/library/foods/new',
      '/food/library/recipes',
      '/food/library/recipes/new',
      '/food/library/meals',
      '/food/library/meals/new',
    ]);
  });

  test('empty train hub, history, and routines routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/train',
      '/train/history',
      '/train/routines',
      '/train/routines/new',
    ]);
  });

  test('empty programs and exercises routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/train/programs',
      '/train/programs/new',
      '/train/exercises',
      '/train/exercises/new',
    ]);
  });

  test('empty progress routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/progress',
      '/progress/strength',
      `/progress/exercise/${A11Y_IDS.exerciseId}`,
      '/progress/volume',
      '/progress/nutrition',
    ]);
  });

  test('empty targets, check-in, body, and more routes pass axe in light and dark', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-webkit',
      'Empty-state axe sweep runs on desktop-chromium and iphone-webkit only (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, ['/targets', '/check-in', '/body', '/body/photos', '/more']);
  });

  test('settings core sections pass axe in light and dark', async ({ page, browserName }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/settings',
      '/settings/general',
      '/settings/diary',
      '/settings/training',
      '/settings/equipment',
      '/settings/wellbeing',
    ]);
  });

  test('settings privacy/storage, data, about, and diagnostics pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/settings/privacy',
      '/settings/storage',
      '/data',
      '/about',
      '/about/licenses',
      '/diagnostics',
    ]);
  });

  test('account overview and auth flows pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/account',
      '/account/signup',
      '/account/signin',
      '/account/recover',
      '/account/passphrase',
    ]);
  });

  test('account kit, sessions, reset, delete, and signout flows pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [
      '/account/kit',
      '/account/sessions',
      '/account/reset',
      '/account/delete',
      '/account/signout',
    ]);
  });
});

test.describe('Q4 axe sweep — loaded states (light & dark)', () => {
  test('loaded Today, Food diary, and Add Food routes pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    await scanRoutesBothThemes(page, [
      '/today',
      `/food/${today}`,
      `/food/${today}?mode=timeline`,
      `/food/${today}/add?tab=recent`,
      `/food/${today}/add?tab=quick`,
    ]);
  });

  test('loaded Food library routes pass axe in light and dark', async ({ page, browserName }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    await scanRoutesBothThemes(page, [
      '/food/library/foods',
      `/food/library/foods/${A11Y_IDS.customFood}`,
      '/food/library/recipes',
      `/food/library/recipes/${A11Y_IDS.recipe}`,
      '/food/library/meals',
      `/food/library/meals/${A11Y_IDS.savedMeal}`,
    ]);
  });

  test('loaded Training hub, active/past logger, and history pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));
    await scanRoutesBothThemes(page, [
      '/train',
      `/train/workout/${A11Y_IDS.activeWorkout}`,
      `/train/workout/${A11Y_IDS.completedWorkout}`,
      '/train/history',
    ]);
  });

  test('loaded routines, programs, and exercises pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    await scanRoutesBothThemes(page, [
      '/train/routines',
      `/train/routines/${A11Y_IDS.routine}`,
      '/train/programs',
      `/train/programs/${A11Y_IDS.program}`,
      '/train/exercises',
      `/train/exercises/${A11Y_IDS.exerciseId}`,
    ]);
  });

  test('loaded Progress, Targets, and Check-in routes pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    await scanRoutesBothThemes(page, [
      '/progress',
      '/progress/strength',
      `/progress/exercise/${A11Y_IDS.exerciseId}`,
      '/progress/volume',
      '/progress/nutrition',
      '/targets',
      '/check-in',
    ]);
  });

  test('loaded Body, Data, and Diagnostics pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    await scanRoutesBothThemes(page, ['/body', '/body/photos', '/data', '/diagnostics']);
  });
});

test.describe('Q4 axe sweep — error states (light & dark)', () => {
  test('not-found routes and form validation errors pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, { settings: [returningSettings()] });

    await scanRoutesBothThemes(page, [
      '/does-not-exist-q4',
      '/settings/unknown-section',
      '/train/exercises/fx:unknown_q4_exercise',
      `/train/routines/${A11Y_IDS.missingId}`,
      '/progress/exercise/fx:unknown_q4_exercise',
    ]);

    // Validation error state: Quick Add submitted empty
    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=quick`);
    await page
      .locator('main')
      .getByRole('button', { name: /^Add\b/i })
      .first()
      .click();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }

    // Validation error state: Sign up submitted with invalid username/passphrase
    await gotoAndWaitForHeading(page, '/account/signup');
    await page
      .getByRole('button', { name: /Continue|Create account/i })
      .first()
      .click();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }

    // Validation error state: Invalid barcode in Scan manual entry
    await gotoAndWaitForHeading(page, `/food/${today}/scan`);
    const barcodeInput = page.getByRole('textbox', { name: /Barcode/i }).first();
    await expect(barcodeInput).toBeVisible({ timeout: 10_000 });
    await barcodeInput.fill('123');
    await page
      .getByRole('button', { name: /Look up|Search/i })
      .first()
      .click();
    const isModal = (await page.locator('[role="dialog"]').count()) > 0;
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, isModal ? MODAL_AXE_OPTIONS : {});
    }
  });

  // Q4-BUG-1 (programs): NAV-D added PageHeader with <h1> to /train/programs/$id not-found state.
  test('Q4-BUG-1: missing program route renders an h1 and passes axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [`/train/programs/${A11Y_IDS.missingId}`]);
  });

  // Q4-BUG-1 (workout): /train/workout/$id ("Workout not found") rendered EmptyState with <h2> and no <h1>
  // when the id did not exist, failing axe `page-has-heading-one`; NAV-B's fix round added that h1 (batch 16).
  test('Q4-BUG-1: missing workout route renders an h1 and passes axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await scanRoutesBothThemes(page, [`/train/workout/${A11Y_IDS.missingId}`]);
  });

  test.describe('lazy card chunk failure error state', () => {
    // Scoped solely to this deliberate chunk-abort test (same narrow pattern as e2e/nutrition-today.spec.ts).
    // Keep as a 1-element array: Playwright treats a 2-element array in `test.use` as a `[value, opts]` tuple.
    const chunkAbortRe = new RegExp(
      [
        '\\/assets\\/NutritionCard-[\\w-]+\\.js',
        'Importing a module script failed',
        'Failed to fetch dynamically imported module',
      ].join('|'),
    );
    test.use({
      serviceWorkers: 'block',
      allowedConsoleErrors: [chunkAbortRe],
    });

    test('card error boundary passes axe in light and dark when a chunk fails', async ({
      page,
      browserName,
    }) => {
      test.setTimeout(a11yTimeoutMs(browserName));
      await seedJourney(page, { settings: [returningSettings()] });
      await page.route('**/assets/NutritionCard-*.js', (route) =>
        route.abort('internetdisconnected'),
      );
      await gotoAndWaitForHeading(page, '/today');
      await expect(page.getByRole('button', { name: /Try again/i }).first()).toBeVisible({
        timeout: 30_000,
      });
      for (const theme of THEMES) {
        await applyTheme(page, theme);
        await expectNoAxeViolations(page);
      }
    });
  });
});

test.describe('Q4 axe sweep — open sheets & dialogs (light & dark)', () => {
  test('global overlays, Today sheets, Diary sheets, and Logger dialogs pass axe in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    // 1. Command Palette & Keyboard Shortcuts dialog on /today
    await gotoAndWaitForHeading(page, '/today');
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('dialog', { name: /Command palette/i })).toBeVisible();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, PALETTE_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Command palette/i })).toBeHidden();

    // 2. Keyboard shortcuts dialog (`?`)
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: /Keyboard shortcuts/i })).toBeVisible();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');

    // 3. Customize Today sheet
    const customizeBtn = page.getByRole('button', { name: /Customize/i }).first();
    await customizeBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');

    // 4. SyncBadge popover
    const syncBtn = page.getByRole('button', { name: /Sync status:/i }).first();
    await syncBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');

    // 5. Diary Micronutrients sheet & Entry Edit sheet
    await gotoAndWaitForHeading(page, `/food/${today}`);
    const microsBtn = page
      .locator('main')
      .getByRole('button', { name: /Micronutrients/i })
      .first();
    await microsBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');

    const entryBtn = page.locator('main').getByRole('button', { name: /oats/i }).first();
    await expect(entryBtn).toBeVisible({ timeout: 10_000 });
    await entryBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');

    // 6. Logger Exercise Picker, Delete confirmation, Finish guard (Q3-3-4), and summary dialog
    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.activeWorkout}`);
    const addExerciseBtn = page.getByRole('button', { name: /^Add exercise$/i }).first();
    await expect(addExerciseBtn).toBeVisible({ timeout: 15_000 });
    await addExerciseBtn.click();
    const exercisePicker = page.getByRole('dialog', { name: /Add exercise/i });
    await expect(exercisePicker).toBeVisible({ timeout: 10_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');
    await expect(exercisePicker).toBeHidden();

    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    const guard = page.getByRole('alertdialog', { name: /^Finish with \d+ sets? undone\?$/ });
    await expect(guard).toBeVisible({ timeout: 15_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await guard.getByRole('button', { name: 'Finish workout' }).click();
    const summary = page.getByRole('dialog', { name: 'Workout complete' });
    await expect(summary).toBeVisible({ timeout: 15_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');
    // Closing Workout complete navigates to /train (WorkoutLoggerPage onOpenChange). A goto started before that
    // navigation lands races it on WebKit, so wait for /train and the closed sheet first.
    await expect(page).toHaveURL(/\/train$/, { timeout: 15_000 });
    await expect(summary).toHaveCount(0);

    // Delete confirmation dialog on completed workout
    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.completedWorkout}`);
    const deleteWorkoutBtn = page.getByRole('button', { name: /Delete workout/i }).first();
    await expect(deleteWorkoutBtn).toBeVisible({ timeout: 15_000 });
    await deleteWorkoutBtn.click();
    const deleteConfirm = page.getByRole('alertdialog', { name: /Delete this workout\?/i });
    await expect(deleteConfirm).toBeVisible({ timeout: 10_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');
  });

  test('readiness, weigh-in, Quick Add, and Add Food Search/Frequent/Mine with results pass axe', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    // 1. Readiness sheet on /today via Start Upper A
    await gotoAndWaitForHeading(page, '/today');
    const startBtn = page
      .locator('main')
      .getByRole('button', { name: /Start Upper A/i })
      .first();
    await expect(startBtn).toBeVisible({ timeout: 15_000 });
    await startBtn.click();
    const readiness = page.getByRole('dialog', { name: /How ready do you feel/i });
    await expect(readiness).toBeVisible({ timeout: 10_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');
    await expect(readiness).toBeHidden();

    // 2. Weigh-in sheet (opened from /today "Log weight" quick action -> /body dialog)
    const logWeightBtn = page.getByRole('button', { name: /Log weight/i }).first();
    await expect(logWeightBtn).toBeVisible({ timeout: 15_000 });
    await logWeightBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // 3. Loaded Quick Add tab (/food/$day/add?tab=quick)
    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=quick`);
    await expect(page.locator('main input[inputmode="decimal"]').first()).toBeVisible({
      timeout: 10_000,
    });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }

    // 4. Add Food Search tab with live results
    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=search`);
    const searchInput = page
      .getByRole('main')
      .getByRole('searchbox', { name: /Search foods/i })
      .first();
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill('oats');
    await expect(
      page.getByRole('tabpanel').first().getByRole('button', { name: /oats/i }).first(),
    ).toBeVisible({ timeout: 15_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }

    // 5. Add Food Frequent tab with loaded results (must show seeded oats row, not empty CTA)
    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=frequent`);
    await expect(
      page.getByRole('tabpanel').first().getByRole('button', { name: /oats/i }).first(),
    ).toBeVisible({ timeout: 15_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }

    // 6. Add Food Mine tab with loaded custom foods / recipes / saved meals (seeded custom food)
    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=mine`);
    await expect(
      page
        .getByRole('tabpanel')
        .first()
        .getByRole('button', { name: /House Protein Shake/i })
        .first(),
    ).toBeVisible({ timeout: 15_000 });
    for (const theme of THEMES) {
      await applyTheme(page, theme);
      await expectNoAxeViolations(page);
    }
  });
});

test.describe('Q4 axe sweep — increased contrast & forced colors', () => {
  test('core tabs pass axe with prefers-contrast: more in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    const coreScreens = [
      '/today',
      `/food/${today}`,
      '/train',
      `/train/workout/${A11Y_IDS.activeWorkout}`,
      '/progress',
    ];

    for (let i = 0; i < coreScreens.length; i += 1) {
      const route = coreScreens[i];
      if (!route) continue;
      await navigateSpaAndWaitForHeading(page, route);
      const order = i % 2 === 0 ? THEMES : (['dark', 'light'] as const);
      for (const theme of order) {
        await applyTheme(page, theme, { contrast: 'more' });
        await expectNoAxeViolations(page);
      }
    }
  });

  test('secondary screens pass axe with prefers-contrast: more in light and dark', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    const secondaryScreens = ['/body', '/targets', '/settings/general', '/account', '/more'];

    for (let i = 0; i < secondaryScreens.length; i += 1) {
      const route = secondaryScreens[i];
      if (!route) continue;
      await navigateSpaAndWaitForHeading(page, route);
      const order = i % 2 === 0 ? THEMES : (['dark', 'light'] as const);
      for (const theme of order) {
        await applyTheme(page, theme, { contrast: 'more' });
        await expectNoAxeViolations(page);
      }
    }
  });

  test('Chromium forced-colors: active passes axe and honours components.md §5.1 data-ui contract', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only (Q4 spec)');
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    const observedHooks = new Set<string>();
    const collectHooks = async () => {
      const found = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-ui]')).map(
          (el) => el.getAttribute('data-ui') ?? '',
        ),
      );
      for (const hook of found) {
        if (hook) observedHooks.add(hook);
      }
    };

    const routes = [
      '/today',
      `/food/${today}`,
      '/train',
      `/train/workout/${A11Y_IDS.activeWorkout}`,
      '/progress',
      '/progress/volume',
      '/body',
      '/settings/general',
    ];

    for (const route of routes) {
      await gotoAndWaitForHeading(page, route);
      await applyTheme(page, 'dark', { forcedColors: 'active' });
      await collectHooks();
      await expectNoAxeViolations(page);

      // Verify forced-colors borders/adjustments actually apply on controls and cards
      const contractCheck = await page.evaluate(() => {
        const card = document.querySelector<HTMLElement>('[data-ui="card"]');
        const control = document.querySelector<HTMLElement>('[data-ui="control"], button');
        return {
          forcedColorsMatch: window.matchMedia('(forced-colors: active)').matches,
          cardBorderWidth: card ? getComputedStyle(card).borderTopWidth : null,
          controlBorderWidth: control ? getComputedStyle(control).borderTopWidth : null,
        };
      });
      expect(contractCheck.forcedColorsMatch, `forced-colors active on ${route}`).toBe(true);
      expect(contractCheck.cardBorderWidth, `Expected [data-ui="card"] on ${route}`).not.toBeNull();
      expect(Number.parseFloat(contractCheck.cardBorderWidth ?? '')).toBeGreaterThanOrEqual(1);
      expect(
        contractCheck.controlBorderWidth,
        `Expected [data-ui="control"] or button on ${route}`,
      ).not.toBeNull();
      expect(Number.parseFloat(contractCheck.controlBorderWidth ?? '')).toBeGreaterThanOrEqual(1);
    }

    // Open a dialog to verify data-ui="dialog" hook
    await gotoAndWaitForHeading(page, '/today');
    await applyTheme(page, 'dark', { forcedColors: 'active' });
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toBeVisible();
    await collectHooks();
    await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    await page.keyboard.press('Escape');

    // Open a sheet to verify data-ui="sheet" hook
    await page
      .getByRole('button', { name: /Customize/i })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await collectHooks();
    await expectNoAxeViolations(page, MODAL_AXE_OPTIONS);
    await page.keyboard.press('Escape');

    // Trigger a water log to verify data-ui="toast" hook
    await page
      .getByRole('button', { name: /Water|\+250/i })
      .first()
      .click();
    await page.locator('[data-ui="toast"]').first().waitFor({ state: 'visible', timeout: 5_000 });
    await collectHooks();

    // Verify core data-ui hooks from components.md §5.1 are attached in the shipped UI
    for (const required of [
      'control',
      'card',
      'sheet',
      'dialog',
      'toast',
      'switch',
      'set-row',
      'progress-track',
      'progress-fill',
      'energy-ring',
      'chart-canvas',
      'muscle-map',
    ]) {
      expect(observedHooks.has(required), `Expected data-ui="${required}" in rendered UI`).toBe(
        true,
      );
    }
  });
});
