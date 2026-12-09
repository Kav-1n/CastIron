import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * B7a2 [BD-2]: body measurements and the US Navy body-fat estimate, at 390x844 and 1440x900. The estimate is hidden
 * for an equation sex of "neither", for an age under 18 and for a missing height. Specs open their own routes, never
 * '/' (B7a1's first-run redirect).
 */

const VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
] as const;

const ADULT_MALE = { equationSex: 'male', birthYearMonth: '1990-05', heightCm: 180 };
const ESTIMATE_BUTTON = 'Estimate from waist, neck and hips';

function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function metric(kind: string, offset: number, value: number, unit: string) {
  return {
    id: randomUUID(),
    kind,
    day: day(offset),
    loggedAt: Date.parse(`${day(offset)}T07:00:00`),
    measure: { value, unit },
    note: '',
    excludeFromTrend: false,
  };
}

function settingsRow(profile: Record<string, unknown>) {
  const base = structuredClone(SETTINGS_DEFAULTS);
  return { id: SINGLETON_IDS.settings, ...base, profile: { ...base.profile, ...profile } };
}

function toasts(page: Page): Locator {
  return page.getByRole('region', { name: 'Notifications' });
}

async function openMeasureSheet(page: Page): Promise<Locator> {
  await page.goto('/body?sheet=measure');
  const dialog = page.getByRole('dialog', { name: 'Log measurement' });
  await expect(dialog).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('');
  return dialog;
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
  test.describe(`body measurements at ${vp.name}`, () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
    });

    test(`[BD-2] logs a waist measurement, edits nothing by accident and Undo restores a delete (${vp.name})`, async ({
      page,
    }) => {
      await seedRecords(page, { settings: [settingsRow(ADULT_MALE)] });
      const dialog = await openMeasureSheet(page);
      await dialog.getByRole('button', { name: /Measurement/ }).click();
      await page.getByRole('option', { name: 'Waist' }).click();
      await dialog.getByRole('textbox', { name: /^Waist/ }).fill('88.5');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(toasts(page)).toContainText('Waist saved');

      await expect(page.getByRole('heading', { name: 'Measurements' })).toBeVisible();
      await expect(page.getByText(/88\.5 cm/).first()).toBeVisible();
      await shoot(page, 'body-measurements', vp.width);

      await page.getByRole('button', { name: /^Waist/, expanded: false }).click();
      await page
        .getByRole('button', { name: /^Actions for waist/ })
        .first()
        .click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await expect(toasts(page)).toContainText('Waist deleted');
      await expect(page.getByText('No measurements yet.', { exact: false })).toBeVisible();
      await toasts(page).getByRole('button', { name: 'Undo' }).click();
      await expect(page.getByText('No measurements yet.', { exact: false })).toHaveCount(0);
    });

    test(`[BD-2] the Navy estimate is offered, confirmed by the user and noted (${vp.name})`, async ({
      page,
    }) => {
      await seedRecords(page, {
        settings: [settingsRow(ADULT_MALE)],
        bodyMetrics: [metric('waist', -3, 90, 'cm')],
      });
      const dialog = await openMeasureSheet(page);
      const bodyFat = dialog.getByRole('textbox', { name: /^Body fat/ });
      await expect(bodyFat).toBeVisible();
      await dialog.getByRole('button', { name: ESTIMATE_BUTTON }).click();
      // Estimating with the neck missing names the field to fix and writes nothing.
      await dialog.getByRole('button', { name: 'Estimate', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await dialog.getByRole('textbox', { name: /^Neck/ }).fill('38');
      await dialog.getByRole('button', { name: 'Estimate', exact: true }).click();
      await expect(dialog.getByRole('status')).toContainText('rough US Navy estimate');
      await expect(bodyFat).toHaveValue('');
      await shoot(page, 'body-navy-estimate', vp.width);

      // React Aria marks #root inert while the sheet is open, so the page's own landmark and heading are hidden.
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });

      await dialog.getByRole('button', { name: /^Use \d/ }).click();
      await expect(bodyFat).not.toHaveValue('');
      await expect(dialog.getByRole('textbox', { name: /^Note/ })).toHaveValue('US Navy estimate');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(toasts(page)).toContainText('Body fat saved');
    });

    test(`[BD-2] a female equation also asks for hips (${vp.name})`, async ({ page }) => {
      await seedRecords(page, {
        settings: [settingsRow({ ...ADULT_MALE, equationSex: 'female' })],
      });
      const dialog = await openMeasureSheet(page);
      await dialog.getByRole('button', { name: ESTIMATE_BUTTON }).click();
      await expect(dialog.getByRole('textbox', { name: /^Hips/ })).toBeVisible();
    });

    for (const [label, profile] of [
      ['the "neither" equation', { ...ADULT_MALE, equationSex: 'neither' }],
      [
        'an age under 18',
        { ...ADULT_MALE, birthYearMonth: `${String(new Date().getFullYear() - 12)}-01` },
      ],
      ['no height', { ...ADULT_MALE, heightCm: null }],
      ['no equation sex', { ...ADULT_MALE, equationSex: null }],
    ] as const) {
      test(`[BD-2] the Navy estimate is hidden for ${label} (${vp.name})`, async ({ page }) => {
        await seedRecords(page, { settings: [settingsRow(profile)] });
        const dialog = await openMeasureSheet(page);
        await expect(dialog.getByRole('textbox', { name: /^Body fat/ })).toBeVisible();
        await expect(dialog.getByRole('button', { name: ESTIMATE_BUTTON })).toHaveCount(0);
      });
    }

    test(`[BD-2] axe: /body?sheet=measure (${vp.name})`, async ({ page }) => {
      await seedRecords(page, { settings: [settingsRow(ADULT_MALE)] });
      const sheet = await openMeasureSheet(page);
      await sheetOpaque(sheet);
      await shoot(page, 'body-measure-sheet', vp.width);
      // React Aria marks #root inert while the sheet is open, so the page's own landmark and heading are hidden.
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
    });
  });
}

test('[BD-2] (Q3-4-12) Measurements sparkline never overlaps date text at 320 and 390 px with 200% text', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', '200%-text reflow guard runs on desktop-chromium');
  test.setTimeout(90_000);
  await seedRecords(page, {
    settings: [settingsRow(ADULT_MALE)],
    bodyMetrics: [metric('waist', -3, 88.2, 'cm'), metric('waist', 0, 87.8, 'cm')],
  });

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/body', { waitUntil: 'networkidle' });
    const rowBtn = page.getByRole('button', { name: /^Waist/ });
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const result = await rowBtn.evaluate((btn) => {
      const svgs = Array.from(btn.querySelectorAll('svg')).filter((svg) => {
        const rect = svg.getBoundingClientRect();
        return rect.width >= 30 && rect.height > 0;
      });
      const textSpans = Array.from(btn.querySelectorAll('span')).filter(
        (span) => span.children.length === 0 && span.textContent.trim().length > 0,
      );
      const overlaps: string[] = [];
      for (const span of textSpans) {
        const range = document.createRange();
        range.selectNodeContents(span);
        const t = range.getBoundingClientRect();
        if (span.scrollWidth > span.clientWidth + 1) {
          overlaps.push(`overflow:${span.textContent.trim()}`);
        }
        for (const svg of svgs) {
          const s = svg.getBoundingClientRect();
          if (
            s.left < t.right - 1 &&
            t.left < s.right - 1 &&
            s.top < t.bottom - 1 &&
            t.top < s.bottom - 1
          ) {
            overlaps.push(`svg:${span.textContent.trim()}`);
          }
        }
      }
      return {
        overlaps,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });
    expect(result.overlaps, `Sparkline overlapped text at ${String(width)}px 200%`).toEqual([]);
    expect(result.scrollWidth).toBeLessThanOrEqual(result.clientWidth);
  }
});
