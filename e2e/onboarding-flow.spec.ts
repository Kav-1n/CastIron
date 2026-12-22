import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, test } from './support/test';

/** Picks Metric on the units step and continues, so the profile fields are plain centimetres and kilograms. */
async function chooseMetric(page: Page): Promise<void> {
  await page.goto('/onboarding/units');
  await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible();
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: /^Metric/ }) })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding\/focus$/);
}

/** Reads every row of one IndexedDB store, through the platform API so the spec needs no app imports. */
async function readTable(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return page.evaluate<Record<string, unknown>[], string>(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          reject(new Error('open failed'));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => {
            db.close();
            resolve(request.result as Record<string, unknown>[]);
          };
          request.onerror = () => {
            reject(new Error('read failed'));
          };
        };
      }),
    table,
  );
}

/** Presses Next with the keyboard (focus, then Enter), as a keyboard-only user would. */
async function nextByKeyboard(page: Page, label = 'Next'): Promise<void> {
  await page.getByRole('button', { name: label, exact: true }).focus();
  await page.keyboard.press('Enter');
}

interface Answers {
  readonly sex: string;
  readonly month: string;
  readonly year: string;
  readonly height: string;
  readonly weight: string;
}

const ANSWERS: Answers = {
  sex: 'Female',
  month: 'March',
  year: '1990',
  height: '165',
  weight: '70',
};

/** Answers the four required profile questions with the keyboard only. */
async function answerProfileByKeyboard(page: Page, answers: Answers = ANSWERS): Promise<void> {
  await page.getByRole('radio', { name: answers.sex, exact: true }).focus();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: /^Month/ }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type(answers.month);
  await page.keyboard.press('Enter');
  await page.getByLabel('Year', { exact: true }).focus();
  await page.keyboard.type(answers.year);
  await page.getByLabel('Height', { exact: true }).focus();
  await page.keyboard.type(answers.height);
  await page.getByLabel('Weight', { exact: true }).focus();
  await page.keyboard.type(answers.weight);
}

test.describe('onboarding flow (ON-1, ON-2)', () => {
  test('[ON-1] a fresh install opens the welcome screen with no app chrome and three ways in', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Castiron' })).toBeVisible();
    await expect(page.getByText('Works offline, no account')).toBeVisible();
    await expect(page.getByText('Free forever, zero ads')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'I already have an account' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Skip setup and go straight to app' }),
    ).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toBeHidden();
    await expect(page.getByRole('complementary', { name: 'Sidebar navigation' })).toBeHidden();
    await expectNoAxeViolations(page);
  });

  test('[ON-1] Skip setup lands on Today with targets off and does not show the welcome screen again', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Skip setup and go straight to app' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect.poll(async () => (await readTable(page, 'settings')).length).toBe(1);
    const settings = (await readTable(page, 'settings'))[0];
    expect(typeof settings?.onboardingCompletedAt).toBe('number');
    const targets = await readTable(page, 'targets');
    expect(targets).toHaveLength(1);
    expect(['off', 'track']).toContain(targets[0]?.mode);

    await page.goto('/');
    await expect(page).toHaveURL(/\/today$/);
  });

  test('[ON-2] six steps, at most four required questions each, focus on the heading, and a keyboard-only run writes targets, a check-in and a weight', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    await nextByKeyboard(page, 'Get started');

    // Step 1 of 6: units.
    await expect(page).toHaveURL(/\/onboarding\/units$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeFocused();
    await expect(page.getByRole('progressbar', { name: 'Step 1 of 6' })).toBeVisible();
    await expect(page.getByTestId('units-example')).toContainText('176.4 lb · 5 ft 10 in');
    await page.getByRole('radio', { name: /^Metric/ }).focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('units-example')).toContainText('80.0 kg · 178 cm');
    await nextByKeyboard(page);

    // Step 2 of 6: focus.
    await expect(page).toHaveURL(/\/onboarding\/focus$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your focus' })).toBeFocused();
    await expect(page.getByRole('progressbar', { name: 'Step 2 of 6' })).toBeVisible();
    await nextByKeyboard(page);

    // Step 3 of 6: the profile, with at most four required questions.
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeFocused();
    await expect(page.getByRole('progressbar', { name: 'Step 3 of 6' })).toBeVisible();
    expect(await page.locator('[data-required-question]').count()).toBeLessThanOrEqual(4);
    await expect(
      page.getByRole('radiogroup', { name: 'Activity level' }),
    ).toHaveAccessibleDescription('Includes your normal daily movement and planned workouts.');
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    await answerProfileByKeyboard(page);
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
    await nextByKeyboard(page);

    // Step 4 of 6: the goal (Maintain is the default).
    await expect(page).toHaveURL(/\/onboarding\/goal$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your goal' })).toBeFocused();
    await expect(page.getByRole('progressbar', { name: 'Step 4 of 6' })).toBeVisible();
    await nextByKeyboard(page);

    // Step 5 of 6: starter program (pass with Not now in ON-2 flow).
    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeFocused();
    await expect(page.getByRole('progressbar', { name: 'Step 5 of 6' })).toBeVisible();
    await nextByKeyboard(page, 'Not now');

    // Step 6 of 6: the summary and the disclaimer.
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Your starting targets' }),
    ).toBeFocused();
    await expect(page.getByRole('progressbar', { name: 'Step 6 of 6' })).toBeVisible();
    await expect(page.getByTestId('summary-energy')).toContainText(/kcal/);
    await expect(page.getByText(/not medical advice/i)).toBeVisible();
    await nextByKeyboard(page, 'Start using Castiron');

    await expect(page).toHaveURL(/\/today$/);
    await expect.poll(async () => (await readTable(page, 'targets')).length).toBe(1);
    const targets = (await readTable(page, 'targets'))[0];
    expect(targets?.mode).toBe('adaptive');
    const checkIns = await readTable(page, 'checkIns');
    expect(checkIns).toHaveLength(1);
    const weights = (await readTable(page, 'bodyMetrics')).filter((row) => row.kind === 'weight');
    expect(weights).toHaveLength(1);
    const settings = (await readTable(page, 'settings'))[0];
    expect(typeof settings?.onboardingCompletedAt).toBe('number');
    expect((settings?.profile as { heightCm?: number } | undefined)?.heightCm).toBe(165);
    expect((settings?.profile as { equationSex?: string } | undefined)?.equationSex).toBe('female');
  });

  test('[ON-2] a Lose pick that pregnancy later restricts becomes maintenance, not targets off', async ({
    page,
  }) => {
    test.slow();
    await chooseMetric(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: 'Female', exact: true }) })
      .click();
    await page.getByRole('button', { name: /^Month/ }).click();
    await page.getByRole('option', { name: 'March' }).click();
    await page.getByLabel('Year', { exact: true }).fill('1990');
    await page.getByLabel('Height', { exact: true }).fill('165');
    await page.getByLabel('Weight', { exact: true }).fill('70');
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // Pick Lose weight, then go Back and say pregnant.
    await expect(page).toHaveURL(/\/onboarding\/goal$/);
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /^Lose weight/ }) })
      .click();
    await expect(page.getByRole('radio', { name: /^Lose weight/ })).toBeChecked();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await page.getByRole('button', { name: /Pregnancy or lactation/ }).click();
    await page.getByRole('option', { name: 'Pregnancy, trimester 2' }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // The goal step now offers Maintain and Just track only, and Maintain is what is chosen.
    await expect(page).toHaveURL(/\/onboarding\/goal$/);
    await expect(page.getByRole('radio', { name: /^Lose weight/ })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /^Maintain/ })).toBeChecked();
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await page.getByRole('button', { name: 'Not now', exact: true }).click();

    await expect(page).toHaveURL(/\/onboarding\/summary$/);
    await expect(page.getByTestId('summary-energy')).toContainText(/kcal/);
    await page.getByRole('button', { name: 'Start using Castiron', exact: true }).click();
    await expect(page).toHaveURL(/\/today$/);

    await expect.poll(async () => (await readTable(page, 'targets')).length).toBe(1);
    const targets = (await readTable(page, 'targets'))[0];
    expect(targets?.mode).toBe('adaptive');
    expect(targets?.goal).toBe('maintain');
    const checkIns = await readTable(page, 'checkIns');
    expect(checkIns).toHaveLength(1);
    expect(checkIns[0]?.goal).toBe('maintain');
    const settings = (await readTable(page, 'settings'))[0];
    expect((settings?.profile as { lifeStage?: string } | undefined)?.lifeStage).toBe(
      'pregnancyT2',
    );
  });

  test('[ON-2] an en-US run that skips Units saves the imperial units it showed', async ({
    page,
  }) => {
    await page.goto('/onboarding/units');
    await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/focus$/);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/program$/);
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
    await page.getByRole('button', { name: 'Start using Castiron', exact: true }).click();
    await expect(page).toHaveURL(/\/today$/);

    await expect.poll(async () => (await readTable(page, 'settings')).length).toBe(1);
    const settings = (await readTable(page, 'settings'))[0];
    expect(settings?.units).toMatchObject({
      mass: 'lb',
      length: 'in',
      volume: 'floz',
      energy: 'kcal',
    });
  });

  test('[ON-2] the draft survives a reload', async ({ page }) => {
    await chooseMetric(page);
    await page.goto('/onboarding/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
    await page.getByLabel('Height', { exact: true }).fill('171');
    await page.getByLabel('Weight', { exact: true }).fill('64');
    await page.reload();
    await expect(page.getByLabel('Height', { exact: true })).toHaveValue('171');
    await expect(page.getByLabel('Weight', { exact: true })).toHaveValue('64');
  });

  test('[ON-2] age under 13 blocks Next with a calm note', async ({ page }) => {
    await chooseMetric(page);
    await page.goto('/onboarding/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: 'Male', exact: true }) })
      .click();
    await page.getByRole('button', { name: /^Month/ }).click();
    await page.getByRole('option', { name: 'June' }).click();
    const year = String(new Date().getFullYear() - 10);
    await page.getByLabel('Year', { exact: true }).fill(year);
    await page.getByLabel('Height', { exact: true }).fill('140');
    await page.getByLabel('Weight', { exact: true }).fill('35');
    await expect(
      page.getByText('Castiron is designed for people aged 13 and older.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  });

  test('[ON-2] a route that is not a step is not found', async ({ page }) => {
    await page.goto('/onboarding/nope');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeHidden();
  });

  test('[ON-2] axe is clean on every step', async ({ page }) => {
    test.slow();
    for (const [step, heading] of [
      ['units', 'Units'],
      ['focus', 'Your focus'],
      ['profile', 'About you'],
      ['goal', 'Your goal'],
      ['program', 'Pick a starter program'],
      ['summary', 'Your starting targets'],
    ] as const) {
      await page.goto(`/onboarding/${step}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoAxeViolations(page);
    }
  });

  test('[ON-2] (Q3-4-2) birth Month, Year, and imperial Height fields stay readable without clipping at 320 and 390 px with 200% text', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', '200%-text reflow guard runs on desktop-chromium');
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/onboarding/units');
    await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible();
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /^Imperial/ }) })
      .click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/focus$/);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
    await page.getByRole('button', { name: /^Month/ }).click();
    await page.getByRole('option', { name: 'January' }).click();
    await page.getByLabel('Year', { exact: true }).fill('1992');
    await page.getByLabel('Feet', { exact: true }).fill('5');
    await page.getByLabel('Inches', { exact: true }).fill('10');

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });

      const metrics = await page.evaluate(() => {
        const year = document.getElementById('onboarding-birth-year') as HTMLInputElement | null;
        const ft = document.getElementById('onboarding-height-ft') as HTMLInputElement | null;
        const inch = document.getElementById('onboarding-height-in') as HTMLInputElement | null;
        const monthBtn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent.includes('January'),
        );
        const measure = (el: HTMLElement | null) => {
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          return {
            width: Math.round(rect.width),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            right: Math.round(rect.right),
          };
        };
        const monthSpan = monthBtn?.querySelector('[data-rac]') as HTMLElement | null;
        return {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          month: measure(monthSpan ?? monthBtn ?? null),
          monthBtn: measure(monthBtn ?? null),
          year: measure(year),
          ft: measure(ft),
          inch: measure(inch),
        };
      });
      const { year, monthBtn, ft, inch } = metrics;
      expect(year, `Year missing at ${String(width)}px`).not.toBeNull();
      expect(monthBtn, `Month missing at ${String(width)}px`).not.toBeNull();
      expect(ft, `Feet missing at ${String(width)}px`).not.toBeNull();
      expect(inch, `Inches missing at ${String(width)}px`).not.toBeNull();
      if (!year || !monthBtn || !ft || !inch) throw new Error('Expected profile input metrics');
      // At 200% text (32px root), "1992" needs >= 4ch (~80px) of input width and must not clip internally.
      expect(
        year.scrollWidth,
        `Year clipped at ${String(width)}px 200%: ${JSON.stringify(metrics)}`,
      ).toBeLessThanOrEqual(year.clientWidth + 2);
      expect(
        monthBtn.width,
        `Month button too narrow at ${String(width)}px 200%: ${JSON.stringify(metrics)}`,
      ).toBeGreaterThanOrEqual(200);
      expect(
        ft.width,
        `Feet input too narrow at ${String(width)}px 200%: ${JSON.stringify(metrics)}`,
      ).toBeGreaterThanOrEqual(160);
      expect(
        inch.width,
        `Inches input too narrow at ${String(width)}px 200%: ${JSON.stringify(metrics)}`,
      ).toBeGreaterThanOrEqual(160);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    }
  });

  test('[Q3-4-3] /onboarding/program SegmentedControl labels do not overlap or clip at 320x568 and 390x844 with 200% text', async ({
    page,
  }) => {
    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ] as const) {
      await page.setViewportSize(vp);
      await page.goto('/onboarding/program');
      await expect(page.getByRole('radio', { name: 'Intermediate' })).toBeVisible({
        timeout: 15_000,
      });

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );

      const report = await page.evaluate((vw) => {
        const issues: string[] = [];
        const groups = Array.from(document.querySelectorAll<HTMLElement>('[role="radiogroup"]'));
        for (const group of groups) {
          const gRect = group.getBoundingClientRect();
          const items = Array.from(
            group.querySelectorAll<HTMLElement>('[data-ui="segmented-item"]'),
          );
          const rects = items.map((el) => ({
            text: el.textContent.trim(),
            rect: el.getBoundingClientRect(),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          }));
          for (const item of rects) {
            if (item.rect.height < 43.5 || item.rect.width < 43.5) {
              issues.push(
                `"${item.text}" below 44px target: ${item.rect.width.toFixed(1)}x${item.rect.height.toFixed(1)}`,
              );
            }
            if (item.scrollWidth > item.clientWidth + 1) {
              issues.push(
                `"${item.text}" overflows its button: scrollWidth ${String(item.scrollWidth)} > clientWidth ${String(item.clientWidth)}`,
              );
            }
            if (item.rect.right > gRect.right + 1.5 || item.rect.right > vw + 1.5) {
              issues.push(
                `"${item.text}" spills past right edge: right=${item.rect.right.toFixed(1)} groupRight=${gRect.right.toFixed(1)} vw=${String(vw)}`,
              );
            }
          }
          for (let i = 0; i < rects.length; i += 1) {
            for (let j = i + 1; j < rects.length; j += 1) {
              const a = rects[i];
              const b = rects[j];
              if (!a || !b) continue;
              const overlaps =
                a.rect.left < b.rect.right - 0.5 &&
                b.rect.left < a.rect.right - 0.5 &&
                a.rect.top < b.rect.bottom - 0.5 &&
                b.rect.top < a.rect.bottom - 0.5;
              if (overlaps) {
                issues.push(`"${a.text}" overlaps "${b.text}"`);
              }
            }
          }
        }
        return { groupCount: groups.length, issues };
      }, vp.width);

      expect(report.groupCount, `at ${String(vp.width)}px`).toBeGreaterThanOrEqual(2);
      expect(report.issues, `at ${String(vp.width)}px (200% text)`).toEqual([]);
    }
  });

  test('[Q3-4-17] /welcome buttons keep 100% heights and have vertical padding at 200% text', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/welcome');
    const getStarted = page.getByRole('button', { name: 'Get started' });
    await expect(getStarted).toBeVisible();

    const height100 = await getStarted.evaluate((el) => el.getBoundingClientRect().height);
    expect(height100).toBeCloseTo(50, 0);

    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );

    const pads = await page
      .getByRole('button', { name: 'I already have an account' })
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          paddingTop: Number.parseFloat(cs.paddingTop),
          paddingBottom: Number.parseFloat(cs.paddingBottom),
        };
      });
    expect(pads.paddingTop).toBeGreaterThanOrEqual(8);
    expect(pads.paddingBottom).toBeGreaterThanOrEqual(8);
  });
});

test.describe('onboarding lazy step chunk failure (Q3-4-6)', () => {
  test.use({
    serviceWorkers: 'block',
    allowedConsoleErrors: [
      /Failed to load resource|Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module/i,
    ],
  });

  for (const [step, pattern, heading, recoveredText] of [
    [
      'profile',
      /\/assets\/ProfileFields-[^/]+\.js/,
      'About you',
      'Sex used for the energy equation',
    ],
    [
      'program',
      /\/assets\/ProgramOnboardingStep-[^/]+\.js/,
      'Pick a starter program',
      'Recommended for you',
    ],
  ] as const) {
    test(`[ON-2] (Q3-4-6) ${step} chunk failure keeps onboarding chrome usable and Try again reloads the chunk`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'chunk-failure retry proof runs on desktop-chromium');
      test.slow();
      let failChunk = true;
      await page.route(pattern, async (route) => {
        if (failChunk) {
          await route.abort('failed');
        } else {
          await route.continue();
        }
      });

      await page.goto(`/onboarding/${step}`);
      const retry = page.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible({ timeout: 20_000 });
      // Onboarding chrome stays intact: step heading, Back, Skip, progressbar.
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
      await expect(page.getByRole('progressbar')).toBeVisible();

      // Re-enable the chunk and press Try again -> chunk really reloads.
      failChunk = false;
      await retry.click();
      await expect(page.getByText(recoveredText)).toBeVisible({ timeout: 20_000 });
    });
  }

  test('[ON-2] (Q3-4-6 / M1) failing profile chunk, going Back, and returning healthy leaves Next enabled with no error card', async ({
    page,
  }) => {
    test.slow();
    let failChunk = true;
    await page.route(/\/assets\/ProfileFields-[^/]+\.js/, async (route) => {
      if (failChunk) {
        await route.abort('failed');
      } else {
        await route.continue();
      }
    });

    await page.addInitScript(() => {
      if (!window.sessionStorage.getItem('castiron.onboarding.draft')) {
        // The seeded draft must look as if it was written in the current data epoch, or the boot check drops it.
        window.localStorage.setItem('castiron.dataEpoch', 'e2e-epoch');
        window.sessionStorage.setItem('castiron.dataEpoch.tab', 'e2e-epoch');
        window.sessionStorage.setItem(
          'castiron.onboarding.draft',
          JSON.stringify({
            units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' },
            focus: 'both',
            numbersLight: false,
            profile: {
              equationSex: 'female',
              birthYear: 1994,
              birthMonth: 3,
              heightCm: 168,
              weightKg: 70,
              activityPal: 1.55,
              lifeStage: 'none',
              confirmedHeightCm: null,
              confirmedWeightKg: null,
            },
            goal: 'lose',
            ratePctPerWeek: 0.5,
            goalWeightKg: null,
            macroPreset: 'balanced',
            skippedProfile: false,
            skippedGoal: false,
            slots: {},
          }),
        );
      }
    });

    await page.goto('/onboarding/profile');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/focus$/);
    failChunk = false;
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/profile$/);

    await expect(page.getByText('Sex used for the energy equation')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("This step didn't load")).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
  });
});
