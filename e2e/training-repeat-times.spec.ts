/**
 * Playwright E2E spec for HV-1 (`TR-12` repeat a past workout & `TR-13` edit workout times).
 *
 * Covers:
 * - `[TR-12]` Repeat from desktop history preview (1440×900) and from logger past-workout view
 *   (390×844): new active workout has the same exercises in order and planned rows show past
 *   loads and reps with warm-ups included; readiness check-in prompt appears when enabled;
 *   `Save as new routine` works on a past workout; active-workout guard text and `Resume workout`
 *   link show while a workout is active.
 * - `[TR-13]` Change a completed workout's date and times across midnight (`Ends the next day`)
 *   and see the new day and duration in history; future end time shows its inline error and keeps
 *   `Save` disabled; change an active workout's start time (`Start time` only) and see the elapsed
 *   readout update; Undo restores previous times; keyboard activation/Escape focus return and
 *   `expectNoAxeViolations` with the dialog open.
 * - Saves reviewer screenshots at both 390×844 and 1440×900 to `.shots/HV-1/`.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

// Modal scans: React Aria marks the page behind an open sheet/dialog inert (aria-hidden),
// hiding the page's <main> landmark and <h1> (same convention as shell.spec.ts and body-measure.spec.ts).
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

const SHOTS_DIR = resolve(process.cwd(), '.shots', 'HV-1');

/**
 * Saves reviewer screenshots in Chromium only (`caret: 'initial', animations: 'allow'`), because
 * Playwright's WebKit screenshot path injects an inline `<style>` tag that Castiron's strict CSP
 * blocks (same pattern as `e2e/body-measure.spec.ts` and `e2e/fixtures/nutrition/shots.ts`).
 */
async function saveShot(
  page: Page,
  name: string,
  options: { readonly bothViewports?: boolean; readonly focusLocator?: () => Promise<void> } = {},
): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  mkdirSync(SHOTS_DIR, { recursive: true });
  const original = page.viewportSize() ?? { width: 1440, height: 900 };

  if (options.bothViewports) {
    for (const size of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(size);
      if (options.focusLocator) {
        await options.focusLocator();
      }
      await page.screenshot({
        path: resolve(SHOTS_DIR, `${name}-${String(size.width)}x${String(size.height)}.png`),
        caret: 'initial',
        animations: 'allow',
      });
    }
    await page.setViewportSize(original);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    return;
  }

  await page.screenshot({
    path: resolve(SHOTS_DIR, `${name}-${String(original.width)}x${String(original.height)}.png`),
    caret: 'initial',
    animations: 'allow',
  });
}

async function waitForCatalogReady(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            new Promise<boolean>((resolvePromise) => {
              const req = indexedDB.open('castiron');
              req.onerror = () => {
                resolvePromise(false);
              };
              req.onsuccess = () => {
                const db = req.result;
                try {
                  if (!db.objectStoreNames.contains('meta')) {
                    db.close();
                    resolvePromise(false);
                    return;
                  }
                  const tx = db.transaction('meta', 'readonly');
                  const getReq = tx.objectStore('meta').get('catalog');
                  getReq.onsuccess = () => {
                    const row = getReq.result as { value?: unknown } | undefined;
                    db.close();
                    resolvePromise(row?.value != null);
                  };
                  getReq.onerror = () => {
                    db.close();
                    resolvePromise(false);
                  };
                } catch {
                  db.close();
                  resolvePromise(false);
                }
              };
            }),
        ),
      { timeout: 45_000, intervals: [200, 500, 1_000] },
    )
    .toBe(true);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localDayFromDate(d: Date): string {
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function localTimeString(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const W_PAST = '00000000-0000-4000-8000-00000000c101';
const SLOT_BENCH = '00000000-0000-4000-8000-00000000c102';
const SLOT_CURL = '00000000-0000-4000-8000-00000000c103';
const SET_WARMUP = '00000000-0000-4000-8000-00000000c104';
const SET_WORK_1 = '00000000-0000-4000-8000-00000000c105';
const SET_WORK_2 = '00000000-0000-4000-8000-00000000c106';
const SET_CURL_1 = '00000000-0000-4000-8000-00000000c107';
const METRIC_WEIGHT = '00000000-0000-4000-8000-00000000c108';

const W_TIMES_DONE = '00000000-0000-4000-8000-00000000c201';
const SLOT_TIMES_DONE = '00000000-0000-4000-8000-00000000c202';
const SET_TIMES_DONE = '00000000-0000-4000-8000-00000000c203';

const W_TIMES_ACTIVE = '00000000-0000-4000-8000-00000000c301';
const SLOT_TIMES_ACTIVE = '00000000-0000-4000-8000-00000000c302';

test.describe('HV-1: Repeat a past workout & edit workout times (TR-12, TR-13)', () => {
  test('[TR-12] repeat past workout with warm-ups, readiness prompt, Save as new routine, and active-workout guard', async ({
    page,
  }) => {
    test.slow();

    const now = new Date();
    const pastDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 10, 0, 0, 0);
    const pastDay = localDayFromDate(pastDate);
    const pastStart = pastDate.getTime();
    const pastEnd = pastStart + 48 * 60_000;

    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: pastStart - 86_400_000,
          training: {
            ...SETTINGS_DEFAULTS.training,
            readinessPrompt: true,
            effort: 'rir',
          },
        },
      ],
      bodyMetrics: [
        {
          id: METRIC_WEIGHT,
          day: pastDay,
          loggedAt: pastStart - 3_600_000,
          kind: 'weight',
          measure: { value: 82.5, unit: 'kg' },
          note: '',
          excludeFromTrend: false,
        },
      ],
      workouts: [
        {
          id: W_PAST,
          day: pastDay,
          startedAt: pastStart,
          endedAt: pastEnd,
          status: 'completed',
          name: 'Upper Power',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: 'Strong bench session',
          readiness: 3,
          bodyweight: { value: 82, unit: 'kg' },
          exercises: [
            {
              key: SLOT_BENCH,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: 'A',
              restSec: 150,
              notes: 'Arch and leg drive',
              target: { sets: [], suggestion: null },
            },
            {
              key: SLOT_CURL,
              exerciseId: 'fx:Barbell_Curl',
              supersetGroup: 'A',
              restSec: 90,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_WARMUP,
          workoutId: W_PAST,
          exerciseKey: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'warmup',
          weight: { value: 60, unit: 'kg' },
          reps: 8,
          rir: null,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: pastStart + 5 * 60_000,
          pain: false,
          note: '',
        },
        {
          id: SET_WORK_1,
          workoutId: W_PAST,
          exerciseKey: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 2000,
          kind: 'working',
          weight: { value: 82.5, unit: 'kg' },
          reps: 6,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: pastStart + 12 * 60_000,
          pain: false,
          note: '',
        },
        {
          id: SET_WORK_2,
          workoutId: W_PAST,
          exerciseKey: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 3000,
          kind: 'working',
          weight: { value: 82.5, unit: 'kg' },
          reps: 5,
          rir: null,
          rpe: 8.5,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: pastStart + 18 * 60_000,
          pain: false,
          note: '',
        },
        {
          id: SET_CURL_1,
          workoutId: W_PAST,
          exerciseKey: SLOT_CURL,
          exerciseId: 'fx:Barbell_Curl',
          order: 1000,
          kind: 'working',
          weight: { value: 35, unit: 'kg' },
          reps: 10,
          rir: 1,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: pastStart + 25 * 60_000,
          pain: false,
          note: '',
        },
      ],
    });

    const vp = page.viewportSize() ?? { width: 1440, height: 900 };
    const isDesktop = vp.width >= 1024;

    // 1. Open past workout in logger -> verify bottom actions & Save as new routine
    await page.goto(`/train/workout/${W_PAST}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });

    await expectNoAxeViolations(page);

    const repeatInLogger = page.getByRole('button', { name: 'Repeat workout' });
    await repeatInLogger.scrollIntoViewIfNeeded();
    await expect(repeatInLogger).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit times' })).toBeVisible();
    const saveRoutineBtn = page.getByRole('button', { name: 'Save as new routine' });
    await expect(saveRoutineBtn).toBeVisible();

    await saveShot(page, 'past-workout-actions', {
      bothViewports: isDesktop,
      focusLocator: async () => {
        await repeatInLogger.scrollIntoViewIfNeeded();
      },
    });

    await saveRoutineBtn.click();
    await expect(page.getByRole('button', { name: 'Routine saved' })).toBeDisabled();

    // 2. Trigger Repeat workout: from desktop History preview card at 1440×900, or from logger at 390×844
    if (isDesktop) {
      await page.goto('/train/history');
      await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
      const previewRepeat = page.getByRole('button', { name: 'Repeat workout' });
      await expect(previewRepeat).toBeVisible();
      await expect(previewRepeat).toBeEnabled();
      await saveShot(page, 'history-preview-actions');
      await expectNoAxeViolations(page);
      await previewRepeat.click();
    } else {
      await repeatInLogger.click();
    }

    // 3. Readiness check-in prompt appears first with source workout label
    const readinessDialog = page.getByRole('dialog', { name: 'How ready do you feel?' });
    await expect(readinessDialog).toBeVisible();
    await expect(readinessDialog.getByText(/Upper Power/)).toBeVisible();
    await expectNoAxeViolations(page, MODAL_AXE);

    await readinessDialog.getByRole('radio', { name: /4.*Good/i }).click();

    // 4. Navigates to new active workout with same exercises in order + planned warm-up & working sets
    await expect(page).not.toHaveURL(new RegExp(`${W_PAST}$`));
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]{36}$/);
    const activeUrl = page.url();
    const newWorkoutId = activeUrl.split('/').at(-1) ?? '';
    expect(newWorkoutId.length).toBe(36);
    expect(newWorkoutId).not.toBe(W_PAST);

    await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible();
    await expect(page.getByText(/Readiness 4\/5/)).toBeVisible();

    const slotHeadings = page.locator('[data-slot-key] h2');
    await expect(slotHeadings).toHaveCount(2);
    await expect(slotHeadings.nth(0)).toHaveText('Barbell Bench Press');
    await expect(slotHeadings.nth(1)).toHaveText('Barbell Biceps Curl');

    // Planned rows show past loads & reps, warm-up included (unchecked inputs)
    await expect(
      page.locator(
        'input[type="checkbox"][aria-label*="Complete Warm-up set, Barbell Bench Press, 60 kg, 8 reps"]',
      ),
    ).toHaveCount(1);
    await expect(
      page.locator(
        'input[type="checkbox"][aria-label*="Complete Set 1, Barbell Bench Press, 82.5 kg, 6 reps"]',
      ),
    ).toHaveCount(1);
    await expect(
      page.locator(
        'input[type="checkbox"][aria-label*="Complete Set 2, Barbell Bench Press, 82.5 kg, 5 reps"]',
      ),
    ).toHaveCount(1);
    await expect(
      page.locator(
        'input[type="checkbox"][aria-label*="Complete Set 1, Barbell Biceps Curl, 35 kg, 10 reps"]',
      ),
    ).toHaveCount(1);

    // Workout-level notes cleared on repeated workout
    await expect(page.getByLabel('Workout notes')).toHaveValue('');

    // 5. Active-workout guard: Repeat is disabled, guard copy + Resume workout link appear
    if (isDesktop) {
      await page.goto('/train/history');
      const guardedRepeat = page.getByRole('button', { name: 'Repeat workout' });
      await expect(guardedRepeat).toBeDisabled();
      await expect(
        page.getByText('Finish or discard the workout in progress first.'),
      ).toBeVisible();
      const resumeLink = page.getByRole('link', { name: 'Resume workout' });
      await expect(resumeLink).toBeVisible();
      await saveShot(page, 'active-workout-guard');
      await expectNoAxeViolations(page);

      // Also capture the 390×844 logger past-workout active-workout guard screenshot in Chromium
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/train/workout/${W_PAST}`);
      const phoneGuardedRepeat = page.getByRole('button', { name: 'Repeat workout' });
      await phoneGuardedRepeat.scrollIntoViewIfNeeded();
      await expect(phoneGuardedRepeat).toBeDisabled();
      await expect(
        page.getByText('Finish or discard the workout in progress first.'),
      ).toBeVisible();
      await saveShot(page, 'active-workout-guard');
      await page.setViewportSize({ width: 1440, height: 900 });

      await page.getByRole('link', { name: 'Resume workout' }).click();
      await expect(page).toHaveURL(new RegExp(`/train/workout/${newWorkoutId}$`));
    } else {
      await page.goto(`/train/workout/${W_PAST}`);
      const guardedLoggerRepeat = page.getByRole('button', { name: 'Repeat workout' });
      await expect(guardedLoggerRepeat).toBeDisabled();
      await expectNoAxeViolations(page);
      await guardedLoggerRepeat.scrollIntoViewIfNeeded();
      await expect(
        page.getByText('Finish or discard the workout in progress first.'),
      ).toBeVisible();
      const resumeLink = page.getByRole('link', { name: 'Resume workout' });
      await expect(resumeLink).toBeVisible();
      await saveShot(page, 'active-workout-guard');

      await resumeLink.click();
      await expect(page).toHaveURL(new RegExp(`/train/workout/${newWorkoutId}$`));
    }
  });

  test('[TR-13] edit completed workout date and times across midnight, validate future end error, keyboard focus return, axe, and Undo', async ({
    page,
  }) => {
    test.slow();

    const now = new Date();
    const origDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 18, 0, 0, 0);
    const origDay = localDayFromDate(origDate);
    const origStart = origDate.getTime();
    const origEnd = origStart + 45 * 60_000;

    const movedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 12, 0, 0, 0);
    const movedDay = localDayFromDate(movedDate);
    const movedHeadingDatePart = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(movedDate);

    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: origStart - 86_400_000,
        },
      ],
      workouts: [
        {
          id: W_TIMES_DONE,
          day: origDay,
          startedAt: origStart,
          endedAt: origEnd,
          status: 'completed',
          name: 'Late Deadlift',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: SLOT_TIMES_DONE,
              exerciseId: 'fx:Barbell_Deadlift',
              supersetGroup: null,
              restSec: 180,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_TIMES_DONE,
          workoutId: W_TIMES_DONE,
          exerciseKey: SLOT_TIMES_DONE,
          exerciseId: 'fx:Barbell_Deadlift',
          order: 1000,
          kind: 'working',
          weight: { value: 140, unit: 'kg' },
          reps: 5,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: origStart + 15 * 60_000,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${W_TIMES_DONE}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Deadlift' }).first()).toBeVisible({
      timeout: 20_000,
    });

    // Keyboard: focus Edit times, press Enter to open, Escape to close and restore focus
    const editTimesBtn = page.getByRole('button', { name: 'Edit times' });
    await editTimesBtn.scrollIntoViewIfNeeded();
    await editTimesBtn.focus();
    await expect(editTimesBtn).toBeFocused();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'Edit times' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('workout-times-duration')).toHaveText('45 min');
    await expectNoAxeViolations(page, MODAL_AXE);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(editTimesBtn).toBeFocused();

    // Re-open to check future end error and overnight midnight save
    await editTimesBtn.click();
    await expect(dialog).toBeVisible();

    const dateInput = dialog.getByLabel('Date');
    const startInput = dialog.getByLabel('Start time');
    const endInput = dialog.getByLabel('End time');
    const saveBtn = dialog.getByRole('button', { name: 'Save' });

    // Future end time -> shows "The end can't be in the future." and disables Save
    const todayStr = localDayFromDate(new Date());
    const freshNow = new Date();
    await dateInput.fill(todayStr);
    if (freshNow.getHours() === 23 && freshNow.getMinutes() >= 58) {
      await startInput.fill('23:00');
      await endInput.fill('02:00');
    } else {
      await startInput.fill('00:00');
      await endInput.fill('23:59');
    }
    await expect(dialog.getByText("The end can't be in the future.")).toBeVisible();
    await expect(endInput).toHaveAttribute('aria-invalid', 'true');
    await expect(saveBtn).toBeDisabled();

    // Edit across midnight on `movedDay`: 23:30 -> 00:25 (55 min, "Ends the next day")
    await dateInput.fill(movedDay);
    await startInput.fill('23:30');
    await endInput.fill('00:25');

    await expect(dialog.getByText('Ends the next day')).toBeVisible();
    await expect(dialog.getByTestId('workout-times-duration')).toHaveText('55 min');
    await expect(saveBtn).toBeEnabled();

    await saveShot(page, 'times-dialog-completed', {
      bothViewports: (page.viewportSize()?.width ?? 1440) >= 1024,
    });
    await expectNoAxeViolations(page, MODAL_AXE);

    await saveBtn.click();
    await expect(dialog).toBeHidden();
    await expect(editTimesBtn).toBeFocused();

    // Header reflects moved day and 55 min duration
    await expect(page.locator('header')).toContainText('55 min');

    // Navigate to History and confirm workout moved to `movedDay` with 55 min duration
    await page.getByRole('link', { name: 'Back to History' }).click();
    await expect(page).toHaveURL(/\/train\/history/);
    const historyCard = page.locator('a[data-ui="card"]', { hasText: 'Late Deadlift' });
    await expect(historyCard).toContainText(movedHeadingDatePart);
    await expect(historyCard).toContainText('55 min');

    // Re-open workout, change end time to 00:40 (1 h 10 min), then click Undo to restore 55 min
    await page.goto(`/train/workout/${W_TIMES_DONE}`);
    await waitForCatalogReady(page);
    await editTimesBtn.scrollIntoViewIfNeeded();
    await editTimesBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('End time').fill('00:40');
    await expect(dialog.getByTestId('workout-times-duration')).toHaveText('1 h 10 min');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('header')).toContainText('1 h 10 min');

    const notifications = page.getByRole('region', { name: 'Notifications' });
    await expect(notifications.getByText('Workout times updated')).toBeVisible();
    await notifications.getByRole('button', { name: 'Undo' }).click();

    await expect(page.locator('header')).toContainText('55 min');
  });

  test('[TR-13] edit active workout start time (Start time only), update elapsed readout, axe clean, and Undo', async ({
    page,
  }) => {
    test.slow();

    // Seed an active workout on yesterday at 14:30 so moving start back to 13:50 (+40 min elapsed)
    // is always valid on `workout.day` regardless of current UTC wall-clock hour.
    const now = new Date();
    const activeDayDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
      14,
      30,
      0,
      0,
    );
    const activeDay = localDayFromDate(activeDayDate);
    const origStart = activeDayDate.getTime();

    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: origStart - 86_400_000,
        },
      ],
      workouts: [
        {
          id: W_TIMES_ACTIVE,
          day: activeDay,
          startedAt: origStart,
          endedAt: null,
          status: 'active',
          name: 'Active Press',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: SLOT_TIMES_ACTIVE,
              exerciseId: 'fx:Arnold_Dumbbell_Press',
              supersetGroup: null,
              restSec: 90,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
    });

    await page.goto(`/train/workout/${W_TIMES_ACTIVE}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Arnold Press' }).first()).toBeVisible({
      timeout: 20_000,
    });

    const parseHeaderElapsedSec = async (): Promise<number> => {
      const text = (await page.locator('header').textContent()) ?? '';
      const hms = /(\d+):(\d{2}):(\d{2})/.exec(text);
      if (hms) {
        return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
      }
      const ms = /(\d+):(\d{2})/.exec(text);
      if (ms) {
        return Number(ms[1]) * 60 + Number(ms[2]);
      }
      return -1;
    };

    const beforeSec = await parseHeaderElapsedSec();
    expect(beforeSec).toBeGreaterThan(0);

    const editTimesBtn = page.getByRole('button', { name: 'Edit times' });
    await editTimesBtn.scrollIntoViewIfNeeded();
    await editTimesBtn.click();

    const dialog = page.getByRole('dialog', { name: 'Edit times' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Date')).toHaveCount(0);
    await expect(dialog.getByLabel('End time')).toHaveCount(0);

    const startInput = dialog.getByLabel('Start time');
    await expect(startInput).toHaveValue(localTimeString(activeDayDate));

    await saveShot(page, 'times-dialog-active', {
      bothViewports: (page.viewportSize()?.width ?? 1440) >= 1024,
    });
    await expectNoAxeViolations(page, MODAL_AXE);

    // Move start time 40 minutes earlier (14:30 -> 13:50) -> elapsed increases by ~2400 s
    await startInput.fill('13:50');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    await expect
      .poll(async () => (await parseHeaderElapsedSec()) - beforeSec, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(2_350);

    // Undo restores previous start time and elapsed readout
    const notifications = page.getByRole('region', { name: 'Notifications' });
    await expect(notifications.getByText('Workout times updated')).toBeVisible();
    await notifications.getByRole('button', { name: 'Undo' }).click();

    await expect
      .poll(async () => Math.abs((await parseHeaderElapsedSec()) - beforeSec), { timeout: 10_000 })
      .toBeLessThan(30);
  });
});

const W_LA_OVERNIGHT = '00000000-0000-4000-8000-00000000c401';
const SLOT_LA_OVERNIGHT = '00000000-0000-4000-8000-00000000c402';
const SET_LA_OVERNIGHT = '00000000-0000-4000-8000-00000000c403';

test.describe('HV-1: Overnight Edit times in non-UTC timezone (America/Los_Angeles)', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('[TR-13] America/Los_Angeles overnight Edit times shows Ends the next day, rolls end to next day, and writes local start date as day', async ({
    page,
  }) => {
    test.slow();

    // Seed completed workout on 2026-12-03 18:00 PST (2026-12-04T02:00:00Z) -> 18:45 PST (02:45Z).
    const origStart = Date.parse('2026-12-04T02:00:00.000Z');
    const origEnd = Date.parse('2026-12-04T02:45:00.000Z');

    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: origStart - 86_400_000,
        },
      ],
      workouts: [
        {
          id: W_LA_OVERNIGHT,
          day: '2026-12-03',
          startedAt: origStart,
          endedAt: origEnd,
          status: 'completed',
          name: 'Pacific Late Lift',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: SLOT_LA_OVERNIGHT,
              exerciseId: 'fx:Barbell_Deadlift',
              supersetGroup: null,
              restSec: 180,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_LA_OVERNIGHT,
          workoutId: W_LA_OVERNIGHT,
          exerciseKey: SLOT_LA_OVERNIGHT,
          exerciseId: 'fx:Barbell_Deadlift',
          order: 1000,
          kind: 'working',
          weight: { value: 140, unit: 'kg' },
          reps: 5,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: origStart + 10 * 60_000,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${W_LA_OVERNIGHT}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Deadlift' }).first()).toBeVisible({
      timeout: 20_000,
    });

    const editTimesBtn = page.getByRole('button', { name: 'Edit times' });
    await editTimesBtn.scrollIntoViewIfNeeded();
    await editTimesBtn.click();

    const dialog = page.getByRole('dialog', { name: 'Edit times' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Date')).toHaveValue('2026-12-03');
    await expect(dialog.getByLabel('Start time')).toHaveValue('18:00');
    await expect(dialog.getByLabel('End time')).toHaveValue('18:45');
    await expect(dialog.getByTestId('workout-times-duration')).toHaveText('45 min');

    // Edit to 2026-12-02 23:40 PST (2026-12-03T07:40Z) -> 00:30 PST next day (2026-12-03T08:30Z = 50 min).
    // Even though UTC date is 2026-12-03, saved `day` must be the local start date '2026-12-02'.
    await dialog.getByLabel('Date').fill('2026-12-02');
    await dialog.getByLabel('Start time').fill('23:40');
    await dialog.getByLabel('End time').fill('00:30');

    await expect(dialog.getByText('Ends the next day')).toBeVisible();
    await expect(dialog.getByTestId('workout-times-duration')).toHaveText('50 min');

    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    const expectedStartEpoch = Date.parse('2026-12-03T07:40:00.000Z');
    const expectedEndEpoch = Date.parse('2026-12-03T08:30:00.000Z');

    await expect
      .poll(async () =>
        page.evaluate(
          (id) =>
            new Promise<{ day: string; startedAt: number; endedAt: number | null } | null>(
              (resolvePromise) => {
                const req = indexedDB.open('castiron');
                req.onerror = () => {
                  resolvePromise(null);
                };
                req.onsuccess = () => {
                  const db = req.result;
                  const tx = db.transaction('workouts', 'readonly');
                  const getReq = tx.objectStore('workouts').get(id);
                  getReq.onsuccess = () => {
                    const row = getReq.result as
                      { day: string; startedAt: number; endedAt: number | null } | undefined;
                    db.close();
                    resolvePromise(
                      row ? { day: row.day, startedAt: row.startedAt, endedAt: row.endedAt } : null,
                    );
                  };
                  getReq.onerror = () => {
                    db.close();
                    resolvePromise(null);
                  };
                };
              },
            ),
          W_LA_OVERNIGHT,
        ),
      )
      .toEqual({
        day: '2026-12-02',
        startedAt: expectedStartEpoch,
        endedAt: expectedEndEpoch,
      });

    await page.getByRole('link', { name: 'Back to History' }).click();
    await expect(page).toHaveURL(/\/train\/history/);
    const historyCard = page.locator('a[data-ui="card"]', { hasText: 'Pacific Late Lift' });
    await expect(historyCard).toContainText('Wed, Dec 2');
    await expect(historyCard).toContainText('50 min');
  });
});
