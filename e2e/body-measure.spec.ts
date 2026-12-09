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

test.describe('Q3F-1k Card title wrapping (Q3-4-11, K56)', () => {
  test.use({ serviceWorkers: 'block' });

  test('[Q3-4-11] /body Measurements card title keeps full 200% token size, sets hyphens:auto, and has no overflow at 320x568', async ({
    page,
  }) => {
    await seedRecords(page, {
      settings: [settingsRow(ADULT_MALE)],
      bodyMetrics: [metric('waist', -1, 87.8, 'cm')],
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/body');
    const heading = page.getByRole('heading', { name: 'Measurements' });
    await expect(heading).toBeVisible({ timeout: 15_000 });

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

    const check = await heading.evaluate((el) => {
      const textNode = el.firstChild;
      if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
        throw new Error('Expected text node in Measurements heading');
      }
      const cs = getComputedStyle(el);
      const rootPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      const expectedLgPx = rootPx * 1.125; // --text-lg = 1.125rem
      const fontSize = Number.parseFloat(cs.fontSize);
      const hyphens = cs.getPropertyValue('hyphens') || cs.getPropertyValue('-webkit-hyphens');
      const overflowWrap = cs.overflowWrap;
      const lang = document.documentElement.lang;

      const range = document.createRange();
      range.selectNodeContents(textNode);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      const distinctLines = new Set(rects.map((r) => Math.round(r.top))).size;

      // R-m3: count characters per line for the heading word so a 1- or 2-letter orphan
      // ("Measurement / s") always fails whether or not a hyphenation dictionary exists.
      const text = textNode.textContent ?? '';
      const charsByLine = new Map<number, number>();
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (!ch || /\s/.test(ch)) continue;
        const charRange = document.createRange();
        charRange.setStart(textNode, i);
        charRange.setEnd(textNode, i + 1);
        const charRect = charRange.getClientRects()[0];
        if (!charRect || charRect.width <= 0) continue;
        const y = Math.round(charRect.top);
        charsByLine.set(y, (charsByLine.get(y) ?? 0) + 1);
      }
      const lineCharCounts = Array.from(charsByLine.values());

      // Probe the host engine's English hyphenation dictionary with a lowercase word (R-m3).
      const probeAuto = document.createElement('div');
      const probeNone = document.createElement('div');
      const baseProbeCss = [
        'position:fixed',
        'left:-9999px',
        'width:160px',
        `font-size:${String(fontSize)}px`,
        'font-weight:700',
        'overflow-wrap:break-word',
      ].join(';');
      for (const [node, mode] of [
        [probeAuto, 'auto'],
        [probeNone, 'none'],
      ] as const) {
        node.style.cssText = `${baseProbeCss};hyphens:${mode};-webkit-hyphens:${mode};`;
        node.textContent = 'measurements';
        document.body.appendChild(node);
      }
      const rAuto = document.createRange();
      rAuto.selectNodeContents(probeAuto.firstChild as ChildNode);
      const rNone = document.createRange();
      rNone.selectNodeContents(probeNone.firstChild as ChildNode);
      const autoFirstW = Math.round(rAuto.getClientRects()[0]?.width ?? 0);
      const noneFirstW = Math.round(rNone.getClientRects()[0]?.width ?? 0);
      const engineHasHyphenDict = autoFirstW !== noneFirstW;
      probeAuto.remove();
      probeNone.remove();

      const card = el.closest<HTMLElement>('[data-ui="card"]');
      const headingRect = el.getBoundingClientRect();
      const cardRect = card?.getBoundingClientRect();
      const docOverflow =
        document.documentElement.scrollWidth - document.documentElement.clientWidth;
      return {
        fontSize,
        expectedLgPx,
        hyphens,
        overflowWrap,
        lang,
        distinctLines,
        lineCharCounts,
        engineHasHyphenDict,
        headingRight: headingRect.right,
        cardRight: cardRect?.right ?? 320,
        docOverflow,
      };
    });

    expect(
      Math.abs(check.fontSize - check.expectedLgPx),
      `Measurements fontSize=${check.fontSize.toFixed(1)}px expected ${check.expectedLgPx.toFixed(1)}px`,
    ).toBeLessThanOrEqual(0.5);
    expect(check.hyphens).toBe('auto');
    expect(check.overflowWrap).toBe('break-word');
    expect(check.lang).toBe('en');
    // Regardless of hyphenation dictionary availability, no line may hold only 1-2 orphan letters.
    const minLineChars = Math.min(...check.lineCharCounts);
    expect(
      check.lineCharCounts.length === 1 || minLineChars >= 3,
      `Measurements broke with orphan fragment: lineCharCounts=${JSON.stringify(check.lineCharCounts)}`,
    ).toBe(true);
    expect(check.headingRight).toBeLessThanOrEqual(check.cardRight + 1);
    expect(check.docOverflow).toBeLessThanOrEqual(1);
  });
});
