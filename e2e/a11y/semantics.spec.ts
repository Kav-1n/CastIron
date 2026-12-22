import type { Page } from '@playwright/test';
import { expect, test } from '../support/journey';
import { installClock, localDay, returningSettings, seedJourney } from '../support/records';
import { A11Y_IDS, a11yTimeoutMs, buildLoadedA11yDataset, gotoAndWaitForHeading } from './helpers';

/**
 * Q4 Deliverable 11 — Accessibility semantics (WCAG 2.4.2, 2.5.3, 2.5.7, 3.3.2, 3.3.8, 4.1.2, 4.1.3,
 * ARCH §16, components.md §4.7).
 */

interface LiveMutation {
  readonly politeness: string;
  readonly role: string;
  readonly text: string;
}

declare global {
  interface Window {
    __q4LiveLog?: LiveMutation[];
  }
}

async function installLiveObserver(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__q4LiveLog = [];
    const logRegion = (el: Element) => {
      const role = el.getAttribute('role') ?? '';
      const politeness =
        el.getAttribute('aria-live') ?? (role === 'alert' ? 'assertive' : 'polite');
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      if (text) {
        window.__q4LiveLog?.push({ politeness, role, text });
      }
    };
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        const targetEl = m.target instanceof Element ? m.target : m.target.parentElement;
        const liveHost = targetEl?.closest('[aria-live], [role="status"], [role="alert"]');
        if (liveHost) logRegion(liveHost);
        for (const added of m.addedNodes) {
          if (!(added instanceof Element)) continue;
          if (added.matches('[aria-live], [role="status"], [role="alert"]')) {
            logRegion(added);
          }
          for (const nested of added.querySelectorAll(
            '[aria-live], [role="status"], [role="alert"]',
          )) {
            logRegion(nested);
          }
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}

test.describe('Q4 semantics — charts, live regions, forms, names, auth, landmarks, dragging & toasts', () => {
  test('every chart screen provides a text summary and an accessible data table (components.md §4.7)', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Engine-independent DOM semantics check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    const chartRoutes = [
      '/today',
      `/food/${today}`,
      '/body',
      '/progress',
      '/progress/strength',
      `/progress/exercise/${A11Y_IDS.exerciseId}`,
      '/progress/volume',
      '/progress/nutrition',
    ];

    for (const route of chartRoutes) {
      await gotoAndWaitForHeading(page, route);
      // Wait for either an already-visible table (e.g. /progress/volume) or a "Show data table" / "Data table" toggle
      const tableOrToggle = page
        .getByRole('button', { name: /data table|show table/i })
        .or(
          page.locator(
            'main table:visible, main [role="table"]:visible, main [role="grid"]:visible',
          ),
        )
        .first();
      await tableOrToggle.waitFor({ state: 'visible', timeout: 15_000 });
      const chartSurfaceSelector = [
        'main [data-ui="chart-canvas"]',
        'main [data-ui="muscle-map"]',
        'main [data-ui="energy-ring"]',
        'main svg[role="img"][aria-label]',
      ].join(', ');
      // Wait for lazy chart surfaces (e.g. MuscleMap on /progress/volume) before inspecting the DOM.
      await page
        .locator(chartSurfaceSelector)
        .first()
        .waitFor({ state: 'attached', timeout: 15_000 });

      // Verify real chart surfaces (not arbitrary icons) each carry a non-empty text summary
      // before toggling to the accessible data table (ChartContainer swaps canvas for table).
      const chartSummaryCheck = await page.evaluate((selector) => {
        const surfaces = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
          (el) => {
            const st = getComputedStyle(el);
            return st.display !== 'none' && st.visibility !== 'hidden';
          },
        );
        const hosts = new Set<HTMLElement>();
        for (const s of surfaces) {
          const host =
            s.closest<HTMLElement>('figure, section, [data-ui="card"]') ?? s.parentElement;
          if (host) hosts.add(host);
        }
        const missing: string[] = [];
        const summaries: string[] = [];
        for (const host of hosts) {
          const visibleTextNode = Array.from(
            host.querySelectorAll<HTMLElement>('figcaption, p'),
          ).find((el) => {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') return false;
            return el.textContent.replace(/\s+/g, ' ').trim().length >= 5;
          });
          const ariaImg = host.matches('[role="img"][aria-label]')
            ? host
            : host.querySelector<HTMLElement>('[role="img"][aria-label]');
          const ariaLabel = ariaImg?.getAttribute('aria-label')?.trim() ?? '';
          const visibleSummary = visibleTextNode?.textContent.replace(/\s+/g, ' ').trim() ?? '';
          if (visibleSummary.length === 0 && ariaLabel.length === 0) {
            missing.push(host.tagName.toLowerCase());
          } else if (
            host.querySelector('[data-ui="chart-canvas"], [data-ui="muscle-map"]') &&
            visibleSummary.length === 0
          ) {
            missing.push(`${host.tagName.toLowerCase()}(no visible p/figcaption summary)`);
          } else {
            summaries.push(visibleSummary || ariaLabel);
          }
        }
        return { surfaceCount: surfaces.length, summaries, missing };
      }, chartSurfaceSelector);
      expect(
        chartSummaryCheck.surfaceCount,
        `Expected at least one chart surface on ${route}`,
      ).toBeGreaterThan(0);
      expect(
        chartSummaryCheck.missing,
        `Chart host missing visible text summary on ${route}`,
      ).toEqual([]);
      expect(
        chartSummaryCheck.summaries.length,
        `Expected non-empty chart text summary on ${route}`,
      ).toBeGreaterThan(0);

      const tableToggles = page.getByRole('button', { name: /data table|show table/i });
      const toggleCount = await tableToggles.count();
      for (let i = 0; i < toggleCount; i += 1) {
        const btn = tableToggles.nth(i);
        await expect(btn).toBeVisible({ timeout: 10_000 });
        await btn.click();
      }

      const tableCount = await page
        .locator('main table, main [role="table"], main [role="grid"]')
        .count();
      expect(tableCount, `Expected at least one accessible data table on ${route}`).toBeGreaterThan(
        0,
      );
    }
  });

  test('rest timer live region announces start, 10 s left, and done politely — never every second (ARCH §16)', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const { today } = await installClock(page, '2026-12-06T09:10:00.000Z');
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.activeWorkout}`);
    await page
      .locator('[data-ui="set-row"]')
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 });

    await installLiveObserver(page);

    // Tick set 1 to auto-start the 90 s rest timer
    const firstSwitch = page
      .locator('[data-ui="set-row"]')
      .first()
      .locator('input[type="checkbox"]')
      .first();
    await firstSwitch.click();
    await expect(firstSwitch).toBeChecked({ timeout: 10_000 });

    // Advance the virtual clock in 1-second ticks across the full 90 s rest duration (+2 s buffer)
    for (let sec = 0; sec < 92; sec += 1) {
      await page.clock.fastForward(1_000);
    }

    const log = await page.evaluate(() => window.__q4LiveLog ?? []);
    const politeTexts = log.filter((m) => m.politeness === 'polite').map((m) => m.text);

    // Deduplicate consecutive identical mutations caused by React DOM updates
    const uniquePolite = politeTexts.filter((t, i) => i === 0 || t !== politeTexts[i - 1]);
    const timerMessages = uniquePolite.filter((t) => /rest|10 seconds/i.test(t));

    expect(
      timerMessages.some((t) => /rest timer started/i.test(t)),
      `Expected rest timer start announcement, got: ${JSON.stringify(timerMessages)}`,
    ).toBe(true);
    expect(
      timerMessages.some((t) => /10 seconds remaining/i.test(t)),
      `Expected 10 seconds remaining announcement, got: ${JSON.stringify(timerMessages)}`,
    ).toBe(true);
    expect(
      timerMessages.some((t) => /rest complete/i.test(t)),
      `Expected rest complete announcement, got: ${JSON.stringify(timerMessages)}`,
    ).toBe(true);
    // Must NEVER announce each second (90 ticks must produce <= 5 timer announcements, not ~90)
    expect(
      timerMessages.length,
      `Rest timer must not announce every second; got ${String(timerMessages.length)}: ` +
        JSON.stringify(timerMessages),
    ).toBeLessThanOrEqual(5);
  });

  test(
    'sync status announces politely, urgent errors are assertive, ' +
      'and toasts are status messages (WCAG 4.1.3)',
    async ({ page, browserName }) => {
      test.setTimeout(a11yTimeoutMs(browserName));
      const today = localDay();
      await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

      // Trigger an error state on Quick Add first (before mutating syncState, so we never navigate
      // while `signedIn: true` without a session cookie) and verify scoped form error + assertive live region.
      await gotoAndWaitForHeading(page, `/food/${today}/add?tab=quick`);
      await installLiveObserver(page);

      const quickEnergyInput = page.locator('main input[inputmode="decimal"]').first();
      const quickFormErr = quickEnergyInput.locator('xpath=ancestor::form').first();
      const quickSubmitBtn = quickFormErr.getByRole('button', { name: /^Add\b/i }).first();

      // 1. Empty submit must render a scoped form alert and announce it in an assertive live region
      await quickSubmitBtn.click();
      const formAlert = quickFormErr.locator('[role="alert"]').first();
      await expect(formAlert).toBeVisible({ timeout: 5_000 });
      const formAlertText = (await formAlert.textContent())?.trim() ?? '';
      expect(
        formAlertText.length,
        'Quick Add form alert must have visible error text',
      ).toBeGreaterThan(0);
      await expect
        .poll(async () => {
          const log = await page.evaluate(() => window.__q4LiveLog ?? []);
          return log.some((m) => m.politeness === 'assertive' && m.text.includes(formAlertText));
        })
        .toBe(true);

      // 2. Invalid field value must mark the field aria-invalid="true" with aria-describedby visible text
      await quickEnergyInput.fill('abc');
      await quickSubmitBtn.click();
      await expect(quickEnergyInput).toHaveAttribute('aria-invalid', 'true');
      const fieldErrCheck = await quickEnergyInput.evaluate((el) => {
        const form = el.closest('form');
        const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
        const visibleTexts = ids
          .map((id) => document.getElementById(id))
          .filter((node): node is HTMLElement => {
            if (!node || !form?.contains(node)) return false;
            const st = getComputedStyle(node);
            const rect = node.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && rect.height > 0;
          })
          .map((node) => node.textContent.trim())
          .filter(Boolean);
        return visibleTexts;
      });
      expect(
        fieldErrCheck.length,
        'Invalid Quick Add input must link aria-describedby to visible error text inside the form',
      ).toBeGreaterThan(0);

      await gotoAndWaitForHeading(page, '/today');

      // Assert both polite and assertive live regions are mounted in the shell
      await expect(page.locator('[role="status"][aria-live="polite"]').first()).toBeAttached();
      await expect(page.locator('[role="alert"][aria-live="assertive"]').first()).toBeAttached();

      await installLiveObserver(page);

      // Trigger a water toast on /today: must announce via status message without stealing focus
      const waterBtn = page.getByRole('button', { name: /Water|\+250/i }).first();
      await waterBtn.focus();
      await waterBtn.click();
      const toastEl = page.locator('[data-ui="toast"]').first();
      await expect(toastEl).toBeVisible({ timeout: 5_000 });
      const toastSemantics = await toastEl.evaluate((el) => {
        const closestStatusOrAlert = el.closest('[role="status"], [role="alert"]');
        const msgNode = el.querySelector('p, span');
        const message = (msgNode?.textContent ?? el.textContent).replace(/\s+/g, ' ').trim();
        return {
          hasClosestLiveRole: closestStatusOrAlert !== null,
          message,
          focusedInsideToast: el.contains(document.activeElement),
        };
      });
      expect(toastSemantics.focusedInsideToast, 'Toast must not steal focus').toBe(false);
      expect(toastSemantics.message.length, 'Toast must show non-empty text').toBeGreaterThan(0);
      // WCAG 4.1.3: toast must sit in a role="status"/"alert" container (`closest`) OR announce its
      // exact message inside ToastRegion's own sibling role="status"/"alert" live region (never an
      // unrelated live region elsewhere on the page, and never role="region" alone).
      if (!toastSemantics.hasClosestLiveRole) {
        await expect
          .poll(async () =>
            toastEl.evaluate((el, msg) => {
              const region = el.closest('[role="region"][aria-label="Notifications"]');
              const host = region?.parentElement;
              if (!host) return false;
              const ownLiveNodes = Array.from(
                host.querySelectorAll<HTMLElement>(
                  ':scope > [role="status"], :scope > [role="alert"]',
                ),
              );
              return ownLiveNodes.some((node) => node.textContent.includes(msg));
            }, toastSemantics.message),
          )
          .toBe(true);
      }

      // Hold the leader lock and persist a sync status transition (same pattern as e2e/shell.spec.ts),
      // then broadcast `status` so SyncBadge transitions and announces politely.
      await page.evaluate(async () => {
        await new Promise<void>((acquired) => {
          void navigator.locks.request('castiron-sync', () => {
            acquired();
            return new Promise<void>(() => {});
          });
        });
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
          'encrypt',
          'decrypt',
        ]);
        await new Promise<void>((resolve, reject) => {
          const openReq = indexedDB.open('castiron');
          openReq.onerror = () => {
            reject(openReq.error ?? new Error('open failed'));
          };
          openReq.onsuccess = () => {
            const db = openReq.result;
            const tx = db.transaction(['syncState', 'keys'], 'readwrite');
            tx.objectStore('syncState').put({
              key: 'identity',
              value: {
                userId: '00000000-0000-4000-8000-000000000098',
                username: 'a11y_sync_probe',
                dekGen: 1,
                deviceName: 'Test',
                signedIn: true,
              },
            });
            tx.objectStore('syncState').put({
              key: 'status',
              value: {
                state: 'offline',
                pending: 2,
                lastSyncAt: null,
                message: null,
              },
            });
            tx.objectStore('keys').put({
              id: 'dek',
              userId: '00000000-0000-4000-8000-000000000098',
              dekGen: 1,
              key,
              storedAt: Date.now(),
            });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error ?? new Error('tx failed'));
            };
          };
        });
        const ch = new BroadcastChannel('castiron-sync');
        ch.postMessage({ type: 'status', status: 'offline' });
        ch.close();
      });

      await expect
        .poll(async () => {
          const log = await page.evaluate(() => window.__q4LiveLog ?? []);
          return log.some((m) => m.politeness === 'polite' && /offline/i.test(m.text));
        })
        .toBe(true);
    },
  );

  test(
    'form fields have visible labels, errors use aria-describedby, ' +
      'and numeric fields use inputMode="decimal"',
    async ({ page, browserName }) => {
      test.setTimeout(a11yTimeoutMs(browserName));
      const today = localDay();
      await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

      // On desktop the diary h1 can appear before the Add Food pane loads.
      const quickRoute = `/food/${today}/add?tab=quick`;
      const quickAdd = page.getByRole('form', { name: 'Quick add' });
      const formRoutes = [
        [quickRoute, quickAdd],
        ['/body', page.getByRole('heading', { name: 'Recent weigh-ins', exact: true })],
        ['/targets', page.getByRole('heading', { name: 'Target mode', exact: true })],
        ['/account/signup', page.locator('main input').nth(1)],
      ] as const;
      for (const [route, ready] of formRoutes) {
        await gotoAndWaitForHeading(page, route);
        await expect(ready).toBeVisible();
        const unlabeled = await page.evaluate(() => {
          const bad: string[] = [];
          const fields = Array.from(
            document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
              'main input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), main textarea, main select',
            ),
          );
          for (const field of fields) {
            const st = getComputedStyle(field);
            if (st.display === 'none' || st.visibility === 'hidden') continue;
            const hasLabelFor = field.id
              ? document.querySelector(`label[for="${CSS.escape(field.id)}"]`) !== null
              : false;
            const hasWrappingLabel = field.closest('label') !== null;
            const hasAriaLabelledBy = Boolean(field.getAttribute('aria-labelledby'));
            const hasAriaLabel = Boolean(field.getAttribute('aria-label'));
            if (!hasLabelFor && !hasWrappingLabel && !hasAriaLabelledBy && !hasAriaLabel) {
              bad.push(`${field.tagName}[name="${field.getAttribute('name') ?? ''}"]`);
            }
          }
          return bad;
        });
        expect(unlabeled, `Unlabeled inputs on ${route}`).toEqual([]);
      }

      // Verify numeric fields in Quick Add carry inputMode="decimal"
      await gotoAndWaitForHeading(page, quickRoute);
      await expect(quickAdd).toBeVisible();
      const decimals = page.locator('main input[inputmode="decimal"]');
      await expect
        .poll(() => decimals.count(), 'Quick Add numeric inputs must set inputMode="decimal"')
        .toBeGreaterThanOrEqual(4);

      // Verify invalid input wires aria-describedby to its error message
      const energyInput = decimals.first();
      const quickForm = energyInput.locator('xpath=ancestor::form').first();
      await energyInput.fill('abc');
      await quickForm
        .getByRole('button', { name: /^Add\b/i })
        .first()
        .click();
      const describedCheck = await energyInput.evaluate((el) => {
        const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
        const texts = ids
          .map((id) => document.getElementById(id)?.textContent.trim() ?? '')
          .filter(Boolean);
        return { invalid: el.getAttribute('aria-invalid'), texts };
      });
      expect(describedCheck.invalid).toBe('true');
      expect(describedCheck.texts.length).toBeGreaterThan(0);
    },
  );

  test('accessible names contain visible labels (WCAG 2.5.3 Label in Name)', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Engine-independent DOM semantics check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    const routes = [
      '/today',
      `/food/${today}`,
      '/train',
      '/progress',
      '/body',
      '/settings/general',
    ];
    const mismatches: string[] = [];

    for (const route of routes) {
      await gotoAndWaitForHeading(page, route);
      const found = await page.evaluate((currentRoute) => {
        const bad: string[] = [];
        const normalize = (s: string) =>
          s
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s]/gu, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const controls = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button, a[href], [role="button"], [role="tab"], [role="switch"]',
          ),
        );
        for (const el of controls) {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          if (el.closest('[aria-hidden="true"], .sr-only')) continue;
          const ariaLabel = el.getAttribute('aria-label');
          if (!ariaLabel) continue; // When aria-label isn't overriding text, visible text IS the name.

          // Gather visible non-sr-only, non-aria-hidden text inside the control
          const clone = el.cloneNode(true) as HTMLElement;
          for (const hidden of clone.querySelectorAll('[aria-hidden="true"], .sr-only, kbd')) {
            hidden.remove();
          }
          const visibleText = normalize(clone.textContent);
          if (!visibleText) continue; // Icon-only button
          const accName = normalize(ariaLabel);
          if (!accName.includes(visibleText)) {
            bad.push(`${currentRoute}: visible="${visibleText}" not in aria-label="${ariaLabel}"`);
          }
        }
        return bad;
      }, route);
      mismatches.push(...found);
    }

    expect(mismatches, `WCAG 2.5.3 Label in Name violations:\n${mismatches.join('\n')}`).toEqual(
      [],
    );
  });

  test('passphrase and recovery fields allow paste and carry autocomplete attributes (WCAG 3.3.8)', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Engine-independent DOM semantics check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });

    const checks = [
      { route: '/account/signup', expectedAutocomplete: ['username', 'new-password'] },
      { route: '/account/signin', expectedAutocomplete: ['username', 'current-password'] },
      { route: '/account/recover', expectedAutocomplete: ['username', 'off'] },
    ] as const;

    for (const item of checks) {
      await gotoAndWaitForHeading(page, item.route);
      await expect(page.locator('main input').nth(1)).toBeAttached();
      const inputs = await page.evaluate(() => {
        return Array.from(document.querySelectorAll<HTMLInputElement>('main input')).map(
          (input) => {
            const pasteEvent = new Event('paste', { bubbles: true, cancelable: true });
            const notPrevented = input.dispatchEvent(pasteEvent);
            const label =
              (input.id
                ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`)?.textContent
                : null) ??
              input.getAttribute('aria-label') ??
              '';
            return {
              label: label.trim(),
              type: input.type,
              autocomplete: input.getAttribute('autocomplete') ?? '',
              pasteAllowed: notPrevented,
            };
          },
        );
      });

      const authInputs = inputs.filter(
        (inp) =>
          /username|passphrase|password|recovery/i.test(inp.label) || inp.type === 'password',
      );
      expect(authInputs.length, `Expected auth inputs on ${item.route}`).toBeGreaterThanOrEqual(2);
      for (const inp of authInputs) {
        expect(inp.pasteAllowed, `Paste must not be blocked on ${item.route} (${inp.label})`).toBe(
          true,
        );
        expect(
          inp.autocomplete.length,
          `autocomplete attribute required on ${item.route} (${inp.label})`,
        ).toBeGreaterThan(0);
      }
      for (const expectedAc of item.expectedAutocomplete) {
        expect(
          authInputs.some((inp) => inp.autocomplete === expectedAc),
          `Expected autocomplete="${expectedAc}" on ${item.route}, got ${JSON.stringify(authInputs)}`,
        ).toBe(true);
      }
    }
  });

  test('routes have <html lang>, one h1, landmarks, and distinct <title> (WCAG 2.4.2)', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Engine-independent DOM semantics check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    const routes = [
      '/today',
      `/food/${today}`,
      '/train',
      '/progress',
      '/body',
      '/targets',
      '/more',
      '/settings/general',
      '/account',
      '/data',
      '/about',
      '/diagnostics',
    ];

    const titles = new Set<string>();
    for (const route of routes) {
      await gotoAndWaitForHeading(page, route);
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.locator('nav').first()).toBeAttached();
      const structure = await page.evaluate(() => {
        const visibleH1s = Array.from(document.querySelectorAll('h1')).filter((el) => {
          const st = getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden';
        });
        return {
          lang: document.documentElement.getAttribute('lang') ?? '',
          title: document.title.trim(),
          h1Count: visibleH1s.length,
          mainCount: document.querySelectorAll('main').length,
          navCount: document.querySelectorAll('nav').length,
        };
      });

      expect(structure.lang, `<html lang> on ${route}`).toMatch(/^en\b/i);
      expect(structure.h1Count, `Exactly one visible <h1> on ${route}`).toBe(1);
      expect(structure.mainCount, `Exactly one <main> landmark on ${route}`).toBe(1);
      expect(structure.navCount, `At least one <nav> landmark on ${route}`).toBeGreaterThanOrEqual(
        1,
      );
      expect(structure.title.length, `Non-empty <title> on ${route}`).toBeGreaterThan(0);
      titles.add(structure.title);
    }

    // Every distinct top-level route must produce a distinct page title (WCAG 2.4.2)
    expect(
      titles.size,
      `Expected ${String(routes.length)} distinct titles, got ${JSON.stringify([...titles])}`,
    ).toBe(routes.length);
  });

  test('reordering lists provides non-drag button alternatives (WCAG 2.5.7)', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    // 1. Customize Today cards reorder controls
    await gotoAndWaitForHeading(page, '/today');
    await page
      .getByRole('button', { name: /Customize/i })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: /Move .* up|Move up/i }).first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Move .* down|Move down/i }).first(),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    // 2. Active workout logger exercise reorder controls (inside exercise actions menu)
    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.activeWorkout}`);
    const exerciseMenuBtn = page
      .locator('main')
      .getByRole('button', { name: /More actions|Exercise actions|options/i })
      .first();
    await expect(exerciseMenuBtn).toBeVisible({ timeout: 15_000 });
    await exerciseMenuBtn.click();
    await expect(page.getByRole('menuitem', { name: /Move down|Move up/i }).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('Escape');

    // 3. Routine editor exercise reorder controls
    await gotoAndWaitForHeading(page, `/train/routines/${A11Y_IDS.routine}`);
    await expect(
      page.getByRole('button', { name: /Move .* (up|down)|Move up|Move down/i }).first(),
    ).toBeVisible({ timeout: 15_000 });

    // 4. Recipe editor ingredient reorder controls
    await gotoAndWaitForHeading(page, `/food/library/recipes/${A11Y_IDS.recipe}`);
    await expect(
      page.getByRole('button', { name: /Move .* (up|down)|Move up|Move down/i }).first(),
    ).toBeVisible({ timeout: 15_000 });
  });
});
