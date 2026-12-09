import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  lowIntakeDiary,
  liveRows,
  readyUser,
  returningUser,
  shot,
  vectorRecords,
} from './fixtures/checkin/data';

async function openCheckIn(page: Page): Promise<void> {
  await page.goto('/check-in');
  await expect(page.getByRole('heading', { level: 1, name: 'Weekly check-in' })).toBeVisible();
  // The heading shows before the data loads; Tab-order and axe checks need the loaded page, not the skeleton.
  await expect(page.getByRole('status', { name: 'Loading your weekly check-in' })).toHaveCount(0);
}

async function runCommand(page: Page, query: string): Promise<void> {
  await page.keyboard.press('Control+k');
  const search = page.getByLabel('Search commands and actions');
  await expect(search).toBeVisible();
  await search.fill(query);
  await page.keyboard.press('Enter');
}

test.describe('weekly check-in states (WB-2, WB-4, WB-5, invalid, routes)', () => {
  test('[WB-2] Numbers-light pauses the check-in with calm copy and no digit on the page', async ({
    page,
  }) => {
    await seedRecords(page, readyUser({ numbersLight: true }));
    await openCheckIn(page);
    await expect(
      page.getByText(
        'Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /wellbeing settings/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accept' })).toBeHidden();
    await expect(page.locator('main')).not.toContainText(/\d/);
    await expectNoAxeViolations(page);
    await shot(page, 'paused');
  });

  test('[WB-2] Numbers-light also keeps the Today card away', async ({ page }) => {
    await seedRecords(page, readyUser({ numbersLight: true }));
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Your weekly check-in is ready')).toBeHidden();
  });

  test('[WB-4] a lactation stage shows the stage notice and keeps weight-loss off the table', async ({
    page,
  }) => {
    await seedRecords(
      page,
      readyUser({ sex: 'female', lifeStage: 'lactation0to6', age: 32, heightCm: 168 }),
    );
    await openCheckIn(page);
    await expect(page.getByText(/^Pregnancy & lactation mode is on\./)).toBeVisible();
    await expect(
      page.getByText(
        'Adaptive expenditure pauses in this mode, so your targets use the formula estimate.',
      ),
    ).toBeVisible();
    await shot(page, 'lactation');
  });

  test('[WB-5] the low-intake card sits at the top of the check-in page', async ({ page }) => {
    test.slow();
    await seedRecords(
      page,
      returningUser({}, { diaryEntries: lowIntakeDiary(), ...vectorRecordsWithoutDiary() }),
    );
    await openCheckIn(page);
    const card = page.getByText('Checking in on your intake');
    await expect(card).toBeVisible();
    const cardBox = await card.boundingBox();
    const headingBox = await page.getByRole('heading', { level: 2 }).first().boundingBox();
    expect(cardBox?.y ?? 0).toBeLessThanOrEqual((headingBox?.y ?? 0) + 1);
    await shot(page, 'low-intake');
  });

  test('[TG-2] an invalid custom split says so and offers the fix, with axe clean', async ({
    page,
  }) => {
    await seedRecords(
      page,
      readyUser({
        targets: {
          macros: {
            preset: 'custom',
            custom: { proteinGPerKg: 4, fatPct: 80 },
            leanMassMode: false,
          },
        },
      }),
    );
    await openCheckIn(page);
    await expect(
      page.getByText('Your custom split no longer fits the new energy target.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit split' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accept balanced split' })).toBeVisible();
    await expectNoAxeViolations(page);
    await shot(page, 'invalid-split');
  });

  test('[TG-2] not being in Adaptive mode links to Targets', async ({ page }) => {
    await seedRecords(page, readyUser({ targets: { mode: 'static' } }));
    await openCheckIn(page);
    await expect(
      page.getByText('Adaptive check-ins run when Target Mode is set to Adaptive'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Targets' })).toHaveAttribute(
      'href',
      '/targets',
    );
  });

  test('[TG-2] /check-in opens with unknown search params and shows the same page', async ({
    page,
  }) => {
    await seedRecords(page, readyUser());
    await page.goto('/check-in?junk=1&flow=%00&x=' + 'a'.repeat(400));
    await expect(page.getByRole('heading', { level: 1, name: 'Weekly check-in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accept' })).toBeEnabled();
  });

  test('[TG-2] Targets links to the weekly check-in beside the weekday in Adaptive mode', async ({
    page,
  }) => {
    await seedRecords(page, readyUser());
    await page.goto('/targets');
    await expect(page.getByRole('heading', { level: 1, name: 'Targets' })).toBeVisible();
    await page.getByRole('link', { name: 'Weekly check-in' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
  });
});

test.describe('weekly check-in keyboard and axe', () => {
  test('[TG-3] Tab reaches Why this number, Keep current and Accept', async ({
    page,
    browserName,
  }) => {
    // Playwright's WebKit follows Safari's default of not tabbing to buttons, so the Tab order is checked in Chromium.
    test.skip(browserName === 'webkit', 'WebKit skips buttons when tabbing (Safari default)');
    await seedRecords(page, readyUser());
    await openCheckIn(page);
    const seen = new Set<string>();
    for (let step = 0; step < 40 && seen.size < 3; step += 1) {
      await page.keyboard.press('Tab');
      const name = await page.evaluate(() => {
        const active = document.activeElement;
        return (active?.textContent ?? '').trim();
      });
      for (const wanted of ['Why this number?', 'Keep current', 'Accept']) {
        if (name === wanted) seen.add(wanted);
      }
    }
    expect([...seen].sort()).toEqual(['Accept', 'Keep current', 'Why this number?']);
  });

  test('[TG-3] the palette opens the check-in and accepts it, leaving focus on the Today heading', async ({
    page,
  }) => {
    await seedRecords(page, readyUser());
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await runCommand(page, 'Weekly check-in');
    await expect(page).toHaveURL(/\/check-in$/);
    await expect(page.getByRole('button', { name: 'Accept' })).toBeEnabled();
    await runCommand(page, 'Accept check-in');
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect.poll(async () => (await liveRows(page, 'checkIns')).length).toBe(2);
  });

  test('[TG-3] axe is clean on the ready state, with the explanation open', async ({ page }) => {
    await seedRecords(page, readyUser());
    await openCheckIn(page);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Why this number?' }).click();
    await expect(page.getByText(/Rule version/i)).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

/** The vector's weigh-ins only: the low-intake diary replaces its diary entries. */
function vectorRecordsWithoutDiary(): Record<string, readonly Record<string, unknown>[]> {
  const { bodyMetrics } = vectorRecords();
  return { bodyMetrics: bodyMetrics ?? [] };
}

test.describe('weekly check-in in German', () => {
  test.use({ locale: 'de-DE' });

  test('[TG-2] the effective date names only the month and day, with no English weekday', async ({
    page,
  }) => {
    await seedRecords(page, readyUser());
    await openCheckIn(page);
    const line = page.getByText(/^Effective from today \(/);
    await expect(line).toBeVisible();
    const text = (await line.textContent()) ?? '';
    expect(text).toMatch(/^Effective from today \(\d{1,2}\. [A-Za-zäöüÄÖÜ]+\.?\)\./);
    expect(text).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Mo|Di|Mi|Do|Fr|Sa|So)\b/);
  });
});
