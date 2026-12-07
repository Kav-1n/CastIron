import { expect, expectNoAxeViolations, test } from './support/test';

const IPHONE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test.describe('install prompts on the welcome screen (ON-4)', () => {
  test('[ON-4] a synthetic beforeinstallprompt shows Install Castiron and the button asks the browser once', async ({
    page,
  }) => {
    // Like a real browser: the event arrives while the page is still loading, before the welcome screen has mounted.
    // DOMContentLoaded fires after the entry module ran, so the boot listener is already there to keep the event.
    await page.addInitScript(() => {
      window.addEventListener('DOMContentLoaded', () => {
        const event = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(event, {
          prompt: () => {
            Object.assign(window, {
              installPrompted: ((window as { installPrompted?: number }).installPrompted ?? 0) + 1,
            });
            return Promise.resolve();
          },
          userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
        });
        window.dispatchEvent(event);
      });
    });
    await page.goto('/welcome');
    await expect(page.getByRole('heading', { level: 1, name: 'Castiron' })).toBeVisible();

    const install = page.getByRole('button', { name: 'Install Castiron' });
    await expect(install).toBeVisible();
    await expectNoAxeViolations(page);
    await install.click();
    await expect
      .poll(() => page.evaluate(() => (window as { installPrompted?: number }).installPrompted))
      .toBe(1);
    // A kept event works once, so the button goes away.
    await expect(install).toBeHidden();
  });

  test('[ON-4] a browser that never fires beforeinstallprompt shows no install button', async ({
    page,
  }) => {
    await page.goto('/welcome');
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Install Castiron' })).toBeHidden();
  });

  test.describe('Safari on iPhone', () => {
    test.use({ userAgent: IPHONE_SAFARI_UA });

    test('[ON-4] shows the Home Screen tip and the Share steps', async ({ page }) => {
      await page.goto('/welcome');
      await expect(
        page.getByText("Add to Home Screen to keep your data safe from Safari's 7-day cleanup."),
      ).toBeVisible();
      const how = page.getByRole('button', { name: 'How to install' });
      await expect(how).toHaveAttribute('aria-expanded', 'false');
      await how.click();
      await expect(how).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText(/Choose Add to Home Screen/)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
});
