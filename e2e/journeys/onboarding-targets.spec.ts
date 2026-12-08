import { expect, expectNoAxeViolations, test } from '../support/journey';

/**
 * Journey 1: Onboarding & Targets (`ON-1`, `ON-2`, `ON-3`, `TG-1`, `TD-1`, `PG-3`).
 * Fresh install opens `/welcome` (no account prompt), completes setup in under 2 minutes, computes formula targets,
 * selects a starter program, and verifies Today renders both targets (remaining & consumed) and the first session.
 */
test.use({ serviceWorkers: 'block' });

test('[ON-1] [ON-2] [ON-3] [TG-1] [TD-1] [PG-3] fresh install onboarding creates targets and places first workout on Today', async ({
  page,
}) => {
  // End-to-end 6-step onboarding, program creation, and Today/axe verification needs slow timeout.
  test.slow();
  const startedMs = Date.now();

  await test.step('ON-1: fresh install opens /welcome without blocking on an account', async () => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Castiron' })).toBeVisible();
    await expect(page.getByText('Works offline, no account')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Get started' }).click();
    await expect(page).toHaveURL(/\/onboarding\/units$/);
  });

  await test.step('ON-2 & ON-3: complete all 6 onboarding steps with formula targets and a 3-day program', async () => {
    // Step 1: Units -> Metric
    await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /^Metric/ }) })
      .click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 2: Focus (Both is default)
    await expect(page).toHaveURL(/\/onboarding\/focus$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your focus' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 3: Profile
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('radio', { name: 'Female', exact: true }).focus();
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: /^Month/ }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('March');
    await page.keyboard.press('Enter');
    await page.getByLabel('Year', { exact: true }).fill('1994');
    await page.getByLabel('Height', { exact: true }).fill('168');
    await page.getByLabel('Weight', { exact: true }).fill('66');
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 4: Goal (Maintain default)
    await expect(page).toHaveURL(/\/onboarding\/goal$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 5: Program suggestion (ON-3)
    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeVisible();
    await expect(page.getByText('Full Body 3-day').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('radio', { name: '3', exact: true }).click();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Use this program', exact: true }).click();
  });

  let targetKcalText = '';
  await test.step('TG-1: summary shows formula targets, medical disclaimer, and chosen program', async () => {
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Your starting targets' }),
    ).toBeVisible();
    const energySummary = page.getByTestId('summary-energy');
    await expect(energySummary).toContainText(/kcal/);
    targetKcalText =
      ((await energySummary.textContent()) ?? '').match(/([\d,]+)\s*kcal/)?.[1] ?? '';
    expect(targetKcalText).not.toBe('');
    await expect(page.getByText(/not medical advice/i)).toBeVisible();
    await expect(page.getByTestId('onboarding-slot-summary')).toContainText('Full Body 3-day');
    const startBtn = page.getByRole('button', { name: 'Start using Castiron', exact: true });
    await expect(startBtn).toBeEnabled({ timeout: 15_000 });
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await expectNoAxeViolations(page);

    await startBtn.click();
    expect(Date.now() - startedMs).toBeLessThan(120_000);
  });

  await test.step('TD-1 & PG-3: Today displays remaining/consumed targets and today’s planned session', async () => {
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

    const nutritionCard = page.getByTestId('nutrition-card');
    await expect(nutritionCard).toBeVisible({ timeout: 15_000 });
    await expect(nutritionCard).toContainText(targetKcalText);
    await expect(nutritionCard).toContainText('kcal left');

    // Toggle between Remaining and Consumed view on Today (TD-1)
    const toggle = nutritionCard.getByRole('button', { name: 'Show remaining' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(nutritionCard).toContainText(`/ ${targetKcalText} kcal`);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    // First session from Full Body 3-day is ready to start on Today (PG-3)
    await expect(page.getByText(/Full Body 3-day/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /^Start /i }).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
