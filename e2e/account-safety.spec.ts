import type { Page } from '@playwright/test';
import {
  confirmRecoveryKit,
  createAccountViaUi,
  uniqueCredentials,
  waitForSyncStatus,
  type AccountCredentials,
} from './support/accounts';
import { applyClientIp } from './support/devices';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * Q3F-1s: the account-safety fixes from the Q3-1s audit (docs/qa/Q3-1s.md), in a real browser against the E2E
 * server. Delete asks first (Q3-1s-2), AlertDialog keeps its buttons on screen at 200% text (Q3-1s-3), the
 * remove-data dialog counts unsynced changes (Q3-1s-6), the reset phrase explains a mismatch (Q3-1s-7) and fits a
 * 320 px screen at 200% text (Q3-1s-8), and the new recovery kit cannot be left unconfirmed (Q3-1s-14).
 */

test.use({ serviceWorkers: 'block' });

/** Wrong passphrases print a resource error for the refused request. One pattern only (see test.ts). */
test.use({ allowedConsoleErrors: [/Failed to load resource:.*\/api\//] });

const RETURNING = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

/** Modal dialogs hide the page's landmarks and heading from the accessibility tree. */
const DIALOG_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

async function signUp(page: Page, info: Parameters<typeof uniqueCredentials>[0], prefix: string) {
  const creds = uniqueCredentials(info, { prefix });
  await seedRecords(page, RETURNING);
  await createAccountViaUi(page, creds, { testInfo: info, ipSlot: 0 });
  return creds;
}

async function openFlow(page: Page, flow: string, heading: string): Promise<void> {
  await page.goto(`/account/${flow}`);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
    timeout: 30_000,
  });
}

async function setTextScale(page: Page, scale: number): Promise<void> {
  await page.evaluate((value) => {
    document.documentElement.style.fontSize = value === 1 ? '' : `${String(value * 100)}%`;
  }, scale);
}

/** Every box of the dialog's footer buttons lies inside the viewport. */
async function expectActionsOnScreen(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('No viewport');
  // Measure after the dialog's entrance animation.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const buttons = page.getByRole('alertdialog').getByRole('button');
  const count = await buttons.count();
  expect(count).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < count; i += 1) {
    const box = await buttons.nth(i).boundingBox();
    expect(box, `button ${String(i)} has a box`).not.toBeNull();
    if (box === null) continue;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

async function deleteDialogOpen(page: Page, creds: AccountCredentials): Promise<void> {
  await openFlow(page, 'delete', 'Delete Account');
  await page.getByLabel('Current passphrase', { exact: true }).fill(creds.passphrase);
  await page.getByRole('button', { name: 'Delete account permanently' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 60_000 });
}

test.describe('account safety (Q3F-1s)', () => {
  test('[AC-4] [Q3-1s-2] Enter in the delete form opens a confirm dialog naming the account; Cancel keeps it', async ({
    page,
  }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const creds = await signUp(page, info, 'del');
    await applyClientIp(page.context(), info, 1);

    await openFlow(page, 'delete', 'Delete Account');
    // A wrong passphrase is refused on the page; no dialog.
    await page.getByLabel('Current passphrase', { exact: true }).fill('not my passphrase at all');
    await page.getByLabel('Current passphrase', { exact: true }).press('Enter');
    await expect(page.getByText("Current passphrase wasn't recognised.")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    // The right passphrase plus Enter asks first.
    await page.getByLabel('Current passphrase', { exact: true }).fill(creds.passphrase);
    await page.getByLabel('Current passphrase', { exact: true }).press('Enter');
    const dialog = page.getByRole('alertdialog', {
      name: `Delete @${creds.username} permanently?`,
    });
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByText("This can't be undone. It deletes:")).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_AXE);

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await page.goto('/account');
    await expect(page.getByText(`@${creds.username}`)).toBeVisible({ timeout: 30_000 });
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
  });

  test('[AC-4] [Q3-1s-6] the remove-data dialog counts unsynced changes and Sync now clears them', async ({
    page,
  }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page, info, 'rmv');

    // Refuse pushes so a new change stays queued (the engine retries; Sync now is still offered).
    await page.route(/\/api\/sync\/push/, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'server_error', message: 'Server error' } }),
      }),
    );
    await page.goto('/account');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
    await seedRecords(page, {
      waterLogs: [
        {
          id: '00000000-0000-4000-8000-0000000006a1',
          day: '2026-12-06',
          loggedAt: Date.parse('2026-12-06T12:00:00Z'),
          amount: { value: 250, unit: 'ml' },
        },
      ],
    });

    await openFlow(page, 'signout', 'Sign Out');
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
      .click();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Remove all data from this device?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('signout-pending')).toHaveText(
      /^\d+ changes? (hasn't|haven't) synced yet and will be lost\.$/,
      { timeout: 30_000 },
    );
    await expectNoAxeViolations(page, DIALOG_AXE);

    await page.unroute(/\/api\/sync\/push/);
    await dialog.getByRole('button', { name: 'Sync now' }).click();
    await expect(dialog.getByTestId('signout-pending')).toHaveText(
      'Everything else is backed up to your account.',
      { timeout: 60_000 },
    );
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });

  test('[AC-4] [Q3-1s-7] [Q3-1s-14] the reset phrase explains a mismatch, accepts any case, and the new kit cannot be left unconfirmed', async ({
    page,
  }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const creds = await signUp(page, info, 'rst');
    await applyClientIp(page.context(), info, 1);

    await openFlow(page, 'reset', 'Reset Account');
    await page
      .getByLabel('New passphrase', { exact: true })
      .fill('velvet cedar marrow copper orbit');
    const phrase = page.getByLabel('Confirmation phrase', { exact: true });
    await phrase.fill(`RESET ${creds.username.slice(0, -1)}`);
    await page.getByRole('button', { name: 'Reset encrypted account' }).click();
    await expect(
      page.getByText("That doesn't match. Type RESET, a space and your username exactly as shown."),
    ).toBeVisible();
    await expect(phrase).toHaveAttribute('aria-invalid', 'true');
    await expectNoAxeViolations(page);

    await phrase.fill(`reset ${creds.username}`);
    await expect(phrase).not.toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Reset encrypted account' }).click();
    await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });

    // Q3-1s-14: leaving the unconfirmed kit asks first.
    await page.getByRole('link', { name: /Back to Account/i }).click();
    const leave = page.getByRole('alertdialog', {
      name: 'Leave without confirming your recovery kit?',
    });
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: 'Stay and confirm' }).click();
    await expect(leave).toBeHidden();
    await confirmRecoveryKit(page, 'Confirm new recovery kit');
  });

  test('[AC-4] [Q3-1s-3] [Q3-1s-8] at 320 px and 390 px with 200% text the reset page fits and dialog actions stay reachable', async ({
    page,
  }, info) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const creds = await signUp(page, info, 'big');
    await applyClientIp(page.context(), info, 1);

    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);

      // Q3-1s-8: the reset page has no sideways scroll.
      await openFlow(page, 'reset', 'Reset Account');
      await setTextScale(page, 2);
      await expect(page.getByText(`RESET ${creds.username}`, { exact: true })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `reset page overflow at ${String(size.width)} px`).toBeLessThanOrEqual(0);

      // Q3-1s-3: the remove-data dialog's buttons are on screen and Cancel works.
      await openFlow(page, 'signout', 'Sign Out');
      await setTextScale(page, 2);
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
        .click();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectActionsOnScreen(page);
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden();

      // The delete dialog, the longest body, too.
      await deleteDialogOpen(page, creds);
      await setTextScale(page, 2);
      await expectActionsOnScreen(page);
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden();
      await setTextScale(page, 1);
    }
  });
});
