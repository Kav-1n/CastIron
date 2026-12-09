import { mkdirSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import {
  expect,
  expectNoAxeViolations,
  test,
  unexpectedErrors,
  watchConsoleErrors,
} from './support/test';

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

async function shoot(page: Page, name: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  mkdirSync('.shots/B8', { recursive: true });
  await page.screenshot({ path: `.shots/B8/${name}.png`, fullPage: false });
}

test.describe('settings sections, install card, and SW update deferral (PL-8, PL-3, ON-4, PL-2)', () => {
  test.describe('settings & install card (seeded)', () => {
    test.use({ serviceWorkers: 'block' });

    test('[PL-8] [PL-3] renders /settings and general/privacy/storage sections at 390x844 and 1440x900, persists preferences, toggles shortcuts, and passes axe', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, RETURNING_SETTINGS);

      // 1. Mobile 390x844: section list -> detail -> Back to Settings, axe on each
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/settings');
      await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
      await expectNoAxeViolations(page);

      await page.getByRole('link', { name: /Units & Display/i }).click();
      await expect(page).toHaveURL(/\/settings\/general$/);
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-general-390');

      await page
        .getByRole('link', { name: /Settings/i })
        .first()
        .click();
      await expect(page).toHaveURL(/\/settings$/);

      // 2. Desktop 1440x900: SplitPane side-by-side, unit changes, keyboard shortcuts toggle, privacy & storage axe
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/settings/general');
      await expect(page.getByRole('radio', { name: 'Kilograms (kg)' })).toBeChecked();
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-general-1440');

      await page.getByRole('radio', { name: 'Pounds (lb)' }).click();
      await page.getByRole('radio', { name: 'Kilojoules (kJ)' }).click();
      await page.getByRole('radio', { name: 'Sunday' }).click();
      await expect(page.getByText('Saved')).toBeVisible();

      // Turn off single-key keyboard shortcuts: `?` no longer opens dialog, while Control+k still opens Command Palette
      await page
        .locator('label')
        .filter({ has: page.getByRole('switch', { name: /^Keyboard shortcuts/i }) })
        .click();
      await expect(page.getByRole('switch', { name: /^Keyboard shortcuts/i })).not.toBeChecked();

      await page.getByRole('main').focus();
      await page.keyboard.press('?');
      await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden();

      await page.keyboard.press('Control+k');
      await expect(page.getByLabel('Search commands and actions')).toBeVisible();
      await page.keyboard.press('Escape');

      // Reload verifies units and weekStart persisted in IndexedDB
      await page.reload();
      await expect(page.getByRole('radio', { name: 'Pounds (lb)' })).toBeChecked();
      await expect(page.getByRole('radio', { name: 'Kilojoules (kJ)' })).toBeChecked();
      await expect(page.getByRole('radio', { name: 'Sunday' })).toBeChecked();

      // Privacy section: exact Open Food Facts sentence + radio persistence + axe
      await page.goto('/settings/privacy');
      await expect(
        page.getByText(
          'Lookups send only the barcode number to Open Food Facts; nothing else about you leaves this device.',
        ),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-privacy-1440');
      await page.setViewportSize({ width: 390, height: 844 });
      await shoot(page, 'settings-privacy-390');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /^Never allow/i }) })
        .click();
      await expect(page.getByRole('radio', { name: /^Never allow/i })).toBeChecked();

      // Storage section: storage card + install card + axe
      await page.goto('/settings/storage');
      await expect(page.getByRole('heading', { name: 'On-device storage' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Home Screen & app install' })).toBeVisible();
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-storage-1440');
      await page.setViewportSize({ width: 390, height: 844 });
      await shoot(page, 'settings-storage-390');
      await page.setViewportSize({ width: 1440, height: 900 });
    });

    test('[ON-4] shows Today settings.install card on iOS Safari outside standalone after onboarding, expands 2-step guide, and dismisses for 30 days', async ({
      browser,
    }, testInfo) => {
      const baseURL = testInfo.project.use.baseURL;
      const iosContext = await browser.newContext({
        ...(baseURL ? { baseURL } : {}),
        viewport: { width: 390, height: 844 },
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
        serviceWorkers: 'block',
      });
      const watch = watchConsoleErrors(iosContext);
      try {
        const page = await iosContext.newPage();
        await seedRecords(page, RETURNING_SETTINGS);
        await page.goto('/today');
        await expect(
          page.getByRole('heading', { name: 'Add Castiron to your Home Screen' }),
        ).toBeVisible();

        await page.getByRole('button', { name: 'How to install' }).click();
        await expect(page.getByText(/1\. Tap Share in Safari's toolbar/i)).toBeVisible();
        await expect(page.getByText(/2\. Choose Add to Home Screen/i)).toBeVisible();

        await page.getByRole('button', { name: 'Not now' }).click();
        await expect(
          page.getByRole('heading', { name: 'Add Castiron to your Home Screen' }),
        ).toBeHidden();

        // Remains dismissed across reload
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
        await expect(
          page.getByRole('heading', { name: 'Add Castiron to your Home Screen' }),
        ).toBeHidden();
      } finally {
        await iosContext.close();
      }
      expect(watch.csp).toEqual([]);
      expect(unexpectedErrors(watch.errors, [])).toEqual([]);
    });
  });

  test('[PL-2] suppresses Restart update toast during an active workout, shows deferral subtext in ActiveWorkoutBar, and shows Restart toast once workout ends', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    const upstreamBase = testInfo.project.use.baseURL ?? 'http://localhost:4995';
    const upstreamUrl = new URL(upstreamBase);
    let swRevision = 1;

    // Real HTTP pass-through proxy on an ephemeral localhost port so browser-process ServiceWorker
    // script fetches (`reg.update()`) receive a byte-distinct v2 `/sw.js` in both Chromium and WebKit.
    const proxy = createServer((req, res) => {
      const reqPath = req.url ?? '/';
      const fwdHeaders: Record<string, string | string[] | undefined> = {
        ...req.headers,
        host: upstreamUrl.host,
        'accept-encoding': 'identity',
      };
      delete fwdHeaders['if-none-match'];

      const upstreamReq = httpRequest(
        {
          hostname: upstreamUrl.hostname,
          port: Number(upstreamUrl.port),
          path: reqPath,
          method: req.method ?? 'GET',
          headers: fwdHeaders,
        },
        (upstreamRes) => {
          const chunks: Buffer[] = [];
          upstreamRes.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          upstreamRes.on('end', () => {
            const outHeaders = { ...upstreamRes.headers };
            delete outHeaders['content-length'];
            delete outHeaders['transfer-encoding'];
            const pathname = reqPath.split('?')[0];
            if (pathname === '/sw.js' && swRevision > 1) {
              const updated = `${Buffer.concat(chunks).toString('utf8')}\n/* b8-sw-rev-${String(swRevision)} */\n`;
              res.writeHead(upstreamRes.statusCode ?? 200, outHeaders);
              res.end(updated);
              return;
            }
            res.writeHead(upstreamRes.statusCode ?? 200, outHeaders);
            res.end(Buffer.concat(chunks));
          });
        },
      );
      upstreamReq.on('error', () => {
        res.writeHead(502);
        res.end('proxy error');
      });
      req.pipe(upstreamReq);
    });

    await new Promise<void>((resolve) => {
      proxy.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });
    const proxyPort = (proxy.address() as AddressInfo).port;
    const proxyOrigin = `http://localhost:${String(proxyPort)}`;

    try {
      // 1. Load /train with real ServiceWorker and wait until SW controls the page
      await page.goto(`${proxyOrigin}/train`);
      await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
        timeout: 30_000,
      });
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);
      await page.waitForLoadState('networkidle');

      // 2. Start an empty workout so an active workout is in progress
      await page.getByRole('button', { name: 'Start empty workout' }).click();
      await expect(page).toHaveURL(/\/train\/workout\//);

      // Navigate to /today so ActiveWorkoutBar is mounted in the shell
      await page
        .getByRole('complementary', { name: 'Sidebar navigation' })
        .getByRole('link', { name: 'Today', exact: true })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

      // 3. Advance `/sw.js` to revision 2 and trigger a real SW update check
      swRevision = 2;
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      // 4. ActiveWorkoutBar shows "Update installs after your workout", and NO Restart toast is shown!
      const activeBar = page.getByRole('region', { name: 'Active workout and rest timer' });
      await expect(activeBar.getByText('Update installs after your workout')).toBeVisible({
        timeout: 30_000,
      });
      const notifications = page.getByRole('region', { name: 'Notifications' });
      await expect(notifications.getByRole('button', { name: 'Restart' })).toBeHidden();

      // 5. Resume active workout and discard it -> "Update ready · Restart" toast appears immediately!
      await activeBar.getByRole('button', { name: 'Resume' }).click();
      await expect(page).toHaveURL(/\/train\/workout\//);
      await page.getByRole('button', { name: 'Discard workout' }).first().click();
      const confirmDialog = page.getByRole('alertdialog');
      await expect(confirmDialog).toBeVisible();
      await confirmDialog.getByRole('button', { name: 'Discard workout' }).click();

      await expect(notifications.getByText('Update ready')).toBeVisible({ timeout: 20_000 });
      await expect(notifications.getByRole('button', { name: 'Restart' })).toBeVisible();
    } finally {
      proxy.closeAllConnections();
      await new Promise<void>((resolve) => {
        proxy.close(() => {
          resolve();
        });
      });
    }
  });

  test.describe('Q3F-1k UI kit checks on /settings/general (Q3-1-2, Q3-1-11)', () => {
    test.use({ serviceWorkers: 'block' });

    test('[Q3-1-2] SegmentedControl labels do not overlap or clip and Switches stay inside their cards at 320x568 and 390x844 with 200% text', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, RETURNING_SETTINGS);

      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ] as const) {
        await page.setViewportSize(vp);
        await page.goto('/settings/general');
        await expect(page.getByRole('radio', { name: 'Kilograms (kg)' })).toBeVisible({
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

          // Check every SegmentedControl radiogroup.
          const groups = Array.from(document.querySelectorAll<HTMLElement>('[role="radiogroup"]'));
          for (const group of groups) {
            const label = group.getAttribute('aria-label') ?? group.textContent.slice(0, 24);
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
                  `[${label}] "${item.text}" below 44px target: ${item.rect.width.toFixed(1)}x${item.rect.height.toFixed(1)}`,
                );
              }
              if (item.scrollWidth > item.clientWidth + 1) {
                issues.push(
                  `[${label}] "${item.text}" overflows its button: scrollWidth ${String(item.scrollWidth)} > clientWidth ${String(item.clientWidth)}`,
                );
              }
              if (item.rect.right > gRect.right + 1.5 || item.rect.right > vw + 1.5) {
                issues.push(
                  `[${label}] "${item.text}" spills past right edge: right=${item.rect.right.toFixed(1)} groupRight=${gRect.right.toFixed(1)} vw=${String(vw)}`,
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
                  issues.push(`[${label}] "${a.text}" overlaps "${b.text}"`);
                }
              }
            }
          }

          // Check every Switch stays inside its enclosing card and viewport, and labels/descriptions do not break mid-word.
          const switches = Array.from(document.querySelectorAll<HTMLElement>('[data-ui="switch"]'));
          for (const sw of switches) {
            const swRect = sw.getBoundingClientRect();
            const card = sw.closest<HTMLElement>('[data-ui="card"]');
            const cardRight = card ? card.getBoundingClientRect().right : vw;
            if (swRect.right > cardRight + 1 || swRect.right > vw + 1) {
              issues.push(
                `Switch spills past card/viewport: right=${swRect.right.toFixed(1)} cardRight=${cardRight.toFixed(1)} vw=${String(vw)}`,
              );
            }
            const labelCol = sw.previousElementSibling;
            if (labelCol instanceof HTMLElement) {
              for (const span of Array.from(labelCol.querySelectorAll<HTMLElement>('span'))) {
                const textNode = span.firstChild;
                if (!textNode || textNode.nodeType !== Node.TEXT_NODE) continue;
                const text = textNode.textContent ?? '';
                const wordRe = /[^\s/-]+/g;
                let match = wordRe.exec(text);
                while (match !== null) {
                  const range = document.createRange();
                  range.setStart(textNode, match.index);
                  range.setEnd(textNode, match.index + match[0].length);
                  const wordRects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
                  const rectsByLine = new Map<number, DOMRect[]>();
                  for (const r of wordRects) {
                    const y = Math.round(r.top);
                    const list = rectsByLine.get(y) ?? [];
                    list.push(r);
                    rectsByLine.set(y, list);
                  }
                  // R-n4: When Chromium applies `hyphens: auto`, line 1 emits the word prefix rect
                  // followed by a narrow generated-hyphen rect (<= 0.75 * fontSize). An unhyphenated
                  // overflow-wrap chop emits a single rect on line 1.
                  const spanCs = getComputedStyle(span);
                  const spanHyphens =
                    spanCs.getPropertyValue('hyphens') ||
                    spanCs.getPropertyValue('-webkit-hyphens');
                  const spanFontPx = Number.parseFloat(spanCs.fontSize) || 16;
                  const firstLine = [...rectsByLine.values()][0] ?? [];
                  const lastOnFirstLine = firstLine[firstLine.length - 1];
                  const isAutoHyphenated =
                    spanHyphens === 'auto' &&
                    firstLine.length >= 2 &&
                    lastOnFirstLine !== undefined &&
                    lastOnFirstLine.width <= spanFontPx * 0.75;
                  if (rectsByLine.size > 1 && !isAutoHyphenated) {
                    const lineCount = String(rectsByLine.size);
                    issues.push(
                      `Switch word "${match[0]}" broke without hyphen across ${lineCount} lines`,
                    );
                  }
                  match = wordRe.exec(text);
                }
              }
            }
          }

          return {
            groupCount: groups.length,
            switchCount: switches.length,
            issues,
          };
        }, vp.width);

        expect(report.groupCount, `at ${String(vp.width)}px`).toBeGreaterThanOrEqual(5);
        expect(report.switchCount, `at ${String(vp.width)}px`).toBeGreaterThanOrEqual(2);
        expect(report.issues, `at ${String(vp.width)}px (200% text)`).toEqual([]);
      }
    });

    test('[R-M1] SegmentedControl updates layout across 100->200->100->200->100 toggles at 390px', async ({
      page,
    }) => {
      await seedRecords(page, RETURNING_SETTINGS);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/settings/general');
      await expect(page.getByRole('radio', { name: 'Dark' })).toBeVisible({
        timeout: 15_000,
      });

      const steps = [
        { size: '100%', expected: 'row' },
        { size: '200%', expected: 'stack' },
        { size: '100%', expected: 'row' },
        { size: '200%', expected: 'stack' },
        { size: '100%', expected: 'row' },
      ] as const;

      const readLayouts = () =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('[role="radiogroup"]')).map((g) => ({
            label: g.getAttribute('aria-label') ?? g.getAttribute('aria-labelledby') ?? '',
            layout: g.getAttribute('data-layout') ?? '',
          })),
        );

      const initial = await readLayouts();
      expect(initial.length).toBeGreaterThanOrEqual(6);

      for (const [idx, step] of steps.entries()) {
        await page.evaluate((sz) => {
          document.documentElement.style.fontSize = sz;
        }, step.size);
        await expect
          .poll(async () => (await readLayouts()).map((r) => r.layout), {
            message: `/settings/general step ${String(idx + 1)} (${step.size})`,
            timeout: 5_000,
          })
          .toEqual(initial.map(() => step.expected));
      }

      // Same 100 -> 200 -> 100 -> 200 -> 100 toggle check on Quick add mode control.
      await page.goto('/food/2026-12-06/add?tab=quick');
      const quickGroup = page.getByRole('radiogroup', { name: 'Quick add mode' });
      await expect(quickGroup).toBeVisible({ timeout: 15_000 });

      for (const [idx, step] of steps.entries()) {
        await page.evaluate((sz) => {
          document.documentElement.style.fontSize = sz;
        }, step.size);
        await expect
          .poll(() => quickGroup.getAttribute('data-layout'), {
            message: `Quick add mode step ${String(idx + 1)} (${step.size})`,
            timeout: 5_000,
          })
          .toBe(step.expected);
      }
    });

    test('[Q3-1-11] off and on Switch thumbs meet WCAG 1.4.11 contrast in light, dark, light-HC, and dark-HC themes', async ({
      page,
    }) => {
      await seedRecords(page, RETURNING_SETTINGS);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/settings/general');
      await expect(
        page.getByRole('switch', { name: /Keep undo messages until I dismiss them/i }),
      ).not.toBeChecked();
      await expect(page.getByRole('switch', { name: /^Keyboard shortcuts/i })).toBeChecked();

      const cases = [
        { name: 'dark', theme: 'dark', contrast: 'no-preference', min: 3.0 },
        { name: 'light', theme: 'light', contrast: 'no-preference', min: 3.0 },
        { name: 'dark-hc', theme: 'dark', contrast: 'more', min: 4.5 },
        { name: 'light-hc', theme: 'light', contrast: 'more', min: 4.5 },
      ] as const;

      for (const c of cases) {
        await page.emulateMedia({
          colorScheme: c.theme,
          contrast: c.contrast,
          reducedMotion: 'reduce',
        });
        await page.evaluate(
          ({ t, hc }) => {
            document.documentElement.dataset.theme = t;
            if (hc) {
              document.documentElement.dataset.contrast = 'more';
            } else {
              delete document.documentElement.dataset.contrast;
            }
          },
          { t: c.theme, hc: c.contrast === 'more' },
        );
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

        const result = await page.evaluate(() => {
          const parseRgb = (css: string): [number, number, number] => {
            const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(css);
            if (!m) throw new Error(`Could not parse color: ${css}`);
            return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
          };
          const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          const lum = ([r, g, b]: [number, number, number]) =>
            0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
          const measure = (selector: string) => {
            const track = document.querySelector<HTMLElement>(selector);
            if (!track || !track.firstElementChild) {
              throw new Error(`Missing switch for ${selector}`);
            }
            const trackBg = getComputedStyle(track).backgroundColor;
            const thumbBg = getComputedStyle(track.firstElementChild).backgroundColor;
            const l1 = lum(parseRgb(trackBg));
            const l2 = lum(parseRgb(thumbBg));
            const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            return { trackBg, thumbBg, ratio };
          };
          return {
            off: measure('[data-ui="switch"]:not([data-selected])'),
            on: measure('[data-ui="switch"][data-selected]'),
          };
        });

        expect(
          result.off.ratio,
          `${c.name} off thumb (${result.off.thumbBg}) on track (${result.off.trackBg}) = ${result.off.ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(c.min);
        expect(
          result.on.ratio,
          `${c.name} on thumb (${result.on.thumbBg}) on track (${result.on.trackBg}) = ${result.on.ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(c.min);
      }
    });
  });
});

/** Q3-1-3: the flow header is the shared PageHeader; at 200% text its title, back link and actions still fit. */
async function measureFlowHeader(
  page: Page,
  backName: RegExp,
  actionName?: string,
): Promise<{
  readonly h1Text: string;
  readonly h1Clipped: boolean;
  readonly back: { readonly width: number; readonly height: number } | null;
  readonly action: {
    readonly left: number;
    readonly right: number;
    readonly height: number;
  } | null;
  readonly vw: number;
  readonly overflow: number;
}> {
  const header = page.locator('main header').first();
  const h1 = header.locator('h1');
  await expect(h1).toBeVisible({ timeout: 15_000 });
  const backBox = await header.getByRole('link', { name: backName }).boundingBox();
  const actionBox = actionName
    ? await header.getByRole('button', { name: actionName }).boundingBox()
    : null;
  const dims = await h1.evaluate((el) => ({
    text: el.textContent,
    clipped: el.scrollWidth > el.clientWidth,
    vw: document.documentElement.clientWidth,
    // The header's own boxes and text only: page content below it is out of this check's scope.
    overflow: (() => {
      const header = el.closest('header');
      if (!header) return 0;
      let right = header.getBoundingClientRect().right;
      for (const node of header.querySelectorAll('*'))
        right = Math.max(right, node.getBoundingClientRect().right);
      const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        right = Math.max(right, range.getBoundingClientRect().right);
      }
      return Math.ceil(right - document.documentElement.clientWidth);
    })(),
  }));
  return {
    h1Text: dims.text,
    h1Clipped: dims.clipped,
    back: backBox ? { width: backBox.width, height: backBox.height } : null,
    action: actionBox
      ? { left: actionBox.x, right: actionBox.x + actionBox.width, height: actionBox.height }
      : null,
    vw: dims.vw,
    overflow: dims.overflow,
  };
}

async function setTextSize(page: Page, zoom: '100%' | '200%'): Promise<void> {
  await page.evaluate((z) => {
    document.documentElement.style.fontSize = z === '100%' ? '' : z;
  }, zoom);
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
}

test.describe('phone settings section header (Q3-1-3)', () => {
  test('uses the shared header with a 44 px back link and an unclipped title at 320 and 390 px with 200% text', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING_SETTINGS);
    for (const width of [320, 390] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/settings/general');
      await setTextSize(page, '200%');
      const tag = `/settings/general @ ${String(width)}/200%`;
      const m = await measureFlowHeader(page, /^Back to Settings$/);
      expect.soft(m.h1Text, `${tag}: title`).toBe('Units & Display');
      expect.soft(m.h1Clipped, `${tag}: title not clipped`).toBe(false);
      expect.soft(m.overflow, `${tag}: header inside the screen`).toBeLessThanOrEqual(0);
      expect.soft(m.back?.width ?? 0, `${tag}: back link width`).toBeGreaterThanOrEqual(44);
      expect.soft(m.back?.height ?? 0, `${tag}: back link height`).toBeGreaterThanOrEqual(44);
      const pinned = await page.locator('main header').first().getAttribute('data-pinned');
      expect.soft(pinned, `${tag}: the shared sticky header`).not.toBeNull();
    }
  });
});
