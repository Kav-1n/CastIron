import type { Page, Route } from '@playwright/test';
import { expect, test } from './support/test';

/**
 * FIX-ONBOARDING-FOOTER: a tap or click on an onboarding footer button must not be lost when lazy
 * step content replaces its loading skeleton. Keeping the footer pinned at the same viewport
 * coordinates in both states guarantees a press that straddles the content commit still fires.
 */

test.use({ serviceWorkers: 'block' });

async function holdChunk(page: Page, pattern: RegExp): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route: Route) => {
    await gate;
    await route.continue();
  });
  return release;
}

test.describe('onboarding footer stability across loading states', () => {
  test('a press on "Not now" across ProgramOnboardingStep load still advances with 0 px footer jump', async ({
    page,
  }) => {
    const release = await holdChunk(page, /\/assets\/ProgramOnboardingStep-[^/]+\.js/);

    await page.goto('/onboarding/program');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeVisible();
    // Confirm the step is still on its loading skeleton while the chunk is held.
    await expect(page.getByText('Recommended for you')).toHaveCount(0);

    const footer = page.locator('form footer');
    const notNow = page.getByRole('button', { name: 'Not now', exact: true });
    await expect(notNow).toBeVisible();

    const footerBefore = await footer.boundingBox();
    const buttonBefore = await notNow.boundingBox();
    expect(footerBefore).not.toBeNull();
    expect(buttonBefore).not.toBeNull();
    if (!footerBefore || !buttonBefore) return;

    const clickX = buttonBefore.x + buttonBefore.width / 2;
    const clickY = buttonBefore.y + buttonBefore.height / 2;

    // Press pointer down while the loading skeleton is showing.
    await page.mouse.move(clickX, clickY);
    await page.mouse.down();

    // Release the lazy chunk and wait for the real step content to commit.
    release();
    await expect(page.getByText('Recommended for you')).toBeVisible({ timeout: 15_000 });

    const footerAfter = await footer.boundingBox();
    expect(footerAfter).not.toBeNull();

    // Release the pointer at the exact same coordinates where pointerdown happened.
    await page.mouse.up();

    // The press must still complete and advance to the summary step.
    await expect(page).toHaveURL(/\/onboarding\/summary$/);

    // Footer coordinates must not have jumped across the skeleton -> content commit.
    if (footerAfter) {
      expect(Math.abs(footerAfter.y - footerBefore.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(footerAfter.height - footerBefore.height)).toBeLessThanOrEqual(1);
    }
  });

  test('Profile step footer stays in the same viewport position when ProfileFields replaces its skeleton', async ({
    page,
  }) => {
    const release = await holdChunk(page, /\/assets\/ProfileFields-[^/]+\.js/);

    await page.goto('/onboarding/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
    await expect(page.getByText('Sex used for the energy equation')).toHaveCount(0);

    const footer = page.locator('form footer');
    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    await expect(nextBtn).toBeVisible();

    const footerBefore = await footer.boundingBox();
    expect(footerBefore).not.toBeNull();
    if (!footerBefore) return;

    release();
    await expect(page.getByText('Sex used for the energy equation')).toBeVisible({
      timeout: 15_000,
    });

    const footerAfter = await footer.boundingBox();
    expect(footerAfter).not.toBeNull();
    if (footerAfter) {
      expect(Math.abs(footerAfter.y - footerBefore.y)).toBeLessThanOrEqual(1);
    }
  });
});
