import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * B7a2: body weight. [BD-1] weigh-ins, the outlier prompt, Exclude from trend, Undo and `?sheet=weight`;
 * [WB-2] Numbers-light hides every weight. Both run at 390x844 and 1440x900. Specs open their own routes, never '/'
 * (B7a1's first-run redirect).
 */

const VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
] as const;

/** `YYYY-MM-DD` of the local day `offset` days from today. */
function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function weighIn(offset: number, kg: number) {
  const [y, m, d] = day(offset).split('-').map(Number) as [number, number, number];
  return {
    id: randomUUID(),
    kind: 'weight',
    day: day(offset),
    loggedAt: new Date(y, m - 1, d, 7, 0).getTime(),
    measure: { value: kg, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  };
}

/** Six flat 80 kg weigh-ins on the six days before today (the trend is 80.0 kg). */
function flatSeries() {
  return [-6, -5, -4, -3, -2, -1].map((offset) => weighIn(offset, 80));
}

function settingsRow(overrides: { numbersLight?: boolean } = {}) {
  return {
    id: SINGLETON_IDS.settings,
    ...structuredClone(SETTINGS_DEFAULTS),
    wellbeing: { numbersLight: overrides.numbersLight ?? false },
  };
}

function toasts(page: Page): Locator {
  return page.getByRole('region', { name: 'Notifications' });
}

function historyTable(page: Page): Locator {
  return page.getByRole('table', { name: 'Recent weigh-ins' });
}

function pathOf(page: Page): string {
  return new URL(page.url()).pathname + new URL(page.url()).search;
}

/** Waits until the sheet's enter animation is over: the dialog and every ancestor are fully opaque. */
async function sheetOpaque(dialog: Locator) {
  await expect
    .poll(() =>
      dialog.evaluate((el) => {
        let alpha = 1;
        for (let node: Element | null = el; node; node = node.parentElement) {
          alpha *= Number(getComputedStyle(node).opacity);
        }
        return alpha;
      }),
    )
    .toBe(1);
}

async function shoot(page: Page, name: string, width: number) {
  // WebKit's screenshot injects an inline style that the app's strict CSP blocks, and the console guard reports it.
  // The images are review evidence only, so they are taken in Chromium.
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  await page.screenshot({ path: `.shots/B7a2/${name}-${String(width)}.png`, fullPage: false });
}

for (const vp of VIEWPORTS) {
  test.describe(`body weight at ${vp.name}`, () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
    });

    test(`[BD-1] the first weigh-in saves without a prompt (${vp.name})`, async ({ page }) => {
      await page.goto('/body?sheet=weight');
      const dialog = page.getByRole('dialog', { name: 'Log weigh-in' });
      await expect(dialog).toBeVisible();
      // The param is consumed: a reload does not reopen the sheet.
      await expect.poll(() => pathOf(page)).toBe('/body');
      await dialog.getByRole('textbox', { name: /^Weight/ }).fill('95');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(toasts(page)).toContainText('Weigh-in saved');
      await expect(page.getByTestId('outlier-prompt')).toHaveCount(0);
      await expect(historyTable(page).getByRole('row')).toHaveCount(2);
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: 'Body' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test(`[BD-1] an unknown sheet value is ignored (${vp.name})`, async ({ page }) => {
      await page.goto('/body?sheet=photo');
      await expect(page.getByRole('heading', { level: 1, name: 'Body' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test(`[BD-1] rejects 1.234,5 and writes nothing (${vp.name})`, async ({ page }) => {
      await page.goto('/body?sheet=weight');
      const dialog = page.getByRole('dialog', { name: 'Log weigh-in' });
      const field = dialog.getByRole('textbox', { name: /^Weight/ });
      await field.fill('1.234,5');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(dialog).toBeVisible();
      await expect(toasts(page)).toHaveCount(0);
    });

    test(`[BD-1] a far-off weigh-in prompts; Save & exclude keeps the trend; Undo restores (${vp.name})`, async ({
      page,
    }) => {
      await seedRecords(page, { bodyMetrics: flatSeries() });
      await page.goto('/body?sheet=weight');
      const dialog = page.getByRole('dialog', { name: 'Log weigh-in' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('textbox', { name: /^Weight/ }).fill('95');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();

      const prompt = page.getByTestId('outlier-prompt');
      await expect(prompt).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Save normally' })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Edit value' })).toBeVisible();
      await shoot(page, 'body-outlier-prompt', vp.width);

      await dialog.getByRole('button', { name: 'Save & exclude from trend' }).click();
      await expect(dialog).toBeHidden();
      await expect(toasts(page)).toContainText('Weigh-in saved');

      const table = historyTable(page);
      await expect(table.getByRole('row')).toHaveCount(8);
      const excluded = table.getByRole('row').filter({ hasText: /95(\.0)? kg/ });
      await expect(excluded).toContainText('Excluded');
      // The trend did not move.
      await expect(page.getByText(/^Trend 80\.0 kg/).first()).toBeVisible();
      await expect(page.locator('[data-ui="chart-canvas"] canvas').first()).toBeVisible();
      await shoot(page, 'body-weight', vp.width);

      // Include it again through the row menu, then Undo.
      await excluded.getByRole('button', { name: /^Actions for weigh-in/ }).click();
      await page.getByRole('menuitem', { name: 'Include in trend' }).click();
      await expect(toasts(page)).toContainText('Back in your trend');
      await expect(excluded).not.toContainText('Excluded');
      await toasts(page).getByRole('button', { name: 'Undo' }).click();
      await expect(excluded).toContainText('Excluded');

      // Delete it and bring it back.
      await excluded.getByRole('button', { name: /^Actions for weigh-in/ }).click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await expect(toasts(page)).toContainText('Weigh-in deleted');
      await expect(table.getByRole('row')).toHaveCount(7);
      await toasts(page).getByRole('button', { name: 'Undo' }).click();
      await expect(table.getByRole('row')).toHaveCount(8);
    });

    test(`[BD-1] Edit value returns to the form; Save normally moves the trend (${vp.name})`, async ({
      page,
    }) => {
      await seedRecords(page, { bodyMetrics: flatSeries() });
      await page.goto('/body?sheet=weight');
      const dialog = page.getByRole('dialog', { name: 'Log weigh-in' });
      const field = dialog.getByRole('textbox', { name: /^Weight/ });
      await field.fill('95');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await dialog.getByRole('button', { name: 'Edit value' }).click();
      await expect(page.getByTestId('outlier-prompt')).toHaveCount(0);
      await expect(field).toHaveValue('95');
      // Nothing was written yet.
      await expect(historyTable(page).getByRole('row')).toHaveCount(7);

      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await dialog.getByRole('button', { name: 'Save normally' }).click();
      await expect(dialog).toBeHidden();
      await expect(historyTable(page).getByRole('row')).toHaveCount(8);
      await expect(page.getByText(/^Trend 80\.0 kg/)).toHaveCount(0);
      await expect(page.getByText(/^Trend 8\d\.\d kg/).first()).toBeVisible();
    });

    test(`[BD-1] a weigh-in near the trend saves directly (${vp.name})`, async ({ page }) => {
      await seedRecords(page, { bodyMetrics: flatSeries() });
      await page.goto('/body?sheet=weight');
      const dialog = page.getByRole('dialog', { name: 'Log weigh-in' });
      await dialog.getByRole('textbox', { name: /^Weight/ }).fill('80.6');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId('outlier-prompt')).toHaveCount(0);
      await expect(toasts(page)).toContainText('Weigh-in saved');
    });

    test(`[WB-2] Numbers-light hides every weight and the toast has no digits (${vp.name})`, async ({
      page,
    }) => {
      await seedRecords(page, {
        bodyMetrics: flatSeries(),
        settings: [settingsRow({ numbersLight: true })],
      });
      await page.goto('/body');
      await expect(page.getByText('Numbers-light is on', { exact: true })).toBeVisible();
      await expect(page.getByRole('table')).toHaveCount(0);
      const main = page.getByRole('main');
      await expect(main).not.toContainText(/\d+(\.\d+)?\s?(kg|lb)/);
      await expect(main).not.toContainText(/Trend \d/);
      await shoot(page, 'body-numbers-light', vp.width);

      await page.getByRole('button', { name: 'Log weigh-in' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Log weigh-in' });
      await dialog.getByRole('textbox', { name: /^Weight/ }).fill('80.2');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(toasts(page)).toContainText('Weigh-in saved');
      expect(await toasts(page).innerText()).not.toMatch(/\d/);
      await expect(page.getByRole('table')).toHaveCount(0);

      // The Today card is absent rather than showing a number.
      await page.goto('/today');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Weight trend' })).toHaveCount(0);
    });

    test(`[BD-1] the Today card links to the weight sheet (${vp.name})`, async ({ page }) => {
      await seedRecords(page, { bodyMetrics: flatSeries() });
      await page.goto('/today');
      await expect(page.getByRole('heading', { name: 'Weight trend' })).toBeVisible();
      await expect(page.getByTestId('today-trend')).toContainText(/^Trend 80\.0 kg/);
      await shoot(page, 'body-today-card', vp.width);
      await page.getByRole('link', { name: 'Log weigh-in' }).first().click();
      await expect(page.getByRole('dialog', { name: 'Log weigh-in' })).toBeVisible();
      await expect.poll(() => pathOf(page)).toBe('/body');
    });

    test(`[BD-1] the trend range lives in the URL and survives a reload (${vp.name})`, async ({
      page,
    }) => {
      await seedRecords(page, { bodyMetrics: flatSeries() });
      await page.goto('/body?range=1y');
      const range = page.getByRole('radiogroup', { name: 'Weight trend time range' });
      await expect(range.getByRole('radio', { name: '1Y' })).toBeChecked();
      // Let the app's background fetches finish: WebKit reports one aborted by a navigation as a page error.
      await page.waitForLoadState('networkidle');
      await page.reload();
      await expect(range.getByRole('radio', { name: '1Y' })).toBeChecked();

      await range.getByRole('radio', { name: '90D' }).click({ force: true });
      await expect.poll(() => pathOf(page)).toBe('/body?range=90d');
      await expect(page.locator('[data-ui="chart-canvas"] canvas').first()).toBeVisible();
      await shoot(page, 'body-weight-chart', vp.width);

      // An unknown value falls back to the default range (30D).
      await page.waitForLoadState('networkidle');
      await page.goto('/body?range=forever');
      await expect(range.getByRole('radio', { name: '30D' })).toBeChecked();
    });

    test(`[BD-1] axe: /body and /body?sheet=weight (${vp.name})`, async ({ page }) => {
      await seedRecords(page, { bodyMetrics: flatSeries() });
      await page.goto('/body');
      await expect(historyTable(page)).toBeVisible();
      await expectNoAxeViolations(page);

      await page.goto('/body?sheet=weight');
      const sheet = page.getByRole('dialog', { name: 'Log weigh-in' });
      await expect(sheet).toBeVisible();
      await sheetOpaque(sheet);
      await shoot(page, 'body-weight-sheet', vp.width);
      // React Aria marks #root inert while the sheet is open, so the page's own landmark and heading are hidden.
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
    });
  });
}

test('[R-3] /body has no document horizontal overflow at 200% root text at 390 and 320 px', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'R-3 200%-text reflow guard runs on desktop-chromium');
  test.setTimeout(90_000);
  await seedRecords(page, { bodyMetrics: flatSeries() });

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/body', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-ui="chart-canvas"] .uplot')).toBeVisible({ timeout: 15_000 });
    await expect(historyTable(page)).toBeVisible();

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const uplot = document.querySelector('[data-ui="chart-canvas"] .uplot');
          return uplot ? Math.round(uplot.getBoundingClientRect().right) : 9999;
        }),
      )
      .toBeLessThanOrEqual(width + 1);

    const metrics = await page.evaluate(() => {
      const doc = document.documentElement;
      const uplot = document.querySelector('[data-ui="chart-canvas"] .uplot');
      const header = document.querySelector('main header');
      return {
        clientWidth: doc.clientWidth,
        scrollWidth: doc.scrollWidth,
        uplotRight: uplot ? Math.round(uplot.getBoundingClientRect().right) : 0,
        headerRight: header ? Math.round(header.getBoundingClientRect().right) : 0,
      };
    });

    expect(
      metrics.scrollWidth,
      `/body scrollWidth exceeded clientWidth at ${String(width)}px (200% text): ${JSON.stringify(metrics)}`,
    ).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.uplotRight, `uPlot overflowed at ${String(width)}px`).toBeLessThanOrEqual(
      metrics.clientWidth + 1,
    );
    expect(metrics.headerRight, `header overflowed at ${String(width)}px`).toBeLessThanOrEqual(
      metrics.clientWidth + 1,
    );
  }
});

test('[BD-1] (Q3-4-5) Recent weigh-ins keeps Actions and all columns visible without clipping at 320 px (100% and 200% text) and 390 px (200% text)', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Q3-4-5 reflow guard runs on desktop-chromium');
  test.setTimeout(90_000);
  await seedRecords(page, { bodyMetrics: flatSeries() });

  for (const scenario of [
    { width: 320, textScale: '100%' },
    { width: 320, textScale: '200%' },
    { width: 390, textScale: '200%' },
  ]) {
    await page.setViewportSize({ width: scenario.width, height: 844 });
    await page.goto('/body', { waitUntil: 'networkidle' });
    await expect(historyTable(page)).toBeVisible({ timeout: 15_000 });
    if (scenario.textScale === '200%') {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
    }
    const metrics = await page.evaluate(() => {
      const table = document.querySelector('table');
      const card = table?.closest('[data-ui="card"]');
      if (!table || !card) return null;
      const cardRect = card.getBoundingClientRect();
      const firstRow = table.querySelector('tbody tr');
      const actionBtn = firstRow?.querySelector('button[aria-label^="Actions for weigh-in"]');
      const actionRect = actionBtn?.getBoundingClientRect();
      const cells = Array.from(firstRow?.querySelectorAll('td, th') ?? []).map((cell) => {
        const rect = cell.getBoundingClientRect();
        return {
          text: cell.textContent.trim(),
          right: Math.round(rect.right),
          clipped: cell.scrollWidth > cell.clientWidth + 1,
        };
      });
      return {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        cardRight: Math.round(cardRect.right),
        actionRight: Math.round(actionRect?.right ?? 9999),
        actionWidth: Math.round(actionRect?.width ?? 0),
        clippedCells: cells.filter((c) => c.right > Math.round(cardRect.right) + 1),
      };
    });
    expect(metrics).not.toBeNull();
    if (!metrics) throw new Error('Expected weigh-in table metrics');
    expect(
      metrics.actionRight,
      `Actions button clipped at ${String(scenario.width)}px (${scenario.textScale}): ${JSON.stringify(metrics)}`,
    ).toBeLessThanOrEqual(metrics.cardRight + 1);
    expect(metrics.actionWidth).toBeGreaterThanOrEqual(44);
    expect(
      metrics.clippedCells,
      `Weigh-in cells overflowed card at ${String(scenario.width)}px (${scenario.textScale}): ${JSON.stringify(metrics)}`,
    ).toEqual([]);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  }
});
