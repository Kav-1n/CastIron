import type { Page, TestInfo } from '@playwright/test';
import { readNavStack } from '../fixtures/nav-stack';
import { createAccountViaUi, uniqueCredentials } from '../support/accounts';
import { seedRecords } from '../support/seed';
import { expect, test } from '../support/test';

/**
 * WIPE-EPOCH (F-1, F-2 of the WIPE-XTAB review): after "Sign out, remove data" no tab shows or saves session data
 * written before it. A tab that was away from the app during the wipe forgets its pre-wipe pages when it comes back
 * with Back; an onboarding open in another tab starts over and its pre-wipe draft is gone, also after Reload; a plain
 * reload with no wipe keeps the stack and the draft.
 */

test.use({ serviceWorkers: 'block' });

const DRAFT_KEY = 'castiron.onboarding.draft';

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

/** `/progress` -> `/progress/volume` -> `/progress/strength`, whose back control then names "Volume & Freshness". */
async function buildStack(page: Page): Promise<void> {
  await page.goto('/progress');
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
    timeout: 30_000,
  });
  const progressNav = page.getByRole('navigation', { name: 'Progress sections' });
  await progressNav.getByRole('link', { name: 'Volume', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Volume & Freshness' })).toBeVisible({
    timeout: 20_000,
  });
  await progressNav.getByRole('link', { name: 'Strength Score', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Strength Score' })).toBeVisible({
    timeout: 20_000,
  });
}

function backControl(page: Page) {
  return page.getByRole('main').locator('a[data-back-source]').first();
}

async function expectStackBackLabel(page: Page): Promise<void> {
  await expect(backControl(page)).toHaveAttribute('data-back-source', 'stack');
  await expect(backControl(page)).toHaveAttribute('aria-label', 'Back to Volume & Freshness');
}

/** "Run setup again" from the wellbeing settings, then "Strength training" on the focus step. */
async function startRerunWithOneAnswer(page: Page): Promise<void> {
  await page.goto('/settings/wellbeing');
  await answerSetup(page);
}

async function answerSetup(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Run setup again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your focus' })).toBeVisible();
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: /^Strength training/ }) })
    .click();
  await expect(page.getByRole('radio', { name: /^Strength training/ })).toBeChecked();
  await expect.poll(async () => (await readDraft(page))?.focus).toBe('strength');
}

async function readDraft(page: Page): Promise<{ focus?: unknown } | null> {
  const raw = await page.evaluate((key) => sessionStorage.getItem(key), DRAFT_KEY);
  return raw === null ? null : (JSON.parse(raw) as { focus?: unknown });
}

async function signInAndOpenAccount(
  page: Page,
  testInfo: TestInfo,
  prefix: string,
  ipSlot: number,
) {
  await seedRecords(page, RETURNING_SETTINGS);
  const creds = uniqueCredentials(testInfo, { prefix });
  await createAccountViaUi(page, creds, { testInfo, ipSlot });
}

/** "Sign out, remove data" on page A's `/account`. */
async function signOutRemovingData(pageA: Page): Promise<void> {
  await pageA
    .getByRole('main')
    .getByRole('link', { name: /^Sign out/i })
    .click();
  await expect(pageA.getByRole('heading', { level: 1, name: /Sign Out/i })).toBeVisible({
    timeout: 20_000,
  });
  await pageA
    .locator('label')
    .filter({ has: pageA.getByRole('radio', { name: /Remove all data from this device/i }) })
    .click();
  await pageA.getByRole('button', { name: 'Sign out', exact: true }).click();
  const confirmDialog = pageA.getByRole('alertdialog');
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByRole('button', { name: /Sign out & remove data/i }).click();
  await expect(pageA.getByText('Local only — your data stays on this device.')).toBeVisible({
    timeout: 30_000,
  });
}

test.describe('WIPE-EPOCH: no tab keeps session data from before a data wipe', () => {
  test('a tab that left the app before the wipe comes back with Back and forgets its pre-wipe pages', async ({
    page: pageA,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await signInAndOpenAccount(pageA, testInfo, 'wels', 2);

    const pageB = await context.newPage();
    await startRerunWithOneAnswer(pageB);
    await buildStack(pageB);
    await expectStackBackLabel(pageB);
    expect((await readDraft(pageB))?.focus).toBe('strength');
    // Marks this document, so the test can tell a back/forward cache restore from a new page load.
    await pageB.evaluate(() => {
      (window as unknown as { wipeEpochDocument?: boolean }).wipeEpochDocument = true;
    });

    // Page B leaves the app for another site, then page A removes the device's data.
    await pageB.goto('about:blank');
    await signOutRemovingData(pageA);

    await pageB.goBack();
    await expect(pageB.getByRole('heading', { level: 1, name: 'Strength Score' })).toBeVisible({
      timeout: 30_000,
    });
    const restored = await pageB.evaluate(
      () => (window as unknown as { wipeEpochDocument?: boolean }).wipeEpochDocument === true,
    );
    testInfo.annotations.push({
      type: 'return path',
      description: restored ? 'back/forward cache restore' : 'new page load',
    });

    await expect(backControl(pageB)).toHaveAttribute('data-back-source', 'fallback');
    await expect(backControl(pageB)).toHaveAttribute('aria-label', 'Back to Progress');
    expect(await readDraft(pageB)).toBeNull();
    const stack = (await readNavStack(pageB)) ?? [];
    expect(stack.map((entry) => entry.pathname)).not.toContain('/progress/volume');
    expect(stack.filter((entry) => entry.title !== null)).toEqual([]);
  });

  test('an onboarding draft open in another tab during the wipe is gone, also after Reload', async ({
    page: pageA,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await signInAndOpenAccount(pageA, testInfo, 'wedr', 3);

    const pageB = await context.newPage();
    await startRerunWithOneAnswer(pageB);

    await signOutRemovingData(pageA);

    // Without a tap in page B: its setup starts over on the first step and its draft is gone.
    await expect.poll(async () => readDraft(pageB), { timeout: 2_000 }).toBeNull();
    await expect(pageB).toHaveURL(/\/onboarding\/units$/);
    await expect(pageB.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible();

    await pageB.reload();
    await expect(pageB.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible({
      timeout: 30_000,
    });
    expect((await readDraft(pageB))?.focus ?? null).not.toBe('strength');
    await pageB.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(pageB.getByRole('heading', { level: 1, name: 'Your focus' })).toBeVisible();
    await expect(pageB.getByRole('radio', { name: /^Strength training/ })).not.toBeChecked();
  });

  test('the wiping tab keeps a new stack and answer, then loses both after a missed second wipe', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await signInAndOpenAccount(page, testInfo, 'wepost', 4);
    await signOutRemovingData(page);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    if (await sidebar.isVisible()) {
      await sidebar.getByRole('link', { name: 'Settings', exact: true }).click();
    } else {
      await page
        .getByRole('navigation', { name: 'Bottom navigation' })
        .getByRole('link', { name: 'More', exact: true })
        .click();
      await page
        .getByRole('main')
        .getByRole('link', { name: 'Settings Units, diary and training' })
        .click();
    }
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: /^Wellbeing/ })
      .click();
    await answerSetup(page);
    await page.reload();
    await expect(page.getByRole('radio', { name: /^Strength training/ })).toBeChecked();
    expect((await readDraft(page))?.focus).toBe('strength');
    const paths = (await readNavStack(page))?.map((entry) => entry.pathname);
    expect(paths).toContain('/settings/wellbeing');
    expect(paths).not.toContain('/account/signout');

    await page.goto('about:blank');
    const other = await context.newPage();
    await signInAndOpenAccount(other, testInfo, 'wesecond', 5);
    await signOutRemovingData(other);
    await page.goBack();
    await expect(
      page.getByRole('heading', { level: 1, name: /^(Units|Your focus)$/ }),
    ).toBeVisible();
    expect((await readDraft(page))?.focus).not.toBe('strength');
    expect((await readNavStack(page))?.map((entry) => entry.pathname) ?? []).not.toContain(
      '/settings/wellbeing',
    );
    if (await page.getByRole('heading', { name: 'Units' }).isVisible()) {
      await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await expect(page.getByRole('radio', { name: /^Strength training/ })).not.toBeChecked();
  });

  test('a plain reload and a second tab, with no wipe, keep the stack and the draft', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedRecords(page, RETURNING_SETTINGS);

    await buildStack(page);
    await expectStackBackLabel(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Strength Score' })).toBeVisible({
      timeout: 30_000,
    });
    await expectStackBackLabel(page);

    await startRerunWithOneAnswer(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Your focus' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('radio', { name: /^Strength training/ })).toBeChecked();
    expect((await readDraft(page))?.focus).toBe('strength');

    // A second tab that loads in the same epoch adopts it, so this tab keeps its draft at its next reload.
    const second = await page.context().newPage();
    await second.goto('/today');
    await expect(second.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 30_000,
    });
    await second.close();
    await page.reload();
    await expect(page.getByRole('radio', { name: /^Strength training/ })).toBeChecked({
      timeout: 30_000,
    });
    expect((await readDraft(page))?.focus).toBe('strength');
  });
});
