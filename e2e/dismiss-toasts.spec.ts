import { dismissToasts } from './support/account-nav';
import { expect, test } from './support/test';

// The helper against a stand-in toast, so that the order of events is forced rather than left to a real toast's timer.
const BUTTON = '<button aria-label="Dismiss notification">x</button>';

test.describe('dismissToasts', () => {
  test('counts a toast that goes away between the check and the click as dismissed', async ({
    page,
  }) => {
    // The button never stops moving, so the click cannot land before the button removes itself.
    await page.setContent(`
      <style>
        @keyframes slide { to { transform: translateX(200px); } }
        button { animation: slide 1s linear infinite alternate; }
      </style>
      ${BUTTON}
      <script>setTimeout(() => document.querySelector('button').remove(), 1000);</script>
    `);
    await expect(page.getByRole('button')).toBeVisible();
    await dismissToasts(page);
    await expect(page.getByRole('button')).toHaveCount(0);
  });

  test('fails when the click does nothing, even if the toast later leaves by itself', async ({
    page,
  }) => {
    await page.setContent(`
      ${BUTTON}
      <script>setTimeout(() => document.querySelector('button').remove(), 4000);</script>
    `);
    await expect(dismissToasts(page)).rejects.toThrow(/did not dismiss/);
  });

  test('fails when a toast stays on screen', async ({ page }) => {
    await page.setContent(BUTTON);
    await expect(dismissToasts(page)).rejects.toThrow(/did not dismiss/);
  });
});
