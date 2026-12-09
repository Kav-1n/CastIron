import type { Locator, Page } from '@playwright/test';
import {
  makeCompletedWorkout,
  makeWeightMetric,
  returningSettings,
  shiftDay,
} from './support/records';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * NAV-D (P5 + P2 back-link style):
 * 1. Exercise names in routine lists, program day lists (saved & template preview) and Progress recent PR rows are
 *    real links opening exercise history in one tap and by keyboard, with a visible non-colour cue (underline),
 *    44 px hit targets, and no nested interactive controls.
 * 2. Following an exercise link from a routine with unsaved edits triggers the leave guard so edits are never lost.
 * 3. ExerciseDetailView shows "History & PRs" before "Muscles & setup" in both DOM order and layout at every width.
 * 4. Programs, Program detail (valid + not-found) and Routine detail headers use visible parent back-link labels
 *    ("Train", "Programs", "Routines") with "Back to <parent>" accessible names, fitting cleanly at 320x568 / 200%.
 */

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const ROW = 'fx:Bent_Over_Barbell_Row';
const SQUAT = 'fx:Barbell_Squat';
const DEADLIFT = 'fx:Barbell_Deadlift';

const ROUTINE_UPPER = '00000000-0000-4000-8000-00000000e101';
const ROUTINE_LOWER = '00000000-0000-4000-8000-00000000e102';
const PROGRAM_ID = '00000000-0000-4000-8000-00000000e201';
const MISSING_PROGRAM_ID = '00000000-0000-4000-8000-00000000e999';

function plannedSlot(key: string, exerciseId: string) {
  const set = {
    kind: 'working' as const,
    reps: { min: 6, max: 10 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
  };
  return {
    key,
    exerciseId,
    supersetGroup: null,
    restSec: 120,
    notes: '',
    sets: [set, set],
    progression: { rule: 'double' as const, increment: null },
  };
}

async function seedNavDFixture(page: Page) {
  const today = new Date().toISOString().slice(0, 10);
  const w1 = makeCompletedWorkout({
    workoutId: '00000000-0000-4000-8000-00000000e301',
    day: shiftDay(today, -14),
    name: 'Upper A',
    exerciseId: BENCH,
    weightKg: 90,
    reps: 5,
    setCount: 2,
    rir: 2,
  });
  const w2 = makeCompletedWorkout({
    workoutId: '00000000-0000-4000-8000-00000000e302',
    day: shiftDay(today, -12),
    name: 'Lower A',
    exerciseId: SQUAT,
    weightKg: 120,
    reps: 5,
    setCount: 2,
    rir: 2,
  });
  const w3 = makeCompletedWorkout({
    workoutId: '00000000-0000-4000-8000-00000000e303',
    day: shiftDay(today, -4),
    name: 'Upper A',
    exerciseId: BENCH,
    weightKg: 100,
    reps: 5,
    setCount: 2,
    rir: 2,
  });
  const w4 = makeCompletedWorkout({
    workoutId: '00000000-0000-4000-8000-00000000e304',
    day: shiftDay(today, -2),
    name: 'Lower A',
    exerciseId: SQUAT,
    weightKg: 132.5,
    reps: 5,
    setCount: 2,
    rir: 2,
  });

  await seedRecords(page, {
    settings: [returningSettings()],
    bodyMetrics: [
      makeWeightMetric(shiftDay(today, -1), 82, { id: '00000000-0000-4000-8000-00000000e401' }),
    ],
    routines: [
      {
        id: ROUTINE_UPPER,
        name: 'Upper A',
        folder: 'Upper / Lower',
        notes: '',
        archived: false,
        exercises: [
          plannedSlot('00000000-0000-4000-8000-00000000e111', BENCH),
          plannedSlot('00000000-0000-4000-8000-00000000e112', ROW),
        ],
      },
      {
        id: ROUTINE_LOWER,
        name: 'Lower A',
        folder: 'Upper / Lower',
        notes: '',
        archived: false,
        exercises: [
          plannedSlot('00000000-0000-4000-8000-00000000e121', SQUAT),
          plannedSlot('00000000-0000-4000-8000-00000000e122', DEADLIFT),
        ],
      },
    ],
    programs: [
      {
        id: PROGRAM_ID,
        name: 'Upper / Lower 4-day',
        templateId: null,
        routineIds: [ROUTINE_UPPER, ROUTINE_LOWER],
        schedule: { type: 'weekdays', days: [1, 2, 4, 5] },
        startDay: shiftDay(today, -21),
        deloadEveryWeeks: 5,
        active: true,
        endedDay: null,
        schemeState: {},
      },
    ],
    workouts: [w1.workout, w2.workout, w3.workout, w4.workout],
    sets: [...w1.sets, ...w2.sets, ...w3.sets, ...w4.sets],
  });
}

async function expectAccessibleExerciseLink(link: Locator, expectedHref: string) {
  await expect(link).toBeVisible({ timeout: 20_000 });
  await expect(link).toHaveAttribute('href', expectedHref);
  const metrics = await link.evaluate((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      decoration: style.textDecorationLine,
      height: rect.height,
      nestedInteractive: el.closest('button, a:not(:scope)') !== null,
      containsInteractive: el.querySelector('button, a, input, select') !== null,
    };
  });
  expect(metrics.decoration).toContain('underline');
  expect(metrics.height).toBeGreaterThanOrEqual(44);
  expect(metrics.nestedInteractive).toBe(false);
  expect(metrics.containsInteractive).toBe(false);
}

async function setText200(page: Page, enabled: boolean) {
  const expected = enabled ? 32 : 16;
  await page.evaluate(
    (s) => {
      document.documentElement.style.fontSize = s;
    },
    enabled ? '200%' : '',
  );
  await expect
    .poll(() =>
      page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).fontSize)),
    )
    .toBeCloseTo(expected, 0);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

test.describe('[NAV-D] one tap to exercise history and P2 back links', () => {
  test.beforeEach(async ({ page }) => {
    await seedNavDFixture(page);
  });

  test('routine exercise links open history, pass axe, and guard unsaved edits', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/train/routines/${ROUTINE_UPPER}`);

    const benchLink = page.getByRole('link', { name: 'Barbell Bench Press', exact: true });
    await expectAccessibleExerciseLink(benchLink, `/train/exercises/${encodeURIComponent(BENCH)}`);
    await expectNoAxeViolations(page);

    // One tap opens the exercise page
    await benchLink.click();
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Barbell Bench Press' }),
    ).toBeVisible();

    // Keyboard Enter works too
    await page.goto(`/train/routines/${ROUTINE_UPPER}`);
    const rowLink = page.getByRole('link', { name: 'Barbell Bent-Over Row', exact: true });
    await expect(rowLink).toBeVisible({ timeout: 20_000 });
    await rowLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(ROW)}$`), {
      timeout: 15_000,
    });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Barbell Bent-Over Row' }),
    ).toBeVisible({ timeout: 15_000 });

    // Unsaved edits guard: editing the routine and clicking an exercise link never loses edits silently
    await page.goto(`/train/routines/${ROUTINE_UPPER}`);
    const nameInput = page.getByRole('textbox', { name: 'Routine name' });
    await expect(nameInput).toBeVisible({ timeout: 20_000 });
    await nameInput.fill('Upper A (unsaved)');
    await page.getByRole('link', { name: 'Barbell Bench Press', exact: true }).click();

    const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/train/routines/${ROUTINE_UPPER}$`));
    await expect(nameInput).toHaveValue('Upper A (unsaved)');

    // Keyboard Enter on a dirty routine also opens the guard dialog; Discard proceeds
    const dirtyBench = page.getByRole('link', { name: 'Barbell Bench Press', exact: true });
    await dirtyBench.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Barbell Bench Press' })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('program day links open history, work by keyboard, and pass axe', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/train/programs/${PROGRAM_ID}`);

    const benchLink = page.getByRole('link', { name: 'Barbell Bench Press', exact: true });
    await expectAccessibleExerciseLink(benchLink, `/train/exercises/${encodeURIComponent(BENCH)}`);
    await expectNoAxeViolations(page);

    // One tap from saved program day list
    await benchLink.click();
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Barbell Bench Press' })).toBeVisible({
      timeout: 15_000,
    });

    // Starter template preview day list also links and works by keyboard
    await page.goto('/train/programs/new?template=upperLower4');
    const previewLink = page
      .getByRole('list', { name: /exercises$/i })
      .first()
      .getByRole('link')
      .first();
    await expect(previewLink).toBeVisible({ timeout: 20_000 });
    const href = await previewLink.getAttribute('href');
    expect(href).toMatch(/^\/train\/exercises\//);
    await expectAccessibleExerciseLink(previewLink, href ?? '');
    await previewLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${href?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: 'History & PRs' })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('program exercise links guard unsaved edits and keep row actions', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/train/programs/${PROGRAM_ID}`);

    const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
    const routineRows = () =>
      page.getByRole('region', { name: /^Program routines/ }).locator('ol > li');

    // 1. Clean program opens the exercise at once with no dialog
    const cleanBench = page.getByRole('link', { name: 'Barbell Bench Press', exact: true });
    await expect(cleanBench).toBeVisible({ timeout: 20_000 });
    await cleanBench.click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Barbell Bench Press' })).toBeVisible({
      timeout: 15_000,
    });

    // 2. Move up then Move down works and restores clean state (no dialog)
    await page.goto(`/train/programs/${PROGRAM_ID}`);
    await expect(routineRows()).toHaveCount(2, { timeout: 20_000 });
    await expect(routineRows().nth(0)).toContainText('1. Upper A');
    await expect(routineRows().nth(1)).toContainText('2. Lower A');

    await page.getByRole('button', { name: 'Move Lower A up' }).click();
    await expect(routineRows().nth(0)).toContainText('1. Lower A');
    await expect(routineRows().nth(1)).toContainText('2. Upper A');

    await page.getByRole('button', { name: 'Move Lower A down' }).click();
    await expect(routineRows().nth(0)).toContainText('1. Upper A');
    await expect(routineRows().nth(1)).toContainText('2. Lower A');

    await page.getByRole('link', { name: 'Barbell Bench Press', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Barbell Bench Press' })).toBeVisible({
      timeout: 15_000,
    });

    // 3. Reorder -> tap link -> dialog opens -> Keep editing keeps order -> Discard opens exercise
    await page.goto(`/train/programs/${PROGRAM_ID}`);
    await expect(routineRows()).toHaveCount(2, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Move Lower A up' }).click();
    await expect(routineRows().nth(0)).toContainText('1. Lower A');

    await page.getByRole('link', { name: 'Barbell Bench Press', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/train/programs/${PROGRAM_ID}$`));
    await expect(routineRows().nth(0)).toContainText('1. Lower A');
    await expect(routineRows().nth(1)).toContainText('2. Upper A');

    await page.getByRole('link', { name: 'Barbell Bench Press', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/train/exercises/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Barbell Bench Press' })).toBeVisible({
      timeout: 15_000,
    });

    // 4. Remove works; Enter focuses inside dialog, Escape & Keep editing return focus to link
    await page.goto(`/train/programs/${PROGRAM_ID}`);
    await expect(routineRows()).toHaveCount(2, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Remove Lower A from program' }).click();
    await expect(routineRows()).toHaveCount(1);
    await expect(routineRows().nth(0)).toContainText('1. Upper A');

    const benchAfterRemove = page.getByRole('link', { name: 'Barbell Bench Press', exact: true });
    await benchAfterRemove.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    const focusedOnEnter = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="alertdialog"]')),
    );
    expect(focusedOnEnter).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(benchAfterRemove).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    const focusedOnSecondEnter = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="alertdialog"]')),
    );
    expect(focusedOnSecondEnter).toBe(true);
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toBeHidden();
    await expect(benchAfterRemove).toBeFocused();
    await expect(routineRows()).toHaveCount(1);

    // 5. Template preview form guards links after editing schedule, weekday, date, deload, or name
    const templateEdits: readonly {
      readonly label: string;
      readonly apply: () => Promise<void>;
    }[] = [
      {
        label: 'schedule',
        apply: async () => {
          await page.getByRole('radio', { name: 'Rotation', exact: true }).click();
        },
      },
      {
        label: 'weekday',
        apply: async () => {
          await page.getByRole('button', { name: 'Wed', exact: true }).click();
        },
      },
      {
        label: 'startDate',
        apply: async () => {
          await page.getByLabel('Start date', { exact: true }).fill('2027-01-04');
        },
      },
      {
        label: 'deload',
        apply: async () => {
          await page.getByRole('button', { name: /Scheduled deload/i }).click();
          await page.getByRole('option', { name: 'Off', exact: true }).click();
        },
      },
      {
        label: 'name',
        apply: async () => {
          await page.getByRole('textbox', { name: 'Program name' }).fill('Custom Upper / Lower');
        },
      },
    ];

    for (let i = 0; i < templateEdits.length; i++) {
      const edit = templateEdits[i];
      await page.goto('/train/programs/new?template=upperLower4');
      await expect(page.getByRole('textbox', { name: 'Program name' })).toBeVisible({
        timeout: 20_000,
      });
      await edit?.apply();
      const previewLink = page
        .getByRole('list', { name: /exercises$/i })
        .first()
        .getByRole('link')
        .first();
      const previewHref = await previewLink.getAttribute('href');
      await previewLink.click();
      await expect(dialog).toBeVisible();
      if (i < templateEdits.length - 1) {
        await dialog.getByRole('button', { name: 'Keep editing' }).click();
        await expect(dialog).toBeHidden();
      } else {
        await dialog.getByRole('button', { name: 'Discard changes' }).click();
        await expect(page).toHaveURL(
          new RegExp(`${previewHref?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
          { timeout: 15_000 },
        );
        await expect(page.getByRole('heading', { name: 'History & PRs' })).toBeVisible({
          timeout: 15_000,
        });
      }
    }
  });

  test('Progress recent PR rows link to /progress/exercise/$id, work by keyboard, and pass axe', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/progress');

    const prs = page.getByTestId('recent-prs');
    const benchLink = prs.getByRole('link', { name: 'Barbell Bench Press', exact: true });
    await expectAccessibleExerciseLink(
      benchLink,
      `/progress/exercise/${encodeURIComponent(BENCH)}`,
    );
    await expectNoAxeViolations(page);

    // One tap opens /progress/exercise/$id with records & sessions and keeps Progress navigation
    await benchLink.click();
    await expect(page).toHaveURL(new RegExp(`/progress/exercise/${encodeURIComponent(BENCH)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: 'Personal records' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Bottom navigation' })
        .getByRole('link', { name: 'Progress', exact: true }),
    ).toHaveAttribute('aria-current', 'page');

    // Keyboard Enter opens another PR row
    await page.goto('/progress');
    const squatLink = page
      .getByTestId('recent-prs')
      .getByRole('link', { name: 'Barbell Back Squat', exact: true });
    await expect(squatLink).toBeVisible({ timeout: 20_000 });
    await squatLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/progress/exercise/${encodeURIComponent(SQUAT)}$`), {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Barbell Back Squat' })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('exercise page shows History & PRs before Muscles & setup at phone and desktop widths', async ({
    page,
  }) => {
    for (const size of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ] as const) {
      await page.setViewportSize(size);
      await page.goto(`/train/exercises/${encodeURIComponent(BENCH)}`);

      const historyHeading = page.getByRole('heading', { name: 'History & PRs' });
      const musclesHeading = page.getByRole('heading', { name: 'Muscles & setup' });
      await expect(historyHeading).toBeVisible({ timeout: 20_000 });
      await expect(musclesHeading).toBeVisible();

      const order = await page.evaluate(() => {
        const headings = [...document.querySelectorAll('h2, h3')];
        const history = headings.find((h) => h.textContent.trim() === 'History & PRs');
        const muscles = headings.find((h) => h.textContent.trim() === 'Muscles & setup');
        if (!history || !muscles) return null;
        return {
          historyBeforeMusclesDom: Boolean(
            history.compareDocumentPosition(muscles) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
          historyTop: history.getBoundingClientRect().top,
          musclesTop: muscles.getBoundingClientRect().top,
          viewportHeight: window.innerHeight,
        };
      });
      expect(order).not.toBeNull();
      expect(order?.historyBeforeMusclesDom).toBe(true);
      expect(order?.historyTop).toBeLessThan(order?.musclesTop ?? 0);
      expect(order?.historyTop).toBeLessThan(order?.viewportHeight ?? 0);
    }
  });

  test('owned headers use visible P2 back links and fit at 320x568 200%', async ({ page }) => {
    test.slow();
    const cases = [
      {
        path: '/train/programs',
        ariaName: 'Back to Train',
        visibleText: 'Train',
        href: '/train',
      },
      {
        path: `/train/programs/${PROGRAM_ID}`,
        ariaName: 'Back to Programs',
        visibleText: 'Programs',
        href: '/train/programs',
      },
      {
        path: `/train/programs/${MISSING_PROGRAM_ID}`,
        ariaName: 'Back to Programs',
        visibleText: 'Programs',
        href: '/train/programs',
      },
      {
        path: `/train/routines/${ROUTINE_UPPER}`,
        ariaName: 'Back to Routines',
        visibleText: 'Routines',
        href: '/train/routines',
      },
    ] as const;

    for (const c of cases) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(c.path);
      const back = page.getByRole('link', { name: c.ariaName, exact: true });
      await expect(back).toBeVisible({ timeout: 20_000 });
      await expect(back).toHaveText(c.visibleText);
      await expect(back).toHaveAttribute('href', c.href);

      // Verify header fits at 320x568 with 200% text with zero horizontal overflow
      await page.setViewportSize({ width: 320, height: 568 });
      await setText200(page, true);
      const fit = await back.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const header = el.closest('header');
        const headerRect = header?.getBoundingClientRect();
        return {
          height: rect.height,
          overflowDoc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          overflowHeader: header ? header.scrollWidth - header.clientWidth : 0,
          insideHeader:
            headerRect !== undefined &&
            rect.left >= headerRect.left - 1 &&
            rect.right <= headerRect.right + 1,
        };
      });
      expect(fit.height).toBeGreaterThanOrEqual(44);
      expect(fit.overflowDoc).toBeLessThanOrEqual(1);
      expect(fit.overflowHeader).toBeLessThanOrEqual(1);
      expect(fit.insideHeader).toBe(true);
      await setText200(page, false);
    }
  });
});
