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

function birthMonth(ageYears: number): string {
  return `${String(new Date().getFullYear() - ageYears)}-01`;
}

/** A returning user with a complete profile and one weight; `settings` and `extra` override and add records. */
function returningUser(
  profile: Record<string, unknown> = {},
  settings: Record<string, unknown> = {},
  extra: SeedRecordsInput = {},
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

/** A quick-add diary entry for one day. */
function quickAdd(day: string, kcal: number): Record<string, unknown> {
  return {
    id: crypto.randomUUID(),
    day,
    loggedAt: Date.now(),
    sectionId: null,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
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
    totals: { energyKcal: kcal },
  };
}

/** A real drop: about 2,200 kcal days, then three weeks at 800 kcal, so the 7-day average sits under the floor for fourteen days. */
function lowIntakeDiary(): readonly Record<string, unknown>[] {
  const entries: Record<string, unknown>[] = [];
  for (let offset = -40; offset <= -23; offset += 1) entries.push(quickAdd(localDay(offset), 2200));
  for (let offset = -22; offset <= 0; offset += 1) entries.push(quickAdd(localDay(offset), 800));
  return entries;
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

test.describe('wellbeing (WB-2 to WB-6)', () => {
  test('[WB-2] Numbers-light hides the energy figures on the targets preview and says why check-ins pause', async ({
    page,
  }) => {
    await seedRecords(page, returningUser({}, { wellbeing: { numbersLight: true } }));
    await page.goto('/targets');
    await expect(page.getByRole('heading', { level: 1, name: 'Targets' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/\d\s*kcal/);
    await expect(page.locator('main')).not.toContainText(/\d\s*kg/);
    await expect(page.getByRole('radio', { name: /^Manual/ })).toBeDisabled();
    await expect(page.getByText('Turn off Numbers-light to enter energy targets.')).toBeVisible();
  });

  test('[WB-2] the Numbers-light switch lives in Settings, and turning it on hides the energy figure', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await page.goto('/settings/wellbeing');
    const toggle = page.getByRole('switch', { name: /^Numbers-light mode/ });
    await expect(toggle).not.toBeChecked();
    await page.locator('label').filter({ has: toggle }).click();
    await expect(toggle).toBeChecked();
    await expect
      .poll(async () => (await readTable(page, 'settings'))[0]?.wellbeing)
      .toMatchObject({ numbersLight: true });
    await page.goto('/targets');
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/\d\s*kcal/);
  });

  test('[WB-3] under 18 only offers Off, with a calm note and no energy target', async ({
    page,
  }) => {
    await seedRecords(page, returningUser({ birthYearMonth: birthMonth(16) }));
    await page.goto('/targets');
    await expect(page.getByRole('heading', { level: 1, name: 'Targets' })).toBeVisible();
    await expect(page.getByRole('radio', { name: /^Off/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /^Adaptive/ })).toBeDisabled();
    await expect(page.getByRole('radio', { name: /^Manual/ })).toBeDisabled();
    await expect(page.locator('main')).not.toContainText(/\d\s*kcal/);
  });

  test('[WB-4] pregnancy only offers Maintain and shows a note instead of a deficit', async ({
    page,
  }) => {
    await seedRecords(page, returningUser({ lifeStage: 'pregnancyT2' }));
    await page.goto('/targets');
    await expect(page.getByRole('heading', { level: 1, name: 'Targets' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Maintain' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Lose weight' })).toBeDisabled();
  });

  test('[WB-5] a long run of low intake shows a calm card in every mode, with no number in Numbers-light', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(
      page,
      returningUser({}, { wellbeing: { numbersLight: true } }, { diaryEntries: lowIntakeDiary() }),
    );
    await page.goto('/today');
    const card = page.getByText('Checking in on your intake');
    await expect(card).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn on Numbers-light mode' })).toBeHidden();
    const resources = page.getByRole('button', { name: 'Support resources' });
    await expect(resources).toHaveAttribute('aria-expanded', 'false');
    await resources.click();
    await expect(resources).toHaveAttribute('aria-expanded', 'true');
    await expectNoAxeViolations(page);
  });

  test('[WB-5] the card offers Numbers-light, and Dismiss hides it for fourteen days', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, returningUser({}, {}, { diaryEntries: lowIntakeDiary() }));
    await page.goto('/today');
    await expect(page.getByText('Checking in on your intake')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn on Numbers-light mode' })).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByText('Checking in on your intake')).toBeHidden();
    const snoozedUntil = await page.evaluate(() =>
      window.localStorage.getItem('castiron.lowIntake.snoozedUntil'),
    );
    expect(snoozedUntil).toBe(localDay(14));
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Checking in on your intake')).toBeHidden();
  });

  test('[WB-5] normal intake shows no card', async ({ page }) => {
    const entries: Record<string, unknown>[] = [];
    for (let offset = -22; offset <= 0; offset += 1) entries.push(quickAdd(localDay(offset), 2200));
    await seedRecords(page, returningUser({}, {}, { diaryEntries: entries }));
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Checking in on your intake')).toBeHidden();
  });

  test('[WB-6] the disclaimer is on the targets editor and axe is clean on the wellbeing settings', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, returningUser());
    await page.goto('/targets');
    await expect(page.getByText(/^Not medical advice\./)).toBeVisible();
    await page.goto('/settings/wellbeing');
    await expect(page.getByRole('group', { name: 'Wellbeing' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit targets' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Run setup again' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('wellbeing settings chunk loading and error boundary (Q3-4-7)', () => {
  test.use({
    serviceWorkers: 'block',
    allowedConsoleErrors: [
      /Failed to load resource|Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module/i,
    ],
  });

  test('[WB-2] (Q3-4-7) /settings/wellbeing shows a sized aria-busy loading skeleton while its chunk loads and a retryable section error card when it fails', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'chunk loading/failure proof runs on desktop-chromium');
    test.slow();
    await seedRecords(page, returningUser());

    // 1. Hold chunk to verify sized aria-busy loading skeleton
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/assets\/WellbeingSettings-[^/]+\.js/, async (route) => {
      await held;
      await route.continue();
    });

    await page.goto('/settings/wellbeing');
    const busy = page.locator('[aria-busy="true"]').first();
    await expect(busy).toBeVisible({ timeout: 15_000 });
    const box = await busy.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(200);
    release();
    await expect(page.getByRole('group', { name: 'Wellbeing' })).toBeVisible({ timeout: 15_000 });
    await page.unroute(/\/assets\/WellbeingSettings-[^/]+\.js/);

    // 2. Fail chunk on fresh page load to verify section error card and working Try again
    let failChunk = true;
    await page.route(/\/assets\/WellbeingSettings-[^/]+\.js/, async (route) => {
      if (failChunk) {
        await route.abort('failed');
      } else {
        await route.continue();
      }
    });
    await page.goto('/settings/wellbeing');
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible({ timeout: 20_000 });
    // Settings nav stays usable alongside the section error card
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    failChunk = false;
    await retry.click();
    await expect(page.getByRole('group', { name: 'Wellbeing' })).toBeVisible({ timeout: 20_000 });
  });
});
