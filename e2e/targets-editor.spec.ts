import type { Page } from '@playwright/test';
import { seedRecords, type SeedRecordsInput } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const SETTINGS_ID = '00000000-0000-4000-8000-000000000001';

/** The local calendar day, as the app writes it (`YYYY-MM-DD`). */
function localDay(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A returning user with a complete profile and one weight, so the editor can work out targets straight away. */
function returningUser(
  profile: Record<string, unknown> = {},
  extra: SeedRecordsInput = {},
  settings: Record<string, unknown> = {},
): SeedRecordsInput {
  return {
    settings: [
      {
        id: SETTINGS_ID,
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          equationSex: 'female',
          birthYearMonth: '1990-03',
          heightCm: 165,
          activityPal: 1.55,
          lifeStage: 'none',
          ...profile,
        },
        ...settings,
      },
    ],
    bodyMetrics: [
      {
        id: crypto.randomUUID(),
        kind: 'weight',
        day: localDay(),
        loggedAt: Date.now(),
        measure: { value: 70, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      },
    ],
    ...extra,
  };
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

/** Picks a radio the way a pointer user does: its visible label (the input itself is visually hidden). */
async function choose(page: Page, name: string): Promise<void> {
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: new RegExp(`^${name}`) }) })
    .click();
}

/** The toast region, so the polite live-region copy of the same text is not matched twice. */
function toast(page: Page) {
  return page.getByRole('region', { name: 'Notifications' });
}

async function openTargets(page: Page): Promise<void> {
  await page.goto('/targets');
  await expect(page.getByRole('heading', { level: 1, name: 'Targets' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save targets' })).toBeEnabled();
}

test.describe('targets editor (TG-1, TG-4, TG-5, TG-6)', () => {
  test('[TG-1] a returning user sees worked-out targets and saves them', async ({ page }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await expect(page.getByRole('heading', { name: 'Your targets' })).toBeVisible();
    await expect(page.getByTestId('targets-preview-energy')).toContainText(/kcal/);
    await expect(page.getByTestId('targets-preview-macros')).toBeVisible();

    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.mode).toBe('adaptive');
  });

  test('[TG-1] the Goal card changes the weekly rate; Save writes it and Undo puts the previous goal back', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Lose weight');
    await expect(page.getByRole('textbox', { name: 'Weekly rate' })).toBeVisible();
    await expect(page.getByTestId('targets-preview-energy')).toContainText(/kcal/);
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).toBe('lose');

    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).not.toBe('lose');
  });

  test('[TG-4] Manual below the floor needs an acknowledgement; Keep safe floor raises the target', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('900');
    await expect(page.getByText(/below the general floor of 1,200 kcal\/day/)).toBeVisible();
    await expect(page.getByText(/1,500 kcal/)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeDisabled();
    await page.getByRole('button', { name: 'Keep safe floor' }).click();
    await expect(page.getByLabel('Energy', { exact: true })).toHaveValue('1200');
    await expect(page.getByText(/below the general floor/)).toBeHidden();
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.mode).toBe('manual');
  });

  test('[TG-4] Manual below the floor can be kept after an explicit acknowledgement', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('1000');
    await page
      .locator('label')
      .filter({ has: page.getByRole('checkbox') })
      .click();
    await page.getByRole('button', { name: 'Use this target' }).click();
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.belowFloorAck).toBe(true);
  });

  test('[TG-5] only the floor that matches the user is ever shown', async ({ page }) => {
    await seedRecords(page, returningUser({ equationSex: 'male' }));
    await openTargets(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('1300');
    await expect(page.getByText(/below the general floor of 1,500 kcal\/day/)).toBeVisible();
    await expect(page.getByText(/1,200 kcal/)).toBeHidden();
  });

  test('[TG-6] the training-day shift is off by default and can be turned on with a size', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    const shift = page.getByRole('switch', { name: /^Training-day shift/ });
    await expect(shift).not.toBeChecked();
    await page.locator('label').filter({ has: shift }).click();
    await expect(shift).toBeChecked();
    await expect(page.getByLabel('Shift size')).toBeVisible();
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect
      .poll(async () => (await readTable(page, 'targets'))[0]?.trainingDayShift)
      .toMatchObject({ enabled: true });
  });

  test('[TG-1] a goal weight in the underweight range is not accepted', async ({ page }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    await choose(page, 'Lose weight');
    await page.getByLabel(/Goal weight/).fill('40');
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeDisabled();
  });

  test('[TG-1] a targets row written by a newer app version is read-only', async ({ page }) => {
    await seedRecords(page, returningUser());
    // Save once so the app writes its targets row, then mark that row as written by a newer version (`v: 2`).
    await openTargets(page);
    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets')).length).toBe(1);
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('castiron');
          open.onerror = () => {
            reject(new Error('open failed'));
          };
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('targets', 'readwrite');
            const store = tx.objectStore('targets');
            const request = store.getAll();
            request.onsuccess = () => {
              for (const row of request.result as Record<string, unknown>[]) {
                store.put({ ...row, v: 2, futureField: true });
              }
            };
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              reject(new Error('write failed'));
            };
          };
        }),
    );
    await page.goto('/targets');
    await expect(page.getByText('Update Castiron to edit this')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save targets' })).toBeDisabled();
  });

  test('[WB-2] with Numbers-light on, /targets offers Maintain only and a stored Lose goal shows and saves as Maintain', async ({
    page,
  }) => {
    await seedRecords(
      page,
      returningUser(
        {},
        {
          targets: [
            {
              id: '00000000-0000-4000-8000-000000000002',
              mode: 'adaptive',
              goal: 'lose',
              ratePctPerWeek: 0.75,
              goalWeight: { value: 60, unit: 'kg' },
              macros: { preset: 'balanced', custom: null, leanMassMode: false },
              staticExercise: 'palIncludesExercise',
              manual: null,
              checkInWeekday: 1,
              trainingDayShift: { enabled: false, pct: 10 },
              waterMl: null,
              belowFloorAck: false,
            },
          ],
        },
        { wellbeing: { numbersLight: true } },
      ),
    );
    await openTargets(page);
    await expect(page.getByRole('radio', { name: /^Maintain/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /^Lose weight/ })).toBeDisabled();
    await expect(page.getByRole('radio', { name: /^Gain weight/ })).toBeDisabled();
    await expect(page.getByText(/weight and energy goals are off/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Weekly rate' })).toHaveCount(0);
    await expect(page.getByLabel(/Goal weight/)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/\d\s*kcal/);
    await expect(page.locator('main')).not.toContainText(/\d\s*kg/);
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Save targets' }).click();
    await expect(toast(page).getByText('Targets updated')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).toBe('maintain');
  });

  test('[TG-1] Target mode and Goal show their name once, as the card heading, and keep it as the group name', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await openTargets(page);
    for (const name of ['Target mode', 'Goal']) {
      await expect(page.getByRole('heading', { name })).toHaveCount(1);
      const group = page.getByRole('radiogroup', { name });
      await expect(group).toBeVisible();
      // The group's own label stays for assistive technology only: out of the layout, one pixel, clipped.
      const label = group.locator('> span:first-child');
      await expect(label).toHaveText(name);
      await expect(label).toHaveCSS('position', 'absolute');
      await expect(label).toHaveCSS('width', '1px');
      await expect(label).toHaveCSS('height', '1px');
    }
  });

  test('[TG-1] axe is clean on the editor, with and without the manual card open', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, returningUser());
    await openTargets(page);
    await expectNoAxeViolations(page);
    await choose(page, 'Manual');
    await page.getByLabel('Energy', { exact: true }).fill('900');
    await expect(page.getByRole('button', { name: 'Keep safe floor' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('[TG-1] (Q3-4-4) TargetsPreview macro grid has no overlapping cells or right-edge overflow at 320 and 390 px with 200% text', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', '200%-text reflow guard runs on desktop-chromium');
    test.slow();
    await seedRecords(page, returningUser());
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await openTargets(page);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const metrics = await page.evaluate(() => {
        const dl = document.querySelector('[data-testid="targets-preview-macros"]');
        const card = dl?.closest('[data-ui="card"]');
        if (!dl || !card) return null;
        const cardRect = card.getBoundingClientRect();
        const items = Array.from(dl.children).map((row) => {
          const dt = row.querySelector('dt');
          const dd = row.querySelector('dd');
          const dtRect = dt?.getBoundingClientRect();
          const ddRect = dd?.getBoundingClientRect();
          const rowRect = row.getBoundingClientRect();
          return {
            text: row.textContent.trim(),
            rowRect: {
              left: Math.round(rowRect.left),
              right: Math.round(rowRect.right),
              top: Math.round(rowRect.top),
              bottom: Math.round(rowRect.bottom),
            },
            dtRight: Math.round(dtRect?.right ?? 0),
            ddLeft: Math.round(ddRect?.left ?? 0),
            ddRight: Math.round(ddRect?.right ?? 0),
          };
        });
        let overlaps = false;
        for (let i = 0; i < items.length; i += 1) {
          const a = items[i]?.rowRect;
          if (!a) continue;
          for (let j = i + 1; j < items.length; j += 1) {
            const b = items[j]?.rowRect;
            if (!b) continue;
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
              overlaps = true;
            }
          }
        }
        return {
          cardRight: Math.round(cardRect.right),
          maxDdRight: Math.max(...items.map((i) => i.ddRight)),
          dtDdOverlap: items.some(
            (i) => i.dtRight > i.ddLeft + 1 && i.rowRect.bottom - i.rowRect.top < 70,
          ),
          overlaps,
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        };
      });
      expect(metrics).not.toBeNull();
      expect(metrics?.overlaps, `Macro cells overlapped at ${String(width)}px`).toBe(false);
      expect(metrics?.dtDdOverlap, `dt/dd overlapped at ${String(width)}px`).toBe(false);
      expect(
        metrics?.maxDdRight ?? 9999,
        `Macro value overflowed card at ${String(width)}px: ${JSON.stringify(metrics)}`,
      ).toBeLessThanOrEqual((metrics?.cardRight ?? 0) + 1);
      expect(metrics?.scrollWidth).toBeLessThanOrEqual(metrics?.clientWidth ?? width);
    }
  });

  test('[TG-1] (Q3-4-10 / m2) DOM and focus order match visual order on desktop and mobile, with sticky top summary and reachable Save on mobile', async ({
    page,
    browserName,
  }) => {
    await seedRecords(page, returningUser());

    // Desktop (1440x900): form (Target mode) precedes Your targets in DOM and keyboard focus order.
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTargets(page);
    const desktopOrder = await page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('h2'));
      const modeHeading = headings.find((h) => h.textContent.trim() === 'Target mode');
      const previewHeading = headings.find((h) => h.textContent.trim() === 'Your targets');
      if (!modeHeading || !previewHeading) return null;
      const modeRect = modeHeading.getBoundingClientRect();
      const previewRect = previewHeading.getBoundingClientRect();
      const formBeforePreview = Boolean(
        modeHeading.compareDocumentPosition(previewHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const main = document.querySelector('main');
      const focusables = main
        ? Array.from(
            main.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.getClientRects().length > 0)
        : [];
      const modeCard = modeHeading.closest('[data-ui="card"]');
      const previewCard = previewHeading.closest('[data-ui="card"]');
      const firstModeIdx = focusables.findIndex((el) => modeCard?.contains(el));
      const firstPreviewIdx = focusables.findIndex((el) => previewCard?.contains(el));
      return {
        formBeforePreview,
        modeLeftOfPreview: modeRect.left < previewRect.left,
        firstModeIdx,
        firstPreviewIdx,
      };
    });
    expect(desktopOrder).not.toBeNull();
    expect(desktopOrder?.formBeforePreview).toBe(true);
    expect(desktopOrder?.modeLeftOfPreview).toBe(true);
    expect(desktopOrder?.firstModeIdx).toBeGreaterThanOrEqual(0);
    expect(desktopOrder?.firstModeIdx ?? 999).toBeLessThan(desktopOrder?.firstPreviewIdx ?? -1);

    // Keyboard Tab from main enters the form (Target mode), not the right-hand preview column.
    if (browserName === 'chromium') {
      await page.locator('main').focus();
      await page.keyboard.press('Tab');
      const focusedInForm = await page.evaluate(() => {
        const modeHeading = Array.from(document.querySelectorAll('h2')).find(
          (h) => h.textContent.trim() === 'Target mode',
        );
        const modeCard = modeHeading?.closest('[data-ui="card"]');
        return Boolean(modeCard?.contains(document.activeElement));
      });
      expect(focusedInForm).toBe(true);
    }

    // Mobile (390x844): compact sticky summary sits above Target mode; Your targets + Save follow the form.
    await page.setViewportSize({ width: 390, height: 844 });
    const summary = page.getByTestId('targets-mobile-summary');
    await expect(summary).toBeVisible();
    await expect(summary).toHaveCSS('position', 'sticky');
    const summaryBox = await summary.boundingBox();
    const modeBox = await page.getByRole('heading', { name: 'Target mode' }).boundingBox();
    const previewBox = await page.getByRole('heading', { name: 'Your targets' }).boundingBox();
    const detailsBox = await page.getByRole('heading', { name: 'Your details' }).boundingBox();
    expect(summaryBox?.y ?? 9999).toBeLessThan(modeBox?.y ?? 0);
    expect(detailsBox?.y ?? 9999).toBeLessThan(previewBox?.y ?? 0);
    await expect(page.getByText(/Formula estimate \(±15%\)|Estimate \(±/i)).toBeVisible();
    await page.getByRole('button', { name: /Why these numbers\?/i }).click();
    await expect(page.getByText(/Resting energy|BMR/i)).toBeVisible();
  });

  test('[TG-1] (MAJOR-1 / MINOR-1 / MINOR-2) mobile summary bar stays short or unsticky at 200% text, Shift+Tab never lands under it, and Review & save focuses Save', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, returningUser());

    for (const [width, height, fontSizePct] of [
      [390, 844, 100],
      [390, 844, 200],
      [320, 568, 200],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openTargets(page);
      if (fontSizePct !== 100) {
        await page.evaluate((pct) => {
          document.documentElement.style.fontSize = `${String(pct)}%`;
          // Force WebKit to recalculate rem-based descendants immediately.
          document.body.style.display = 'none';
          document.body.getBoundingClientRect();
          document.body.style.display = '';
        }, fontSizePct);
        await expect
          .poll(async () =>
            page.evaluate(() => {
              const h1 = document.querySelector('h1');
              return h1 ? Number.parseFloat(getComputedStyle(h1).fontSize) : 0;
            }),
          )
          .toBeGreaterThanOrEqual(40);
      }
      // Wait for ResizeObserver and layout to settle after viewport/text-size change.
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

      const label = `${String(width)}x${String(height)} @ ${String(fontSizePct)}%`;
      const barMetrics = await page.evaluate(() => {
        const bar = document.querySelector<HTMLElement>('[data-testid="targets-mobile-summary"]');
        if (!bar) return null;
        const rect = bar.getBoundingClientRect();
        return {
          position: getComputedStyle(bar).position,
          height: Math.round(rect.height),
          viewportHeight: window.innerHeight,
        };
      });
      expect(barMetrics, `Missing mobile summary bar at ${label}`).not.toBeNull();
      if (!barMetrics) throw new Error(`Missing mobile summary bar at ${label}`);
      const isSticky = barMetrics.position === 'sticky';
      if (isSticky) {
        expect(
          barMetrics.height,
          `Sticky bar too tall at ${label}: ${String(barMetrics.height)}px > 25% of ${String(barMetrics.viewportHeight)}px`,
        ).toBeLessThanOrEqual(Math.ceil(barMetrics.viewportHeight * 0.25) + 1);
      }

      // Focus Save targets and Shift+Tab upward through at least 6 distinct form controls.
      const saveButton = page.getByRole('button', { name: 'Save targets' });
      await saveButton.scrollIntoViewIfNeeded();
      await saveButton.focus();

      const visited: string[] = [];
      for (let step = 0; step < 24 && visited.length < 6; step += 1) {
        await page.keyboard.press('Shift+Tab');
        // Allow one animation frame for WebKit focus-clearance scroll adjustment.
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => {
                resolve();
              });
            }),
        );
        const check = await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          const bar = document.querySelector<HTMLElement>('[data-testid="targets-mobile-summary"]');
          const main = document.querySelector('main');
          if (!active || !bar || !main || !main.contains(active)) {
            return { inMain: false as const };
          }
          if (bar.contains(active)) {
            return { inMain: true as const, inBar: true as const };
          }
          const visibleEl =
            active instanceof HTMLInputElement &&
            (active.type === 'radio' || active.type === 'checkbox')
              ? (active.closest('label') ?? active)
              : active;
          const activeRect = active.getBoundingClientRect();
          const rect = visibleEl.getBoundingClientRect();
          const barRect = bar.getBoundingClientRect();
          const barPosition = getComputedStyle(bar).position;
          const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
          const tabBarRect = tabBar ? tabBar.getBoundingClientRect() : null;
          const bottomLimit =
            tabBarRect && tabBarRect.height > 0 && tabBarRect.top < window.innerHeight
              ? Math.round(tabBarRect.top)
              : window.innerHeight;
          const desc =
            active.id ||
            active.getAttribute('aria-label') ||
            visibleEl.textContent.trim().slice(0, 30) ||
            active.tagName;
          return {
            inMain: true as const,
            inBar: false as const,
            desc,
            activeTop: Math.round(activeRect.top),
            activeBottom: Math.round(activeRect.bottom),
            top: Math.round(rect.top),
            bottom: Math.round(rect.bottom),
            height: Math.round(rect.height),
            barBottom: Math.round(barRect.bottom),
            barPosition,
            bottomLimit,
            viewportHeight: window.innerHeight,
          };
        });
        if (!check.inMain || check.inBar) break;
        if (!visited.includes(check.desc)) visited.push(check.desc);
        expect(
          check.activeTop,
          `Focused control "${check.desc}" clipped above viewport at ${label}: ${JSON.stringify(check)}`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          check.activeBottom,
          `Focused control "${check.desc}" clipped below viewport at ${label}: ${JSON.stringify(check)}`,
        ).toBeLessThanOrEqual(check.viewportHeight + 1);
        expect(
          check.top,
          `Focused "${check.desc}" clipped above viewport at ${label}: ${JSON.stringify(check)}`,
        ).toBeGreaterThanOrEqual(0);
        if (check.height <= check.bottomLimit - 60) {
          expect(
            check.bottom,
            `Focused "${check.desc}" overlapped tab bar at ${label}: ${JSON.stringify(check)}`,
          ).toBeLessThanOrEqual(check.bottomLimit + 1);
        }
        if (check.barPosition === 'sticky') {
          expect(
            check.top,
            `Focused "${check.desc}" overlapped sticky bar at ${label}: ${JSON.stringify(check)}`,
          ).toBeGreaterThanOrEqual(check.barBottom - 1);
        }
      }
      expect(
        visited.length,
        `Expected Shift+Tab to visit at least 6 form fields at ${label}, visited ${JSON.stringify(visited)}`,
      ).toBeGreaterThanOrEqual(6);

      // Scroll to top and click Review & save -> Save targets must receive focus and be fully visible below the bar.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await page.getByRole('button', { name: 'Review & save' }).click();
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const active = document.activeElement as HTMLElement | null;
              const bar = document.querySelector<HTMLElement>(
                '[data-testid="targets-mobile-summary"]',
              );
              if (!active || !bar) return { ok: false, reason: 'missing' };
              const isSave = active.textContent.trim() === 'Save targets';
              const rect = active.getBoundingClientRect();
              const barRect = bar.getBoundingClientRect();
              const sticky = getComputedStyle(bar).position === 'sticky';
              const inView = rect.top >= 0 && rect.bottom <= window.innerHeight + 1;
              const clearOfBar = !sticky || rect.top >= barRect.bottom - 1;
              return {
                ok: isSave && inView && clearOfBar,
                isSave,
                activeText: active.textContent.trim(),
                top: Math.round(rect.top),
                bottom: Math.round(rect.bottom),
                barBottom: Math.round(barRect.bottom),
                sticky,
                viewportHeight: window.innerHeight,
              };
            }),
          {
            timeout: 5000,
            message: `Review & save did not focus visible Save targets at ${label}`,
          },
        )
        .toMatchObject({ ok: true });
    }
  });

  test('[B16-F1] keyboard focus on Targets radios clears the bottom tab bar and focus ring', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());

    for (const [width, height, fontPct] of [
      [320, 568, 200],
      [390, 844, 100],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openTargets(page);
      if (fontPct !== 100) {
        await page.evaluate((pct) => {
          document.documentElement.style.fontSize = `${String(pct)}%`;
          // Force WebKit to recalculate rem-based descendants immediately.
          document.body.style.display = 'none';
          document.body.getBoundingClientRect();
          document.body.style.display = '';
        }, fontPct);
        await expect
          .poll(() =>
            page.evaluate(() => {
              const h1 = document.querySelector('h1');
              return h1 ? Number.parseFloat(getComputedStyle(h1).fontSize) : 0;
            }),
          )
          .toBeGreaterThanOrEqual(40);
        // At this size the summary bar stops being sticky once its new height is observed. Reveal the cards after
        // that: a card placed against the sticky bar stays there when the bar drops.
        await expect(page.getByTestId('targets-mobile-summary')).toHaveCSS('position', 'static');
      }

      const view = `${String(width)}x${String(height)} @ ${String(fontPct)}%`;
      const activityGroup = page.getByRole('radiogroup', { name: 'Activity level' });
      const lightLabel = activityGroup
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /^Lightly active/ }) });

      // Position Lightly active just above the tab bar so subsequent cards sit below the fold.
      await lightLabel.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
        const tabTop = tabBar ? tabBar.getBoundingClientRect().top : window.innerHeight;
        window.scrollTo(0, Math.max(0, r.top + window.scrollY - (tabTop - r.height - 8)));
      });

      // Focus the height input right above Activity level, then Tab into the radio group and
      // step through every card with ArrowDown.
      const heightInput = page.getByLabel('Height');
      await heightInput.focus();
      for (let tab = 0; tab < 6; tab += 1) {
        await page.keyboard.press('Tab');
        const inGroup = await activityGroup.evaluate((g) => g.contains(document.activeElement));
        if (inGroup) break;
      }
      await expect
        .poll(() => activityGroup.evaluate((g) => g.contains(document.activeElement)))
        .toBe(true);

      for (let step = 0; step < 5; step += 1) {
        if (step > 0) {
          await page.keyboard.press('ArrowDown');
        }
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
        const box = await page.evaluate(() => {
          const active = document.activeElement;
          const label = active instanceof Element ? active.closest('label') : null;
          const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
          if (!label || !tabBar) return null;
          const lr = label.getBoundingClientRect();
          const tr = tabBar.getBoundingClientRect();
          const cs = getComputedStyle(label);
          const outlineW = cs.outlineStyle === 'none' ? 0 : Number.parseFloat(cs.outlineWidth) || 0;
          const outlineOff = outlineW > 0 ? Number.parseFloat(cs.outlineOffset) || 0 : 0;
          const ringOutset = outlineW + outlineOff;
          return {
            text: label.textContent.trim().slice(0, 28),
            top: Math.round(lr.top),
            bottom: Math.round(lr.bottom),
            ringBottom: Math.round(lr.bottom + ringOutset),
            ringOutset: Math.round(ringOutset),
            tabTop: Math.round(tr.top),
          };
        });
        expect(box, `Missing radio box at ${view} step ${String(step)}`).not.toBeNull();
        if (!box) throw new Error('missing box');
        expect(
          box.ringBottom,
          `Focused radio "${box.text}" + ring overlapped tab bar at ${view}: ${JSON.stringify(box)}`,
        ).toBeLessThanOrEqual(box.tabTop);
        expect(
          box.top,
          `Focused radio "${box.text}" clipped above viewport at ${view}: ${JSON.stringify(box)}`,
        ).toBeGreaterThanOrEqual(0);
      }

      // RR-1: Target mode at 320x568 @ 200% includes a card taller than the free space ("Static",
      // ~498 px > 488 px tab bar top). Its focus ring top must stay >= 0 (or below sticky bar)
      // and its radio control must end above the tab bar's top.
      if (width === 320) {
        const modeGroup = page.getByRole('radiogroup', { name: 'Target mode' });
        const adaptiveLabel = modeGroup
          .locator('label')
          .filter({ has: page.getByRole('radio', { name: /^Adaptive/ }) });
        await adaptiveLabel.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
          const tabTop = tabBar ? tabBar.getBoundingClientRect().top : window.innerHeight;
          window.scrollTo(0, Math.max(0, r.top + window.scrollY - (tabTop - r.height - 8)));
        });
        await modeGroup.getByRole('radio', { name: /^Adaptive/ }).focus();
        for (let step = 0; step < 4; step += 1) {
          if (step > 0) {
            await page.keyboard.press('ArrowDown');
          }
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
          const box = await page.evaluate(() => {
            const active = document.activeElement;
            const label = active instanceof Element ? active.closest('label') : null;
            const ctrl = label?.querySelector<HTMLElement>('[data-ui="control"]') ?? null;
            const tabBar = document.querySelector<HTMLElement>(
              'nav[aria-label="Bottom navigation"]',
            );
            const sticky = document.querySelector<HTMLElement>(
              '[data-testid="targets-mobile-summary"]',
            );
            if (!label || !ctrl || !tabBar) return null;
            const lr = label.getBoundingClientRect();
            const cr = ctrl.getBoundingClientRect();
            const tr = tabBar.getBoundingClientRect();
            const stickyBottom =
              sticky && getComputedStyle(sticky).position === 'sticky'
                ? Math.round(sticky.getBoundingClientRect().bottom)
                : 0;
            const cs = getComputedStyle(label);
            const outlineW =
              cs.outlineStyle === 'none' ? 0 : Number.parseFloat(cs.outlineWidth) || 0;
            const outlineOff = outlineW > 0 ? Number.parseFloat(cs.outlineOffset) || 0 : 0;
            const ringOutset = outlineW + outlineOff;
            return {
              text: label.textContent.trim().slice(0, 28),
              top: Math.round(lr.top),
              height: Math.round(lr.height),
              ringTop: Math.round(lr.top - ringOutset),
              ringBottom: Math.round(lr.bottom + ringOutset),
              ringOutset: Math.round(ringOutset),
              controlBottom: Math.round(cr.bottom),
              stickyBottom,
              tabTop: Math.round(tr.top),
            };
          });
          expect(box, `Missing Target mode box at ${view} step ${String(step)}`).not.toBeNull();
          if (!box) throw new Error('missing box');
          expect(
            box.ringTop,
            `Target mode "${box.text}" ring top clipped at ${view}: ${JSON.stringify(box)}`,
          ).toBeGreaterThanOrEqual(box.stickyBottom);
          expect(
            box.controlBottom,
            `Target mode "${box.text}" control under tab bar at ${view}: ${JSON.stringify(box)}`,
          ).toBeLessThanOrEqual(box.tabTop);
          if (box.height + box.ringOutset * 2 <= box.tabTop - box.stickyBottom) {
            expect(
              box.ringBottom,
              `Target mode "${box.text}" + ring overlapped tab bar: ${JSON.stringify(box)}`,
            ).toBeLessThanOrEqual(box.tabTop);
          }
        }
      }
    }
  });

  test('[B16-F3] clicking a radio card partly below the fold selects it without scrolling', async ({
    page,
  }) => {
    await seedRecords(page, returningUser());
    await page.setViewportSize({ width: 320, height: 568 });
    await openTargets(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const h1 = document.querySelector('h1');
          return h1 ? Number.parseFloat(getComputedStyle(h1).fontSize) : 0;
        }),
      )
      .toBeGreaterThanOrEqual(40);

    const activeRadio = page.getByRole('radio', { name: /^Active\b/ });
    const activeLabel = page.locator('label').filter({ has: activeRadio });

    // Place the card's top 70 px above the tab bar so the lower portion sits behind the tab bar.
    await activeLabel.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
      const tabTop = tabBar ? tabBar.getBoundingClientRect().top : window.innerHeight;
      window.scrollTo(0, Math.max(0, r.top + window.scrollY - (tabTop - 70)));
    });
    const beforeScrollY = await page.evaluate(() => Math.round(window.scrollY));

    // Click the visible upper area directly so Playwright does not pre-scroll the element.
    const pt = await activeLabel.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + 40), y: Math.round(r.top + 24) };
    });
    await page.mouse.click(pt.x, pt.y);

    await expect(activeRadio).toBeChecked();
    const afterScrollY = await page.evaluate(() => Math.round(window.scrollY));
    expect(afterScrollY).toBe(beforeScrollY);
  });

  test('[K120] Activity level description notes when Low PAL + 50% of logged exercise ignores it, keeping the choice', async ({
    page,
  }) => {
    const defaultNote = 'Includes your normal daily movement and planned workouts.';
    const unusedNote = 'Not used while Low PAL + 50% of logged exercise is on.';
    await seedRecords(page, returningUser());
    await openTargets(page);

    const activityGroup = page.getByRole('radiogroup', { name: 'Activity level' });
    const lightlyActive = activityGroup.getByRole('radio', { name: /^Lightly active/ });
    const describedByText = () =>
      activityGroup.evaluate((el) => {
        const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
        return ids.map((id) => document.getElementById(id)?.textContent.trim() ?? '').join(' ');
      });

    await expect(lightlyActive).toBeChecked();
    await expect(lightlyActive).toBeEnabled();
    await expect.poll(describedByText).toBe(defaultNote);

    await choose(page, 'Static');
    await expect.poll(describedByText).toBe(defaultNote);

    await choose(page, 'Low PAL \\+ 50% of logged exercise');
    await expect.poll(describedByText).toBe(unusedNote);
    await expect(activityGroup.getByText(defaultNote)).toBeHidden();
    await expect(lightlyActive).toBeChecked();
    await expect(lightlyActive).toBeEnabled();

    await choose(page, 'PAL includes exercise \\(default\\)');
    await expect.poll(describedByText).toBe(defaultNote);
    await expect(activityGroup.getByText(unusedNote)).toBeHidden();
    await expect(lightlyActive).toBeChecked();
    await expect(lightlyActive).toBeEnabled();
  });
});
