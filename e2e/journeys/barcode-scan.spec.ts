import { OFF_CHECK_LABEL_CODE, OFF_CHECK_LABEL_NAME } from '../fixtures/nutrition/off';
import { prepareFakeCameraFeed } from '../support/camera';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import { installNetworkGuard } from '../support/network';
import { localDay, returningSettings, seedJourney } from '../support/records';

/**
 * Journey 3: Barcode Scan end-to-end (`TD-2`, `FD-3`, `FD-4`, `PL-1`).
 * Chromium scans a bundled USDA Branded UPC shard via the fake camera feed; WebKit runs the same flow via manual
 * entry. Then both look up an unknown code via consented Open Food Facts stub (showing "Check the label" for
 * implausible values), go offline, and re-log the cached scanned product from Recents.
 */

const SHARD_GTIN = '0011110109569'; // Kroger "Cookies N' Cream Deluxe Ice Cream" in USDA shard 956
const SHARD_NAME = "Cookies N' Cream Deluxe Ice Cream";

const fakeCamera = await prepareFakeCameraFeed(SHARD_GTIN, 'q1-barcode-scan.y4m');

test.use({
  serviceWorkers: 'block',
  permissions: async ({ browserName }, use) => {
    await use(browserName === 'chromium' ? ['camera'] : []);
  },
  launchOptions: async ({ browserName }, use) => {
    await use(browserName === 'chromium' ? { args: fakeCamera.launchArgs } : {});
  },
});

test('[TD-2] [FD-3] [FD-4] [PL-1] scan from Today, consent to Open Food Facts with Check the label, and re-log offline', async ({
  page,
  context,
  browserName,
}, testInfo) => {
  // Barcode camera/manual shard scan, Open Food Facts consent lookup, and offline re-log need slow timeout.
  test.slow();
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:4963';
  const today = localDay();

  const network = await installNetworkGuard(context, {
    baseURL,
    initialProducts: { [OFF_CHECK_LABEL_CODE]: 'checkLabel' },
  });

  await seedJourney(page, { settings: [returningSettings()] });
  if (browserName === 'chromium') {
    // Only Step 1 uses the fake camera feed; Step 2 sets sessionStorage to simulate denied camera so manual entry stays undisturbed.
    await page.addInitScript(() => {
      try {
        if (sessionStorage.getItem('q1-manual-scan') === '1') {
          navigator.mediaDevices.getUserMedia = () =>
            Promise.reject(new DOMException('Camera paused for manual test', 'NotAllowedError'));
        }
      } catch {
        // Ignore opaque origins (for example initial about:blank).
      }
    });
  }

  await test.step('TD-2 & FD-3: open Scan barcode from Today and log bundled USDA shard hit', async () => {
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });
    await page
      .getByRole('group', { name: 'Quick actions' })
      .getByRole('button', { name: 'Scan barcode' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/scan`));

    if (browserName === 'chromium') {
      // Fake camera scans the EAN-13 frame automatically and finds the USDA shard food
      const result = page.getByTestId('scan-result');
      await expect(result.getByRole('heading', { name: new RegExp(SHARD_NAME) })).toBeVisible({
        timeout: 60_000,
      });
      await result.getByRole('button', { name: /^Add to / }).click();
    } else {
      const manualBtn = page.getByRole('button', { name: 'Enter barcode manually' });
      const field = page.getByRole('textbox', { name: 'Barcode number' });
      await expect(field.or(manualBtn)).toBeVisible({ timeout: 20_000 });
      if (!(await field.isVisible())) {
        await manualBtn.click({ timeout: 5_000 }).catch(() => undefined);
      }
      await expect(field).toBeVisible({ timeout: 20_000 });
      await field.fill(SHARD_GTIN);
      await field.press('Enter');
      const result = page.getByTestId('scan-result');
      await expect(result.getByRole('heading', { name: new RegExp(SHARD_NAME) })).toBeVisible({
        timeout: 20_000,
      });
      await result.getByRole('button', { name: /^Add to / }).click();
    }

    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${SHARD_NAME}`) }),
    ).toBeVisible();
    expect(network.off.all()).toBe(0);
  });

  await test.step('FD-3 & FD-4: unknown code asks Open Food Facts consent and shows Check the label on implausible macros', async () => {
    if (browserName === 'chromium') {
      await page.evaluate(() => {
        sessionStorage.setItem('q1-manual-scan', '1');
      });
    }
    await page.goto(`/food/${today}/scan`);
    await expect(page.getByTestId('scan-page')).toBeVisible({ timeout: 20_000 });
    const manualBtn = page.getByRole('button', { name: 'Enter barcode manually' });
    const field = page.getByRole('textbox', { name: 'Barcode number' });
    await expect(field.or(manualBtn)).toBeVisible({ timeout: 20_000 });
    if (!(await field.isVisible())) {
      await manualBtn.click({ timeout: 5_000 }).catch(() => undefined);
    }
    await expect(field).toBeVisible({ timeout: 20_000 });
    await field.fill(OFF_CHECK_LABEL_CODE);
    await field.press('Enter');

    const consent = page.getByTestId('off-consent');
    await expect(consent).toBeVisible({ timeout: 20_000 });
    expect(network.off.all()).toBe(0);
    await consent.getByRole('button', { name: 'Look up once' }).click();

    const result = page.getByTestId('scan-result');
    await expect(result.getByRole('heading', { name: OFF_CHECK_LABEL_NAME })).toBeVisible({
      timeout: 20_000,
    });
    await expect(result.getByText('Check the label')).toBeVisible();
    await expect(result).toContainText('Open Database License (ODbL)');
    const width = page.viewportSize()?.width ?? 0;
    await expectNoAxeViolations(page, {
      disableRules: width >= 1024 ? ['landmark-one-main', 'page-has-heading-one'] : [],
    });

    await result.getByRole('button', { name: /^Add to / }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${OFF_CHECK_LABEL_NAME}`) }),
    ).toBeVisible();
    expect(network.off.products).toHaveLength(1);
    expect(network.off.unstubbed).toEqual([]);
    expect(network.unexpectedExternal).toEqual([]);
  });

  await test.step('PL-1: offline, the scanned product is in Recents and can be logged again', async () => {
    await page.getByRole('button', { name: 'Add food to Breakfast' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add`));
    await page.getByRole('tab', { name: 'Recent' }).click();
    const panel = page.getByRole('tabpanel', { name: 'Recent' });
    await expect(panel).toBeVisible({ timeout: 15_000 });
    const recRow = panel.getByRole('button', { name: new RegExp(`^${OFF_CHECK_LABEL_NAME}`) });
    await expect(recRow).toBeVisible({ timeout: 15_000 });
    await context.setOffline(true);
    await recRow.click();

    const picker = page.getByRole('form', {
      name: new RegExp(`^Serving of ${OFF_CHECK_LABEL_NAME}`),
    });
    await expect(picker).toBeVisible();
    await picker.getByRole('button', { name: /^Add to / }).click();
    await expect(
      page
        .getByRole('region', { name: 'Notifications' })
        .getByText(new RegExp(`^Added ${OFF_CHECK_LABEL_NAME}`))
        .last(),
    ).toBeVisible();
    expect(network.off.products).toHaveLength(1);
    await context.setOffline(false);
  });
});
