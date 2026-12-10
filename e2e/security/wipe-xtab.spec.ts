import type { Page } from '@playwright/test';
import { readNavStack } from '../fixtures/nav-stack';
import { createAccountViaUi, uniqueCredentials } from '../support/accounts';
import { seedRecords } from '../support/seed';
import { expect, test } from '../support/test';

/**
 * K110 (WIPE-XTAB): when one tab runs "Sign out, remove data", every other open tab of the app in
 * the same browser profile clears its own navigation stack (in memory and in `sessionStorage`)
 * within ~1 s without a reload or tap, while a plain sign-out that keeps local data leaves other
 * tabs' stacks untouched.
 */

test.use({ serviceWorkers: 'block' });

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

/**
 * Builds a multi-page navigation stack in `pageB` ending on `/progress/strength` (whose fixed
 * fallback back label is "Progress"), coming from `/progress` -> `/progress/volume` ("Volume &
 * Freshness") so the live stack-backed label differs visibly from the fallback label.
 */
async function buildOtherTabStack(pageB: Page): Promise<void> {
  await pageB.goto('/progress');
  await expect(pageB.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
    timeout: 30_000,
  });

  const progressNav = pageB.getByRole('navigation', { name: 'Progress sections' });
  await progressNav.getByRole('link', { name: 'Volume', exact: true }).click();
  await expect(pageB.getByRole('heading', { level: 1, name: 'Volume & Freshness' })).toBeVisible({
    timeout: 20_000,
  });

  await progressNav.getByRole('link', { name: 'Strength Score', exact: true }).click();
  await expect(pageB.getByRole('heading', { level: 1, name: 'Strength Score' })).toBeVisible({
    timeout: 20_000,
  });
}

test.describe('K110 cross-tab navigation stack wipe', () => {
  test('[K110] "Sign out, remove data" clears another open tab stack and back label within 2 s', async ({
    page: pageA,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await seedRecords(pageA, RETURNING_SETTINGS);
    const creds = uniqueCredentials(testInfo, { prefix: 'xtwp' });
    await createAccountViaUi(pageA, creds, { testInfo, ipSlot: 0 });

    const pageB = await context.newPage();
    await buildOtherTabStack(pageB);

    const stackBefore = await readNavStack(pageB);
    expect(stackBefore).not.toBeNull();
    expect(
      (stackBefore ?? []).filter((entry) => entry.title !== null).length,
    ).toBeGreaterThanOrEqual(2);
    expect(stackBefore?.map((entry) => entry.pathname)).toEqual([
      '/progress',
      '/progress/volume',
      '/progress/strength',
    ]);

    const backControl = pageB.getByRole('main').locator('a[data-back-source]').first();
    await expect(backControl).toBeVisible();
    await expect(backControl).toHaveAttribute('data-back-source', 'stack');
    await expect(backControl).toHaveAttribute('aria-label', 'Back to Volume & Freshness');

    // Run "Sign out, remove data" in page A.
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

    // Without reloading or interacting with page B, its stack and back label clear within 2 s.
    await expect
      .poll(
        async () => {
          const stack = await readNavStack(pageB);
          return stack === null || (stack.length === 1 && stack[0]?.title === null);
        },
        {
          timeout: 2_000,
          message: 'page B castiron.navStack.v1 is gone or holds only the current empty entry',
        },
      )
      .toBe(true);

    await expect(backControl).toHaveAttribute('data-back-source', 'fallback', { timeout: 2_000 });
    await expect(backControl).toHaveAttribute('aria-label', 'Back to Progress', { timeout: 2_000 });
  });

  test('[K110] plain sign-out keeping local data leaves another open tab stack intact', async ({
    page: pageA,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await seedRecords(pageA, RETURNING_SETTINGS);
    const creds = uniqueCredentials(testInfo, { prefix: 'xtkp' });
    await createAccountViaUi(pageA, creds, { testInfo, ipSlot: 1 });

    const pageB = await context.newPage();
    await buildOtherTabStack(pageB);

    const stackBefore = await readNavStack(pageB);
    expect(stackBefore?.map((entry) => entry.pathname)).toEqual([
      '/progress',
      '/progress/volume',
      '/progress/strength',
    ]);
    const backControl = pageB.getByRole('main').locator('a[data-back-source]').first();
    await expect(backControl).toHaveAttribute('data-back-source', 'stack');
    await expect(backControl).toHaveAttribute('aria-label', 'Back to Volume & Freshness');

    // Run plain sign-out (keeping local data) in page A.
    await pageA
      .getByRole('main')
      .getByRole('link', { name: /^Sign out/i })
      .click();
    await expect(pageA.getByRole('heading', { level: 1, name: /Sign Out/i })).toBeVisible({
      timeout: 20_000,
    });
    await pageA.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(pageA.getByText(/remain stored on this device/)).toBeVisible({ timeout: 30_000 });

    // Allow any cross-tab signals to arrive, then confirm page B's stack and back label stayed.
    await pageB.waitForTimeout(500);
    expect(await readNavStack(pageB)).toEqual(stackBefore);
    await expect(backControl).toHaveAttribute('data-back-source', 'stack');
    await expect(backControl).toHaveAttribute('aria-label', 'Back to Volume & Freshness');
  });
});
