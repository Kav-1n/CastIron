import type { Page } from '@playwright/test';
import { expect, test } from '../support/journey';
import { localDay, seedJourney } from '../support/records';
import { A11Y_IDS, a11yTimeoutMs, buildLoadedA11yDataset, gotoAndWaitForHeading } from './helpers';

/**
 * Q4 Deliverable 9 — Target size (≥ 44×44 px), reflow (320×568, 720×450@2x), 200% text (1.4.4),
 * text spacing (1.4.12), and real `SetRow` container-query reflow (`setrow-reflow.mjs`).
 */

const MAIN_ROUTES = (today: string) =>
  [
    '/today',
    `/food/${today}`,
    '/train',
    `/train/workout/${A11Y_IDS.activeWorkout}`,
    '/progress',
    '/body',
    '/targets',
    '/more',
    '/settings/general',
    '/account',
  ] as const;

interface TargetIssue {
  readonly route: string;
  readonly tag: string;
  readonly role: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Measures visible interactive controls at 390×844 against the 44×44 px design rule (`tokens.md` §4).
 *
 * Documented exemptions:
 * - Inline links inside prose paragraphs (`p a, li a` where display is `inline`) — WCAG 2.5.8 inline exception.
 * - Visually hidden (`sr-only`) controls such as the unfocused Skip to main content link.
 * - Native `<input type="checkbox" switch>` overlaid inside its 44×44 `<label>` (measured on the `<label>` hit area).
 */
async function collectSmallTargets(page: Page, route: string): Promise<TargetIssue[]> {
  return page.evaluate((currentRoute) => {
    const issues: TargetIssue[] = [];
    const selector = [
      'button',
      'a[href]',
      'input:not([type="hidden"])',
      'select',
      'textarea',
      '[role="button"]',
      '[role="tab"]',
      '[role="switch"]',
      '[role="checkbox"]',
      '[role="radio"]',
    ].join(', ');
    const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const MIN_PX = 43.5; // Allow 0.5 px subpixel rounding tolerance

    for (const el of elements) {
      const style = getComputedStyle(el);
      const inputType = el.tagName === 'INPUT' ? (el as HTMLInputElement).type : '';
      const isCheckOrRadio =
        el.tagName === 'INPUT' && (inputType === 'checkbox' || inputType === 'radio');
      const enclosingLabel = isCheckOrRadio ? el.closest('label') : null;
      const hitTarget: HTMLElement = enclosingLabel ?? el;
      const targetStyle = hitTarget === el ? style : getComputedStyle(hitTarget);

      if (
        targetStyle.display === 'none' ||
        targetStyle.visibility === 'hidden' ||
        targetStyle.opacity === '0'
      ) {
        continue;
      }
      if (
        !isCheckOrRadio &&
        (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')
      ) {
        continue;
      }
      if (
        hitTarget.closest('[aria-hidden="true"], [inert], .sr-only') ||
        hitTarget.classList.contains('sr-only') ||
        (!enclosingLabel && el.classList.contains('sr-only'))
      ) {
        continue;
      }
      // Skip inline links within running prose paragraphs (WCAG 2.5.8 inline exemption)
      if (el.tagName === 'A' && style.display === 'inline' && el.closest('p, li')) {
        continue;
      }

      const rect = hitTarget.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Ignore visually clipped sr-only controls (1x1 px)
      if (!isCheckOrRadio && rect.width <= 2 && rect.height <= 2) continue;

      // Account for ::before hit-area expanders (e.g. ExerciseSlotCard's before:min-h-[44px])
      // only when a ::before box exists and elementFromPoint confirms hits reach the control.
      let effectiveW = rect.width;
      let effectiveH = rect.height;
      if (rect.width < MIN_PX || rect.height < MIN_PX) {
        const beforeStyle = getComputedStyle(hitTarget, '::before');
        const hasBefore = beforeStyle.content !== 'none' && beforeStyle.content !== '';
        const beforeW = hasBefore ? Number.parseFloat(beforeStyle.width) || 0 : 0;
        const beforeH = hasBefore ? Number.parseFloat(beforeStyle.height) || 0 : 0;
        if (beforeW >= MIN_PX || beforeH >= MIN_PX) {
          hitTarget.scrollIntoView({ block: 'center', inline: 'center' });
          const scrolledRect = hitTarget.getBoundingClientRect();
          const cx = scrolledRect.left + scrolledRect.width / 2;
          const cy = scrolledRect.top + scrolledRect.height / 2;
          const hitsControl = (x: number, y: number): boolean => {
            if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false;
            const node = document.elementFromPoint(x, y);
            return node !== null && (node === hitTarget || hitTarget.contains(node));
          };
          if (beforeW >= MIN_PX && hitsControl(cx - 20, cy) && hitsControl(cx + 20, cy)) {
            effectiveW = Math.max(effectiveW, beforeW);
          }
          if (beforeH >= MIN_PX && hitsControl(cx, cy - 20) && hitsControl(cx, cy + 20)) {
            effectiveH = Math.max(effectiveH, beforeH);
          }
        }
      }

      if (effectiveW < MIN_PX || effectiveH < MIN_PX) {
        const label = (
          el.getAttribute('aria-label') ||
          el.textContent ||
          el.getAttribute('name') ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 50);
        issues.push({
          route: currentRoute,
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') ?? '',
          label,
          width: Math.round(effectiveW * 10) / 10,
          height: Math.round(effectiveH * 10) / 10,
        });
      }
    }
    return issues;
  }, route);
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const overflow = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    const offenders: string[] = [];
    if (sw > cw + 1) {
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const r = el.getBoundingClientRect();
        if (r.right > cw + 1 && r.width > 0 && r.height > 0 && el.children.length === 0) {
          const txt = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
          offenders.push(`${el.tagName.toLowerCase()}[r=${String(Math.round(r.right))}]:"${txt}"`);
          if (offenders.length >= 6) break;
        }
      }
    }

    // Also scan `main *` for clipped containers (`overflow-x: hidden|clip`) whose content overflows
    // horizontally, while allowing intentional truncation (`text-overflow: ellipsis`, `line-clamp`).
    const clipped: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main *')) {
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS') continue;
      if (el.closest('[aria-hidden="true"], .sr-only') || el.classList.contains('sr-only'))
        continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      if (st.overflowX !== 'hidden' && st.overflowX !== 'clip') continue;
      if (st.textOverflow === 'ellipsis') continue;
      const lineClamp = st.getPropertyValue('-webkit-line-clamp').trim();
      if (lineClamp && lineClamp !== 'none' && lineClamp !== '0') continue;
      // Skip 1x1 / 2x2 visually-hidden SR helper boxes (e.g. React Aria VisuallyHidden / HiddenSelect)
      if (
        st.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)' ||
        st.clipPath === 'inset(50%)' ||
        (el.clientWidth <= 2 && el.clientHeight <= 2)
      ) {
        continue;
      }
      if (el.clientWidth === 0 || el.clientHeight === 0) continue;
      if (el.scrollWidth > el.clientWidth + 1) {
        const txt = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
        const cls = typeof el.className === 'string' ? el.className.slice(0, 40) : '';
        clipped.push(
          `${tag.toLowerCase()}(sw=${String(el.scrollWidth)}>cw=${String(el.clientWidth)},` +
            `ox=${st.overflowX},cls="${cls}"):"${txt}"`,
        );
        if (clipped.length >= 6) break;
      }
    }

    return { scrollWidth: sw, clientWidth: cw, offenders, clipped };
  });
  expect(
    overflow.scrollWidth,
    `Horizontal overflow at ${contextLabel}: scrollWidth=${String(overflow.scrollWidth)} ` +
      `> clientWidth=${String(overflow.clientWidth)} (${overflow.offenders.join(', ')})`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
  expect(
    overflow.clipped,
    `Clipped horizontal overflow inside main at ${contextLabel}:\n${overflow.clipped.join('\n')}`,
  ).toEqual([]);
}

test.describe('Q4 target size & reflow', () => {
  test('all primary controls meet 44x44 px at 390x844 on every main screen', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await page.setViewportSize({ width: 390, height: 844 });
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    const allIssues: TargetIssue[] = [];
    for (const route of MAIN_ROUTES(today)) {
      await gotoAndWaitForHeading(page, route);
      allIssues.push(...(await collectSmallTargets(page, route)));
    }

    expect(
      allIssues,
      `Controls smaller than 44x44 px at 390x844:\n${JSON.stringify(allIssues, null, 2)}`,
    ).toEqual([]);
  });

  // Q4-BUG-2 (fixed in B16-SYNC): on /account at 390x844 the standalone "Forgot passphrase? Use recovery kit" link
  // measured 230x17 px, under the 44x44 px design rule (D1). It now has a 44 px row.
  test('Q4-BUG-2: /account "Forgot passphrase? Use recovery kit" link meets 44x44 px target size at 390x844', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedJourney(page, buildLoadedA11yDataset(localDay(), { includeActiveWorkout: false }));
    await gotoAndWaitForHeading(page, '/account');
    const link = page.getByRole('link', { name: /Forgot passphrase/i }).first();
    const box = await link.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  });

  test('zero horizontal scroll at 320x568 (WCAG 1.4.10) across every main screen', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await page.setViewportSize({ width: 320, height: 568 });
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    for (const route of MAIN_ROUTES(today)) {
      await gotoAndWaitForHeading(page, route);
      await assertNoHorizontalOverflow(page, `320x568 ${route}`);
    }
  });

  test('zero horizontal scroll at 720x450 DSF 2 (1440x900 at 200% zoom) across every main screen', async ({
    browser,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const context = await browser.newContext({
      viewport: { width: 720, height: 450 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    try {
      const today = localDay();
      await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));
      for (const route of MAIN_ROUTES(today)) {
        await gotoAndWaitForHeading(page, route);
        await assertNoHorizontalOverflow(page, `720x450@2x ${route}`);
      }
    } finally {
      await context.close();
    }
  });

  test('real SetRow has zero overflow across 722/332/306/280 widths and 0.875x-3.0x root font sizes', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await page.setViewportSize({ width: 1024, height: 900 });
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.activeWorkout}`);
    const setList = page.locator('.set-list').first();
    await expect(setList).toBeVisible({ timeout: 15_000 });
    await expect(setList.locator('[data-ui="set-row"]').first()).toBeVisible();

    const widths = [722, 332, 306, 280];
    // 0.875x to 3.0x in 0.05 steps (43 scales x 4 widths = 172 checks)
    const scales = Array.from({ length: 43 }, (_, i) => Number((0.875 + i * 0.05).toFixed(3)));

    const failures = await page.evaluate(
      ({ targetWidths, targetScales }) => {
        const list = document.querySelector<HTMLElement>('.set-list');
        if (!list) return ['Missing .set-list'];
        const bad: string[] = [];
        const origW = list.style.width;
        const origMaxW = list.style.maxWidth;
        const origFont = document.documentElement.style.fontSize;

        for (const w of targetWidths) {
          list.style.width = `${String(w)}px`;
          list.style.maxWidth = `${String(w)}px`;
          for (const scale of targetScales) {
            document.documentElement.style.fontSize = `${String(16 * scale)}px`;
            list.getBoundingClientRect();
            const listRect = list.getBoundingClientRect();
            const rows = list.querySelectorAll<HTMLElement>('[data-ui="set-row"]');
            for (const row of rows) {
              if (row.scrollWidth > row.clientWidth + 1) {
                bad.push(
                  `w=${String(w)} s=${String(scale)}: ` +
                    `row scrollWidth=${String(row.scrollWidth)} > clientWidth=${String(row.clientWidth)}`,
                );
              }
              const rowRect = row.getBoundingClientRect();
              if (rowRect.right > listRect.right + 1.5) {
                bad.push(
                  `w=${String(w)} s=${String(scale)}: ` +
                    `row right=${String(rowRect.right)} > list right=${String(listRect.right)}`,
                );
              }
            }
          }
        }
        list.style.width = origW;
        list.style.maxWidth = origMaxW;
        document.documentElement.style.fontSize = origFont;
        return bad;
      },
      { targetWidths: widths, targetScales: scales },
    );

    expect(failures).toEqual([]);
  });
});

test.describe('Q4 text resize (1.4.4) and text spacing (1.4.12) — bypassCSP context only', () => {
  // Per Q4 spec Deliverable 9: `bypassCSP: true` is used ONLY by this describe block in reflow.spec.ts
  // so WCAG 1.4.12 text-spacing user stylesheets can be injected without loosening the app CSP.
  test.use({ bypassCSP: true });

  test('200% root text (WCAG 1.4.4) and text spacing (WCAG 1.4.12) cause no overflow on main screens', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await page.setViewportSize({ width: 390, height: 844 });
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    const routes = [
      '/today',
      `/food/${today}`,
      '/train',
      '/progress',
      '/body',
      '/targets',
      '/settings/general',
    ];
    for (const route of routes) {
      await gotoAndWaitForHeading(page, route);

      // WCAG 1.4.4: 200% root text size (32px). Await 2 rAFs so SegmentedControl's
      // MutationObserver/ResizeObserver layout recheck settles before measuring scrollWidth.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            document.documentElement.style.fontSize = '32px';
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );
      await assertNoHorizontalOverflow(page, `200% text @ 390x844 ${route}`);

      // WCAG 1.4.12: user text-spacing override stylesheet
      await page.addStyleTag({
        content: `
          * {
            line-height: 1.5 !important;
            letter-spacing: 0.12em !important;
            word-spacing: 0.16em !important;
          }
          p {
            margin-bottom: 2em !important;
          }
        `,
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            document.documentElement.style.fontSize = '16px';
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );
      await assertNoHorizontalOverflow(page, `1.4.12 text spacing @ 390x844 ${route}`);
    }
  });

  // Q4-BUG-4: MacroSummary stacks EnergyRing above MeterBars via a container query when the
  // card cannot fit both side-by-side at 200% root text (WCAG 1.4.4/1.4.10).
  test('Q4-BUG-4: /food/<today> at 200% root text (390x844) keeps MacroSummary within viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    await gotoAndWaitForHeading(page, `/food/${today}`);
    await page.locator('[data-ui="energy-ring"]').first().waitFor({ state: 'visible' });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          document.documentElement.style.fontSize = '32px';
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );
    await assertNoHorizontalOverflow(page, `200% text @ 390x844 /food/${today}`);
  });

  // K56: at 320 px with 200% text every bottom tab label stays whole with a gap to its neighbours, and the `/body`
  // card title "Measurements" does not break mid-word (docs/KNOWN_ISSUES.md K56).
  test('K56: at 320x568 with 200% text bottom tab labels keep separation and /body Measurements heading does not break mid-word', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));
    // /progress makes the longest label ("Progress") the bold, current one.
    for (const path of ['/progress', '/body']) {
      await gotoAndWaitForHeading(page, path);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '32px';
      });
      const nav = page.locator('nav[aria-label="Bottom navigation"]');
      // The bar grows with the text (tab height in rem); measure once the new layout is drawn.
      await expect
        .poll(() => nav.evaluate((el) => el.getBoundingClientRect().height))
        .toBeGreaterThan(70);
      const tabs = await nav.evaluate((el) =>
        Array.from(el.querySelectorAll<HTMLElement>('a')).map((link) => {
          const label = link.querySelector<HTMLElement>('span:not(.sr-only)');
          const style = getComputedStyle(link);
          const box = link.getBoundingClientRect();
          const text = label?.getBoundingClientRect();
          const content =
            box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return {
            name: label?.textContent ?? '',
            top: Math.round(box.top),
            width: box.width,
            height: box.height,
            content,
            labelLeft: text?.left ?? 0,
            labelRight: text?.right ?? 0,
            labelWidth: label?.scrollWidth ?? 0,
            clipped: label ? label.scrollWidth > label.clientWidth + 0.5 : true,
            ellipsis: label ? getComputedStyle(label).textOverflow === 'ellipsis' : true,
          };
        }),
      );
      expect(tabs.map((tab) => tab.name)).toEqual(['Today', 'Food', 'Train', 'Progress', 'More']);
      expect(new Set(tabs.map((tab) => tab.top)).size, `${path}: one row of tabs`).toBe(1);
      for (const [i, tab] of tabs.entries()) {
        expect(tab.width, `${path} ${tab.name}: target width`).toBeGreaterThanOrEqual(44);
        expect(tab.height, `${path} ${tab.name}: target height`).toBeGreaterThanOrEqual(44);
        expect(tab.clipped || tab.ellipsis, `${path} ${tab.name}: label whole`).toBe(false);
        // Room for a system font up to 10% wider than the test machine's (SF Pro on an iPhone).
        expect(
          tab.labelWidth,
          `${path} ${tab.name}: label fits its tab with room`,
        ).toBeLessThanOrEqual(tab.content * 0.9);
        const next = tabs[i + 1];
        if (next) {
          expect(
            next.labelLeft - tab.labelRight,
            `${path} ${tab.name}|${next.name}: gap`,
          ).toBeGreaterThanOrEqual(8);
        }
      }
    }
    // Still on /body at 200% text: "Measurements" sits on one line.
    const lines = await page.evaluate(() => {
      const title = Array.from(
        document.querySelectorAll('main h2, main h3, main [data-ui="card"] *'),
      ).find((el) => el.childElementCount === 0 && el.textContent.trim() === 'Measurements');
      if (!title) return -1;
      const range = document.createRange();
      range.selectNodeContents(title);
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
    });
    expect(lines, '/body "Measurements" on one line').toBe(1);
  });
});
