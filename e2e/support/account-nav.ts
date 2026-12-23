import type { Page } from '@playwright/test';
import { expect } from './test';

export type AccountFlowName = 'delete' | 'kit' | 'passphrase' | 'reset' | 'sessions' | 'signout';

const FLOW_LINK: Readonly<Record<AccountFlowName, RegExp>> = {
  delete: /^Delete account/i,
  kit: /^Verify or rotate recovery kit/i,
  passphrase: /^Change passphrase/i,
  reset: /^Reset encrypted account/i,
  sessions: /^Active sessions & devices/i,
  signout: /^Sign out/i,
};

/**
 * Dismisses any visible notification toasts so they cannot intercept pointer clicks on small viewports. A toast that
 * goes away by itself before the click lands counts as dismissed; a click that leaves it on screen fails the caller.
 */
export async function dismissToasts(page: Page): Promise<void> {
  const dismiss = page.getByRole('button', { name: 'Dismiss notification' });
  for (let i = 0; i < 3; i += 1) {
    // A handle, not the locator: a locator click whose toast times itself out waits for another toast that may never come.
    const [button] = await dismiss.elementHandles();
    if (!button) break;
    try {
      await button.click();
    } catch (error) {
      if (await button.evaluate((el) => el.isConnected)) throw error;
      continue;
    }
    // Checked at once, without waiting: the app removes a dismissed toast while it handles the click, and a toast that
    // is still there now would only be leaving by its own timer.
    expect(
      await button.evaluate((el) => el.isConnected),
      'the click did not dismiss the toast',
    ).toBe(false);
  }
  await expect(dismiss).toHaveCount(0);
}

/**
 * Navigates in-app to `/account` without a full document reload (TEST-AS177). Full `page.goto` calls after sign-up
 * reboot the app and can tear down an in-flight `account-*.js` import or `crypto.worker` load on WebKit.
 */
export async function openAccount(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await dismissToasts(page);

  const heading = page.getByRole('heading', { level: 1, name: /Account & Sync/i });
  const back = page.getByRole('link', { name: /Back to Account/i });
  const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
  const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
  await expect(heading.or(back).or(bottomNav).or(sidebar).first()).toBeVisible({
    timeout: 30_000,
  });

  if (await heading.isVisible()) return;
  if (await back.isVisible()) {
    await back.click({ timeout: 10_000 });
  } else if (await bottomNav.isVisible()) {
    await bottomNav.getByRole('link', { name: 'More', exact: true }).click({ timeout: 10_000 });
    await page
      .getByRole('main')
      .getByRole('link', { name: /Account & Sync/i })
      .click({ timeout: 10_000 });
  } else {
    await sidebar.getByRole('link', { name: 'Account', exact: true }).click({ timeout: 10_000 });
  }
  await expect(heading).toBeVisible({ timeout: 30_000 });
}

/** Navigates in-app from any screen to `/account/<flow>` via `/account` without a full document reload. */
export async function openAccountFlow(
  page: Page,
  flow: AccountFlowName,
  heading: string,
): Promise<void> {
  await openAccount(page);
  await dismissToasts(page);
  const link = page.getByRole('main').getByRole('link', { name: FLOW_LINK[flow] });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
    timeout: 30_000,
  });
}

/** Navigates in-app to `/today` through the bottom bar or desktop sidebar without a full document reload. */
export async function openToday(page: Page): Promise<void> {
  await dismissToasts(page);
  const heading = page.getByRole('heading', { level: 1, name: /^Today/ });
  const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
  const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
  await expect(heading.or(bottomNav).or(sidebar).first()).toBeVisible({ timeout: 30_000 });
  if (await heading.isVisible()) return;
  if (await bottomNav.isVisible()) {
    await bottomNav.getByRole('link', { name: 'Today', exact: true }).click({ timeout: 10_000 });
  } else {
    await sidebar.getByRole('link', { name: 'Today', exact: true }).click({ timeout: 10_000 });
  }
  await expect(heading).toBeVisible({ timeout: 30_000 });
}
