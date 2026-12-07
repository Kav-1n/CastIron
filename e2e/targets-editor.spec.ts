import type { Page } from '@playwright/test';
import { seedRecords, type SeedRecordsInput } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const SETTINGS_ID = '00000000-0000-4000-8000-000000000001';

/** The local calendar day, as the app writes it (`YYYY-MM-DD`). */
function localDay(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A returning user with a complete profile and one weight, so the editor can work out targets straight away. */
function returningUser(
  profile: Record<string, unknown> = {},
  extra: SeedRecordsInput = {},
  settings: Record<string, unknown> = {},
): SeedRecordsInput {
  return {
    settings: [
      {
        id: SETTINGS_ID,
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          equationSex: 'female',
          birthYearMonth: '1990-03',
          heightCm: 165,
          activityPal: 1.55,
          lifeStage: 'none',
          ...profile,
        },
        ...settings,
      },
    ],
    bodyMetrics: [
      {
        id: crypto.randomUUID(),
        kind: 'weight',
        day: localDay(),
        loggedAt: Date.now(),
        measure: { value: 70, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      },
    ],
    ...extra,
  };
}

/** Reads every row of one IndexedDB store, through the platform API so the spec needs no app imports. */
async function readTable(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return page.evaluate<Record<string, unknown>[], string>(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          reject(new Error('open failed'));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => {
            db.close();
            resolve(request.result as Record<string, unknown>[]);
          };
          request.onerror = () => {
            reject(new Error('read failed'));
          };
        };
      }),
    table,
  );
}

/** Picks a radio the way a pointer user does: its visible label (the input itself is visually hidden). */
async function choose(page: Page, name: string): Promise<void> {
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: new RegExp(`^${name}`) }) })
    .click();
}

/** The toast region, so the polite live-region copy of the same text is not matched twice. */
function toast(page: Page) {
  return page.getByRole('region', { name: 'Notifications' });
}

async function openTargets(page: Page): Promise<void> {
  await page.goto('/targets');
  await expect(page.getByRole('heading', { level: 1, name: 'Targets' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save targets' })).toBeEnabled();
}

test.describe('targets editor (TG-1, TG-4, TG-5, TG-6)', () => {
  test('[TG-1] a returning user sees worked-out targets and saves them', async ({ page }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await expect(page.getByRole('heading', { name: 'Your targets' })).toBeVisible();
    await expect(page.getByTestId('targets-preview-energy')).toContainText(/kcal/);
    await expect(page.getByTestId('targets-preview-macros')).toBeVisible();

    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.mode).toBe('adaptive');
  });

  test('[TG-1] the Goal card changes the weekly rate; Save writes it and Undo puts the previous goal back', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Lose weight');
    await expect(page.getByRole('textbox', { name: 'Weekly rate' })).toBeVisible();
    await expect(page.getByTestId('targets-preview-energy')).toContainText(/kcal/);
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).toBe('lose');

    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).not.toBe('lose');
  });

  test('[TG-4] Manual below the floor needs an acknowledgement; Keep safe floor raises the target', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('900');
    await expect(page.getByText(/below the general floor of 1,200 kcal\/day/)).toBeVisible();
    await expect(page.getByText(/1,500 kcal/)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeDisabled();
    await page.getByRole('button', { name: 'Keep safe floor' }).click();
    await expect(page.getByLabel('Energy', { exact: true })).toHaveValue('1200');
    await expect(page.getByText(/below the general floor/)).toBeHidden();
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.mode).toBe('manual');
  });

  test('[TG-4] Manual below the floor can be kept after an explicit acknowledgement', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('1000');
    await page
      .locator('label')
      .filter({ has: page.getByRole('checkbox') })
      .click();
    await page.getByRole('button', { name: 'Use this target' }).click();
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.belowFloorAck).toBe(true);
  });

  test('[TG-5] only the floor that matches the user is ever shown', async ({ page }) => {
    await seedRecords(page, returningUser({ equationSex: 'male' }));
    await openTargets(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('1300');
    await expect(page.getByText(/below the general floor of 1,500 kcal\/day/)).toBeVisible();
    await expect(page.getByText(/1,200 kcal/)).toBeHidden();
  });

  test('[TG-6] the training-day shift is off by default and can be turned on with a size', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    const shift = page.getByRole('switch', { name: /^Training-day shift/ });
    await expect(shift).not.toBeChecked();
    await page.locator('label').filter({ has: shift }).click();
    await expect(shift).toBeChecked();
    await expect(page.getByLabel('Shift size')).toBeVisible();
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect
      .poll(async () => (await readTable(page, 'targets'))[0]?.trainingDayShift)
      .toMatchObject({ enabled: true });
  });

  test('[TG-1] a goal weight in the underweight range is not accepted', async ({ page }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Lose weight');
    await page.getByLabel(/Goal weight/).fill('40');
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeDisabled();
  });

  test('[TG-1] a targets row written by a newer app version is read-only', async ({ page }) => {
    await seedRecords(page, returningUser());
    // Save once so the app writes its targets row, then mark that row as written by a newer version (`v: 2`).
    await openTargets(page);
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets')).length).toBe(1);
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('castiron');
          open.onerror = () => {
            reject(new Error('open failed'));
          };
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('targets', 'readwrite');
            const store = tx.objectStore('targets');
            const request = store.getAll();
            request.onsuccess = () => {
              for (const row of request.result as Record<string, unknown>[]) {
                store.put({ ...row, v: 2, futureField: true });
              }
            };
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              reject(new Error('write failed'));
            };
          };
        }),
    );
    await page.goto('/targets');
    await expect(page.getByText('Update Castiron to edit this')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeDisabled();
  });

  test('[WB-2] with Numbers-light on, /targets offers Maintain only and a stored Lose goal shows and saves as Maintain', async ({
    page,
  }) => {
    await seedRecords(
      page,
      returningUser(
        {},
        {
          targets: [
            {
              id: '00000000-0000-4000-8000-000000000002',
              mode: 'adaptive',
              goal: 'lose',
              ratePctPerWeek: 0.75,
              goalWeight: { value: 60, unit: 'kg' },
              macros: { preset: 'balanced', custom: null, leanMassMode: false },
              staticExercise: 'palIncludesExercise',
              manual: null,
              checkInWeekday: 1,
              trainingDayShift: { enabled: false, pct: 10 },
              waterMl: null,
              belowFloorAck: false,
            },
          ],
        },
        { wellbeing: { numbersLight: true } },
      ),
    );
    await openTargets(page);
    await expect(page.getByRole('radio', { name: /^Maintain/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /^Lose weight/ })).toBeDisabled();
    await expect(page.getByRole('radio', { name: /^Gain weight/ })).toBeDisabled();
    await expect(page.getByText(/weight and energy goals are off/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Weekly rate' })).toHaveCount(0);
    await expect(page.getByLabel(/Goal weight/)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/\d\s*kcal/);
    await expect(page.locator('main')).not.toContainText(/\d\s*kg/);
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).toBe('maintain');
  });

  test('[TG-1] Target mode and Goal show their name once, as the card heading, and keep it as the group name', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    for (const name of ['Target mode', 'Goal']) {
      await expect(page.getByRole('heading', { name })).toHaveCount(1);
      const group = page.getByRole('radiogroup', { name });
      await expect(group).toBeVisible();
      // The group's own label stays for assistive technology only: out of the layout, one pixel, clipped.
      const label = group.locator('> span:first-child');
      await expect(label).toHaveText(name);
      await expect(label).toHaveCSS('position', 'absolute');
      await expect(label).toHaveCSS('width', '1px');
      await expect(label).toHaveCSS('height', '1px');
    }
  });

  test('[TG-1] axe is clean on the editor, with and without the manual card open', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, returningUser());
    await openTargets(page);
    await expectNoAxeViolations(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('900');
    await expect(page.getByRole('button', { name: 'Keep safe floor' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
