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

const FLOW_LINK: Readonly<Record<string, RegExp>> = {
  delete: /^Delete account/i,
  reset: /^Reset encrypted account/i,
  signout: /^Sign out/i,
};

async function dismissToasts(page: Page): Promise<void> {
  const dismiss = page.getByRole('button', { name: 'Dismiss notification' });
  for (let i = 0; i < 3; i += 1) {
    if (
      !(await dismiss
        .first()
        .isVisible()
        .catch(() => false))
    )
      break;
    await dismiss
      .first()
      .click({ timeout: 2_000 })
      .catch(() => undefined);
  }
}

/**
 * Navigates in-app to `/account` without a full document reload (TEST-AS177). Full `page.goto` calls after sign-up
 * reboot the app and can tear down an in-flight `account-*.js` import or `crypto.worker` load on WebKit.
 */
async function openAccount(page: Page): Promise<void> {
  await setTextScale(page, 1);
  await dismissToasts(page);
  const heading = page.getByRole('heading', { level: 1, name: /Account & Sync/i });
  if (!(await heading.isVisible().catch(() => false))) {
    const back = page.getByRole('link', { name: /Back to Account/i });
    if (await back.isVisible().catch(() => false)) {
      await back.click();
    } else {
      const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
      if (await bottomNav.isVisible().catch(() => false)) {
        await bottomNav.getByRole('link', { name: 'More', exact: true }).click();
        await page
          .getByRole('main')
          .getByRole('link', { name: /Account & Sync/i })
          .click();
      } else {
        await page
          .getByRole('complementary', { name: 'Sidebar navigation' })
          .getByRole('link', { name: 'Account & Sync', exact: true })
          .click();
      }
    }
    await expect(heading).toBeVisible({ timeout: 30_000 });
  }
}

async function openFlow(page: Page, flow: string, heading: string): Promise<void> {
  const linkName = FLOW_LINK[flow];
  if (linkName === undefined) throw new Error(`Unknown account flow: ${flow}`);
  await openAccount(page);
  await dismissToasts(page);
  const link = page.getByRole('main').getByRole('link', { name: linkName });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await link.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
    timeout: 30_000,
  });
}

/**
 * Q3F-1s fix round captures: set `Q3F_SHOTS_DIR` to save the open dialog in dark and light (off in CI).
 * Not a visual regression check; the review asked for before and after pictures.
 */
const SHOTS_DIR = process.env['Q3F_SHOTS_DIR'] ?? '';
/** WebKit's screenshot injects a <style> the app's CSP refuses (see e2e/visual/playwright.visual.config.ts). */
test.use(SHOTS_DIR ? { bypassCSP: true } : {});

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS_DIR) return;
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    // Let the theme's colour transitions start (two frames), then finish, before the picture.
    await page.evaluate(async () => {
      for (let i = 0; i < 2; i += 1) await new Promise((r) => requestAnimationFrame(r));
      await Promise.all(document.getAnimations().map((a) => a.finished));
    });
    await page.screenshot({ path: `${SHOTS_DIR}/${name}-${colorScheme}.png` });
  }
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

/** Q3F-1s fix round (item 4): every footer button's label stays inside its button. */
async function expectLabelsInsideButtons(page: Page): Promise<void> {
  const spills = await page
    .getByRole('alertdialog')
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.flatMap((button) => {
        const outer = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const text = range.getBoundingClientRect();
        const inside =
          text.left >= outer.left - 0.5 &&
          text.right <= outer.right + 0.5 &&
          text.top >= outer.top - 0.5 &&
          text.bottom <= outer.bottom + 0.5;
        return inside
          ? []
          : [
              `"${button.textContent}" text ${String(Math.round(text.left))}-${String(Math.round(text.right))}` +
                ` vs button ${String(Math.round(outer.left))}-${String(Math.round(outer.right))}`,
            ];
      }),
    );
  expect(spills, 'button labels that spill out of their button').toEqual([]);
}

async function deleteDialogOpen(
  page: Page,
  creds: AccountCredentials,
  textScale = 1,
): Promise<void> {
  await openFlow(page, 'delete', 'Delete Account');
  // Q3F-1s fix round: scale the text before the dialog opens, as a user with large text would have it.
  if (textScale !== 1) await setTextScale(page, textScale);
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
    await openAccount(page);
    await expect(page.getByText(`@${creds.username}`)).toBeVisible({ timeout: 30_000 });
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
  });

  test('[AC-4] [Q3-1s-6] the remove-data dialog counts unsynced changes and Sync now clears them', async ({
    page,
  }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page, info, 'rmv');

    // Refuse pushes with a 400 so a new change stays queued. A 400 is not retried by waiting (the engine shows Needs
    // attention and Sync now stays offered), so nothing can push the change between the unroute and the click. A 500
    // was retried on the engine's own backoff, which could send the change first, remove the button and leave the
    // click waiting (fix round 2, minor 2).
    await page.route(/\/api\/sync\/push/, (route) =>
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'bad_request', message: 'Bad request' } }),
      }),
    );
    // Log a real water change in-app (no `page.goto` or `seedRecords` reload) so the already-running sync engine tries
    // to push it, hits the 400 route, and keeps 1 unsynced change queued without cancelling any lazy load on WebKit
    // (TEST-AS177).
    const pushRefused = page.waitForResponse(
      (res) => res.url().includes('/api/sync/push') && res.status() === 400,
      { timeout: 30_000 },
    );
    await page
      .getByRole('navigation', { name: 'Bottom navigation' })
      .getByRole('link', { name: 'Today', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 30_000,
    });
    const addWater = page.getByRole('button', { name: /^Add .* water$/ }).first();
    await expect(addWater).toBeVisible({ timeout: 30_000 });
    await addWater.click();
    await pushRefused;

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
    await expect(dialog.getByRole('status')).toHaveText(
      "Castiron sent something the server couldn't read. " +
        'Try again; if it keeps happening, copy a report from Diagnostics.',
    );
    await expectNoAxeViolations(page, DIALOG_AXE);
    await shot(page, 'signout-remove-pending-390');

    await page.unroute(/\/api\/sync\/push/);
    await dialog.getByRole('button', { name: 'Sync now' }).click();
    await expect(dialog.getByTestId('signout-pending')).toHaveText(
      'Everything else is backed up to your account.',
      { timeout: 60_000 },
    );
    await shot(page, 'signout-remove-uptodate-390');

    // Q3F-1s fix round (items 1 and 2): with nothing pending, a failed sync is not "backed up".
    await page.route(/\/api\/sync\/pull/, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'server_error', message: 'Server error' } }),
      }),
    );
    await page.context().setOffline(true);
    await expect(dialog.getByRole('status')).toHaveText(
      "You're offline. Reconnect to sync before removing data.",
    );
    await expect(dialog.getByTestId('signout-pending')).toHaveText(
      "Castiron can't confirm everything on this device is backed up while you're offline.",
    );
    await page.context().setOffline(false);
    await expect(dialog.getByRole('status')).toHaveText(
      "Couldn't reach the sync server. Try again in a moment.",
      { timeout: 60_000 },
    );
    await expect(dialog.getByTestId('signout-pending')).toHaveText(
      "The last sync didn't finish, so recent changes on this device may not be backed up.",
    );
    await expect(dialog.getByRole('button', { name: 'Sync now' })).toBeEnabled();
    await expectNoAxeViolations(page, DIALOG_AXE);
    await shot(page, 'signout-remove-failed-390');
    await page.unroute(/\/api\/sync\/pull/);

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

      // The delete dialog, the longest body, too, opened with the text already at 200%.
      await deleteDialogOpen(page, creds, 2);
      await expectActionsOnScreen(page);
      await expectLabelsInsideButtons(page);
      if (size.width === 320) await shot(page, 'delete-confirm-320-text200');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden();
      await setTextScale(page, 1);
    }
  });
});
