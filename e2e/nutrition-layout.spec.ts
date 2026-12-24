import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import {
  OATS,
  SECTION_IDS,
  YOGURT,
  atNoon,
  diaryEntry,
  food,
  localDay,
  shiftDay,
} from './fixtures/nutrition/records';
import { defaultTargets, makeCheckIn } from './support/records';
import { seedRecords } from './support/seed';

/** Sets the root text size as soon as `<html>` exists, on every later load of `page`. */
async function scaleText(page: Page, textScale: '100%' | '200%'): Promise<void> {
  await page.addInitScript((scale) => {
    if (scale === '100%') return;
    const applyScale = () => {
      const root = document.documentElement as HTMLElement | null;
      if (root) {
        root.style.fontSize = scale;
        return true;
      }
      return false;
    };
    if (!applyScale()) {
      const mo = new MutationObserver(() => {
        if (applyScale()) mo.disconnect();
      });
      mo.observe(document, { childList: true });
    }
  }, textScale);
}

/**
 * Makes every read of `store` wait until the returned function is called, by keeping a write transaction on it
 * busy. The app must have started already (its start-up reads would wait too), so navigate inside it afterwards.
 */
async function holdReads(page: Page, store: string): Promise<() => Promise<void>> {
  await page.evaluate(
    (name) =>
      new Promise<void>((held, failed) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          failed(new Error(String(open.error)));
        };
        open.onsuccess = () => {
          const transaction = open.result.transaction(name, 'readwrite');
          let released = false;
          (window as Window & { __release?: () => void }).__release = () => {
            released = true;
          };
          // One request after another keeps the transaction open.
          const next = () => {
            transaction.objectStore(name).count().onsuccess = () => {
              held();
              if (!released) next();
              else open.result.close();
            };
          };
          next();
        };
      }),
    store,
  );
  return () =>
    page.evaluate(() => {
      (window as Window & { __release?: () => void }).__release?.();
    });
}

/**
 * Q3F-2 fix-round layout, scrolling, CLS, header, lazy-chunk and sheet-footer guards
 * (F1, F3, F4, F5, F6, F7, K60).
 */

test.use({ serviceWorkers: 'block' });

const today = localDay();
const yesterday = shiftDay(today, -1);

const CHICKEN = food(171_477, 'Chicken breast, grilled', {
  energyKcal: 165,
  proteinG: 31,
  carbsG: 0,
  fatG: 3.6,
});
const RICE = food(168_878, 'Rice, white, long-grain, regular, cooked', {
  energyKcal: 130,
  proteinG: 2.7,
  carbsG: 28.2,
  fatG: 0.3,
});
const BANANA = food(173_944, 'Bananas, ripe and slightly ripe, raw', {
  energyKcal: 89,
  proteinG: 1.1,
  carbsG: 22.8,
  fatG: 0.3,
});
const OLIVE_OIL = food(171_413, 'Oil, olive, salad or cooking', {
  energyKcal: 884,
  proteinG: 0,
  carbsG: 0,
  fatG: 100,
});
const POTATO = food(170_030, 'Potatoes, baked, flesh and skin, without salt', {
  energyKcal: 93,
  proteinG: 2.5,
  carbsG: 21.2,
  fatG: 0.1,
});
const COD = food(171_955, 'Fish, cod, Atlantic, cooked, dry heat', {
  energyKcal: 105,
  proteinG: 22.8,
  carbsG: 0,
  fatG: 0.9,
});

const EXTRA_FOODS = [
  CHICKEN,
  RICE,
  BANANA,
  OLIVE_OIL,
  POTATO,
  COD,
  food(171_705, 'Avocados, raw, all commercial varieties', {
    energyKcal: 160,
    proteinG: 2,
    carbsG: 8.5,
    fatG: 14.7,
  }),
  food(174_036, 'Beef, top sirloin, steak, trimmed, broiled', {
    energyKcal: 183,
    proteinG: 30.8,
    carbsG: 0,
    fatG: 5.8,
  }),
  food(171_265, 'Milk, whole, 3.25% milkfat', {
    energyKcal: 61,
    proteinG: 3.2,
    carbsG: 4.8,
    fatG: 3.3,
  }),
  food(169_738, 'Pasta, cooked, enriched, without added salt', {
    energyKcal: 158,
    proteinG: 5.8,
    carbsG: 30.9,
    fatG: 0.9,
  }),
  food(170_417, 'Broccoli, raw', {
    energyKcal: 34,
    proteinG: 2.8,
    carbsG: 6.6,
    fatG: 0.4,
  }),
  food(170_567, 'Almonds, raw', {
    energyKcal: 579,
    proteinG: 21.2,
    carbsG: 21.6,
    fatG: 49.9,
  }),
  food(171_287, 'Eggs, Grade A, Large, whole', {
    energyKcal: 143,
    proteinG: 12.6,
    carbsG: 0.7,
    fatG: 9.5,
  }),
  food(169_975, 'Spinach, raw', {
    energyKcal: 23,
    proteinG: 2.9,
    carbsG: 3.6,
    fatG: 0.4,
  }),
];

/** Builds a rich diary day plus many distinct recent foods so the embedded Recent list is tall. */
function richDiaryEntries() {
  const todayEntries = [
    diaryEntry(OATS, {
      day: today,
      grams: 80,
      sectionId: SECTION_IDS.breakfast,
      loggedAt: atNoon(today, -240),
    }),
    diaryEntry(YOGURT, {
      day: today,
      grams: 170,
      sectionId: SECTION_IDS.breakfast,
      loggedAt: atNoon(today, -230),
    }),
    diaryEntry(CHICKEN, {
      day: today,
      grams: 200,
      sectionId: SECTION_IDS.lunch,
      loggedAt: atNoon(today, 0),
    }),
    diaryEntry(RICE, {
      day: today,
      grams: 220,
      sectionId: SECTION_IDS.lunch,
      loggedAt: atNoon(today, 5),
    }),
    diaryEntry(BANANA, {
      day: today,
      grams: 120,
      sectionId: SECTION_IDS.snacks,
      loggedAt: atNoon(today, 180),
    }),
    diaryEntry(OLIVE_OIL, {
      day: today,
      grams: 15,
      sectionId: SECTION_IDS.dinner,
      loggedAt: atNoon(today, 360),
    }),
    diaryEntry(POTATO, {
      day: today,
      grams: 250,
      sectionId: SECTION_IDS.dinner,
      loggedAt: atNoon(today, 365),
    }),
    diaryEntry(COD, {
      day: today,
      grams: 180,
      sectionId: SECTION_IDS.dinner,
      loggedAt: atNoon(today, 370),
    }),
  ];
  // Put all 14 extra foods on yesterday so Recent has 16 distinct items (~2600 px tall if uncontained).
  const pastEntries = EXTRA_FOODS.map((item, i) =>
    diaryEntry(item, {
      day: yesterday,
      grams: 100,
      sectionId: SECTION_IDS.lunch,
      loggedAt: atNoon(yesterday, i * 10),
    }),
  );
  return [...todayEntries, ...pastEntries];
}

test.describe('Nutrition layout, scrolling, CLS and header guards (Q3F-2 fix round)', () => {
  test('[F1] desktop 1440 and 1024 keep embedded Add Food sticky at top=0 and cap height to diary', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'iphone-webkit', 'Desktop split-pane layout test');
    test.setTimeout(90_000);
    await seedRecords(page, {
      targets: [defaultTargets({ mode: 'static' })],
      checkIns: [makeCheckIn(shiftDay(today, -7), 2200)],
      diaryEntries: richDiaryEntries(),
    });

    const measure = () =>
      page.evaluate(() => {
        const docH = document.documentElement.scrollHeight;
        const innerH = window.innerHeight;
        const diary = document.querySelector<HTMLElement>('[data-testid="diary-page"]');
        const aside = document.querySelector<HTMLElement>('[data-split-pane] > aside');
        const input = document.querySelector<HTMLElement>('[data-food-search] input');
        const dr = diary?.getBoundingClientRect();
        const ar = aside?.getBoundingClientRect();
        const ir = input?.getBoundingClientRect();
        return {
          scrollY: window.scrollY,
          docH,
          innerH,
          diaryH: dr ? Math.round(dr.height) : 0,
          asideTop: ar ? Math.round(ar.top) : -9999,
          asideH: ar ? Math.round(ar.height) : 0,
          asideScrollH: aside ? aside.scrollHeight : 0,
          inputTop: ir ? Math.round(ir.top) : -9999,
          inputBottom: ir ? Math.round(ir.bottom) : 9999,
        };
      });

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 700 },
    ] as const) {
      await page.setViewportSize(vp);
      await page.goto(`/food/${today}`);
      const searchInput = page.getByRole('searchbox', { name: 'Search foods' });
      await expect(searchInput).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('list', { name: 'Recent foods' })).toBeVisible({
        timeout: 15_000,
      });

      const atTop = await measure();
      expect(
        atTop.asideH,
        `${String(vp.width)}px: aside height capped at viewport height`,
      ).toBeLessThanOrEqual(atTop.innerH + 2);
      expect(
        atTop.docH,
        `${String(vp.width)}px: document height follows diary, not tall Add Food pane`,
      ).toBeLessThanOrEqual(atTop.diaryH + 80);

      await page.evaluate(() => {
        window.scrollTo(0, 900);
      });
      await page.evaluate(
        () =>
          new Promise<void>((r) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                r();
              });
            });
          }),
      );
      const at900 = await measure();
      expect(
        at900.inputTop,
        `${String(vp.width)}px: search input top inside viewport at scrollY=900`,
      ).toBeGreaterThanOrEqual(0);
      expect(
        at900.inputBottom,
        `${String(vp.width)}px: search input bottom inside viewport at scrollY=900`,
      ).toBeLessThanOrEqual(at900.innerH);

      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await page.evaluate(
        () =>
          new Promise<void>((r) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                r();
              });
            });
          }),
      );
      const atBottom = await measure();
      expect(
        atBottom.asideTop,
        `${String(vp.width)}px: aside top stays at 0 at page bottom (M4)`,
      ).toBeGreaterThanOrEqual(-1);
      expect(atBottom.asideTop).toBeLessThanOrEqual(1);
      expect(
        atBottom.inputTop,
        `${String(vp.width)}px: search input top inside viewport at page bottom`,
      ).toBeGreaterThanOrEqual(0);
      expect(
        atBottom.inputBottom,
        `${String(vp.width)}px: search input bottom inside viewport at page bottom`,
      ).toBeLessThanOrEqual(atBottom.innerH);
    }

    // Child-route branch (`/food/$day/add` at desktop) must also keep the aside capped and sticky.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/food/${today}/add?tab=recent`);
    await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible({
      timeout: 15_000,
    });
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.evaluate(
      () =>
        new Promise<void>((r) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              r();
            });
          });
        }),
    );
    const childScrolled = await measure();
    expect(childScrolled.asideH, 'child-route aside capped at viewport').toBeLessThanOrEqual(
      childScrolled.innerH + 2,
    );
    expect(childScrolled.asideTop, 'child-route aside top stays at 0').toBeGreaterThanOrEqual(-1);
    expect(childScrolled.inputTop, 'child-route search input stays visible').toBeGreaterThanOrEqual(
      0,
    );
    expect(childScrolled.inputBottom).toBeLessThanOrEqual(childScrolled.innerH);
  });

  test('[F4] crossing 1024 px keeps DiaryPage mounted and preserves selection, while phones do not mount Add Food', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'iphone-webkit', 'Desktop resize across 1024 px test');
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast }),
        diaryEntry(YOGURT, { day: today, grams: 150, sectionId: SECTION_IDS.lunch }),
      ],
    });

    await page.goto(`/food/${today}`);
    await expect(page.getByTestId('add-food-page')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('macro-summary')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
    await page.getByRole('button', { name: new RegExp(`^Select ${OATS.name}`) }).click();
    await expect(page.getByText('1 selected')).toBeVisible();

    await page.setViewportSize({ width: 1000, height: 900 });
    await expect(page.getByTestId('add-food-page')).toHaveCount(0);
    await expect(page.getByText('1 selected')).toBeVisible({ timeout: 3_000 });

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByTestId('add-food-page')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('1 selected')).toBeVisible({ timeout: 3_000 });
  });

  test('[F5] phone /food visit does not download the AddFoodPage chunk', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });

    const requestedScripts: string[] = [];
    page.on('request', (req) => {
      if (req.resourceType() === 'script' || req.url().endsWith('.js')) {
        requestedScripts.push(req.url());
      }
    });

    await page.goto(`/food/${today}`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId('add-food-page')).toHaveCount(0);
    const addFoodChunks = requestedScripts.filter((url) => /AddFoodPage-[^/]+\.js/.test(url));
    expect(addFoodChunks, 'phone diary must not fetch AddFoodPage chunk').toEqual([]);
  });

  test('[F6] Quick Add at 390x844 with 200% text keeps Search foods label and input fully visible below header', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, {});

    await page.goto(`/food/${today}/add?tab=quick`);
    await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible({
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

    const geom = await page.evaluate(() => {
      const header = document.querySelector<HTMLElement>('[data-testid="add-food-page"] header');
      const searchHost = document.querySelector<HTMLElement>('[data-food-search]');
      const label = searchHost?.querySelector<HTMLElement>('label');
      const input = searchHost?.querySelector<HTMLElement>('input');
      const hr = header?.getBoundingClientRect();
      const lr = label?.getBoundingClientRect();
      const ir = input?.getBoundingClientRect();
      const headerPos = header ? getComputedStyle(header).position : '';
      return {
        headerPos,
        headerBottom: hr ? Math.round(hr.bottom) : -1,
        labelTop: lr ? Math.round(lr.top) : -1,
        labelBottom: lr ? Math.round(lr.bottom) : -1,
        inputTop: ir ? Math.round(ir.top) : -1,
        inputBottom: ir ? Math.round(ir.bottom) : -1,
        innerH: window.innerHeight,
      };
    });

    expect(geom.headerPos, 'Add header is non-sticky on 390x844').toBe('static');
    expect(geom.labelTop, 'Search foods label sits below header').toBeGreaterThanOrEqual(
      geom.headerBottom - 1,
    );
    expect(geom.inputTop, 'Search foods input sits below header').toBeGreaterThanOrEqual(
      geom.headerBottom - 1,
    );
    expect(geom.labelTop, 'Search foods label inside viewport').toBeGreaterThanOrEqual(0);
    expect(geom.inputBottom, 'Search foods input inside viewport').toBeLessThanOrEqual(geom.innerH);
  });

  for (const textScale of ['100%', '200%'] as const) {
    for (const mode of ['off', 'on'] as const) {
      test(`[F3] /food at 390x844 (${textScale} text) stays under 0.1 CLS with targets ${mode}`, async ({
        page,
        browserName,
      }) => {
        test.skip(
          browserName !== 'chromium',
          'WebKit does not expose layout-shift PerformanceObserver',
        );
        test.setTimeout(60_000);
        await page.setViewportSize({ width: 390, height: 844 });

        const records =
          mode === 'off'
            ? {
                targets: [defaultTargets({ mode: 'off' })],
                diaryEntries: richDiaryEntries(),
              }
            : {
                targets: [defaultTargets({ mode: 'static' })],
                checkIns: [makeCheckIn(shiftDay(today, -7), 2200)],
                diaryEntries: richDiaryEntries(),
              };
        await seedRecords(page, records);
        await scaleText(page, textScale);
        await page.addInitScript(() => {
          const w = window as Window & {
            __q3f2Cls?: number;
            __q3f2Shifts?: { value: number; sources: string[] }[];
          };
          w.__q3f2Cls = 0;
          w.__q3f2Shifts = [];
          if (typeof PerformanceObserver !== 'undefined') {
            const obs = new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                const s = entry as PerformanceEntry & {
                  value?: number;
                  hadRecentInput?: boolean;
                  sources?: {
                    node?: Element | null;
                    previousRect?: DOMRectReadOnly;
                    currentRect?: DOMRectReadOnly;
                  }[];
                };
                if (!s.hadRecentInput && typeof s.value === 'number') {
                  w.__q3f2Cls = (w.__q3f2Cls ?? 0) + s.value;
                  w.__q3f2Shifts?.push({
                    value: Math.round(s.value * 10000) / 10000,
                    sources: (s.sources ?? []).map((src) => {
                      const id =
                        src.node?.getAttribute('data-testid') ??
                        (src.node?.getAttribute('class') ?? '').slice(0, 24);
                      const fromY = Math.round(src.previousRect?.top ?? 0);
                      const toY = Math.round(src.currentRect?.top ?? 0);
                      return `${src.node?.tagName ?? '?'}.${id}(${String(fromY)}->${String(toY)})`;
                    }),
                  });
                }
              }
            });
            obs.observe({ type: 'layout-shift', buffered: true });
          }
        });

        await page.goto(`/food/${today}`);
        await expect(page.getByTestId('macro-summary')).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId('diary-week-strip')).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(500);
        const { cls, shifts, summaryH, stripH } = await page.evaluate(() => {
          const w = window as Window & {
            __q3f2Cls?: number;
            __q3f2Shifts?: { value: number; sources: string[] }[];
          };
          const card = document
            .querySelector('[data-testid="macro-summary"]')
            ?.closest<HTMLElement>('[data-ui="card"]');
          const strip = document.querySelector<HTMLElement>('[data-testid="diary-week-strip"]');
          return {
            cls: w.__q3f2Cls ?? 0,
            shifts: w.__q3f2Shifts ?? [],
            summaryH: card ? Math.round(card.getBoundingClientRect().height) : 0,
            stripH: strip ? Math.round(strip.getBoundingClientRect().height) : 0,
          };
        });
        const clsMsg = [
          `390x844 ${textScale} CLS targets ${mode} (${cls.toFixed(4)}`,
          `card=${String(summaryH)}px, strip=${String(stripH)}px`,
          `shifts=${JSON.stringify(shifts)}) < 0.1`,
        ].join(', ');
        expect(cls, clsMsg).toBeLessThan(0.1);
      });
    }
  }

  // FOOD-SKELETON: the targets and the day's totals are separate reads, so each order is forced by holding one of
  // them: `derived` holds the day's totals, `checkIns` holds the targets.
  for (const held of ['derived', 'checkIns'] as const) {
    const last = held === 'derived' ? 'totals' : 'targets';
    test(`[F3] /food at 390x844 (200% text): when the ${last} arrive last nothing above the placeholder moves`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await seedRecords(page, {
        targets: [defaultTargets({ mode: 'static' })],
        checkIns: [makeCheckIn(shiftDay(today, -7), 2200)],
        diaryEntries: richDiaryEntries(),
      });
      await scaleText(page, '200%');
      await page.goto('/settings');
      await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible({
        timeout: 20_000,
      });
      const release = await holdReads(page, held);
      await page.getByRole('link', { name: 'Food', exact: true }).click();

      const skeleton = page.getByRole('status', { name: "Loading this day's totals" });
      const height = async () => Math.round((await skeleton.boundingBox())?.height ?? 0);
      await expect(skeleton).toBeVisible({ timeout: 20_000 });
      // 536 px (16.75rem) is the height while the targets are unknown.
      if (held === 'derived') await expect.poll(height).toBeGreaterThan(536);
      else expect(await height()).toBe(536);

      const header = page.getByTestId('diary-page').locator('> :first-child');
      const headerBefore = await header.boundingBox();
      const skeletonBefore = await skeleton.boundingBox();
      // Nothing follows the placeholder, so its change of height moves no content.
      expect(await skeleton.evaluate((el) => el.nextElementSibling === null)).toBe(true);

      await release();
      const card = page.locator('[data-ui="card"]', { has: page.getByTestId('macro-summary') });
      await expect(card).toBeVisible({ timeout: 20_000 });
      const cardAfter = await card.boundingBox();
      expect(await header.boundingBox()).toEqual(headerBefore);
      expect(cardAfter?.y).toBe(skeletonBefore?.y);

      // B16 n2: with the targets known, the rem-sized placeholder stays within 15% of the loaded summary card.
      if (held === 'derived') {
        const cardH = Math.round(cardAfter?.height ?? 0);
        const skelH = Math.round(skeletonBefore?.height ?? 0);
        const diff = Math.abs(skelH - cardH) / Math.max(cardH, 1);
        expect(
          diff,
          `placeholder (${String(skelH)}px) within 15% of loaded card (${String(cardH)}px)`,
        ).toBeLessThanOrEqual(0.15);
      }
    });
  }

  test('[F7] EntryEditSheet sticky footer at 390x844 leaves no bleed gap below Delete/Save', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });

    await page.goto(`/food/${today}`);
    await page.getByRole('button', { name: new RegExp(`^Edit ${OATS.name}`) }).click();
    const dialog = page.getByRole('dialog', { name: OATS.name });
    await expect(dialog).toBeVisible();

    const gap = await page.evaluate(() => {
      const footer = document.querySelector<HTMLElement>('[data-entry-sheet-footer]');
      const scrollHost = footer?.closest<HTMLElement>('.overflow-y-auto');
      if (!footer || !scrollHost) return { ok: false, gapPx: 999 };
      const fr = footer.getBoundingClientRect();
      const sr = scrollHost.getBoundingClientRect();
      return {
        ok: true,
        gapPx: Math.round((sr.bottom - fr.bottom) * 10) / 10,
      };
    });

    expect(gap.ok).toBe(true);
    expect(
      gap.gapPx,
      `gap below sticky footer (${String(gap.gapPx)} px) must be <= 1 px`,
    ).toBeLessThanOrEqual(1);
  });

  test('[K60] diary header at 320 px keeps title single-line and long Wednesday date intact at 150% and 200% text', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // Pin clock to Wednesday 2026-12-23 (long two-digit Wednesday, shown as "Today · Wed, Dec 23").
    await page.clock.install({ time: new Date('2026-12-23T12:00:00Z') });
    await page.setViewportSize({ width: 320, height: 700 });
    await seedRecords(page, {});

    await page.goto('/food');
    const heading = page.getByRole('heading', {
      level: 1,
      name: 'Food diary, Today · Wed, Dec 23',
    });
    await expect(heading).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole('button', { name: /Choose date, currently Today · Wed, Dec 23/ }),
    ).toBeVisible();

    for (const zoom of ['150%', '200%'] as const) {
      await page.evaluate((z) => {
        document.documentElement.style.fontSize = z;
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

      const snap = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflow = Math.max(0, doc.scrollWidth - doc.clientWidth);
        const h1 = document.querySelector<HTMLElement>('main header h1');
        const dateBtn = document.querySelector<HTMLElement>(
          'main header button[aria-label^="Choose date"]',
        );

        let ratio = 99;
        if (h1) {
          const hr = h1.getBoundingClientRect();
          const lh = Number.parseFloat(getComputedStyle(h1).lineHeight);
          ratio = lh > 0 ? Math.round((hr.height / lh) * 100) / 100 : 99;
        }

        const brokenWords: string[] = [];
        for (const el of [h1, dateBtn]) {
          if (!el) continue;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          while ((node = walker.nextNode())) {
            const text = node.textContent ?? '';
            if (!text.trim()) continue;
            const parent = node.parentElement;
            if (parent) {
              const pr = parent.getBoundingClientRect();
              if (pr.width <= 1 && pr.height <= 1) continue;
            }
            for (const match of text.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              const tops: number[] = [];
              for (const r of range.getClientRects()) {
                if (r.width <= 0.5 || r.height <= 0.5) continue;
                if (!tops.some((t) => Math.abs(t - r.top) < 4)) tops.push(r.top);
              }
              if (tops.length > 1) brokenWords.push(match[0]);
            }
          }
        }

        const btnRect = dateBtn?.getBoundingClientRect();
        return {
          overflow,
          ratio,
          brokenWords,
          dateText: dateBtn?.textContent.trim() ?? '',
          dateRight: btnRect ? Math.round(btnRect.right) : 999,
          clientWidth: doc.clientWidth,
        };
      });

      expect(snap.overflow, `320 px / ${zoom}: no horizontal overflow`).toBe(0);
      expect(snap.ratio, `320 px / ${zoom}: h1 stays single line`).toBeLessThan(1.6);
      expect(snap.brokenWords, `320 px / ${zoom}: no broken words`).toEqual([]);
      expect(snap.dateText, `320 px / ${zoom}: full date text intact`).toContain('Wed, Dec 23');
      expect(snap.dateRight, `320 px / ${zoom}: date button fits viewport`).toBeLessThanOrEqual(
        snap.clientWidth + 1,
      );
    }
  });

  test('[AskAI] shows Ask AI on Recent/Search and keeps focus on-screen after Not now (320/200%)', async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });

    await page.goto(`/food/${today}`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });

    // Food -> Add (lands on default Search tab for Dinner)
    await page.getByRole('button', { name: 'Add food to Dinner' }).click();
    const askAiLink = page.getByRole('link', { name: 'Ask AI about a meal photo' });
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(askAiLink).toHaveAttribute(
      'href',
      `/food/${today}/ask-ai?section=${SECTION_IDS.dinner}`,
    );

    const scanBtn = page.getByRole('button', { name: 'Scan a barcode' });
    const askBox = await askAiLink.boundingBox();
    const scanBox = await scanBtn.boundingBox();
    expect(askBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(askBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(scanBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    // M3: at 320x568 with 200% text, tap Ask AI -> Not now -> focused link stays inside viewport.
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

    const wrap = await page.evaluate(() => {
      const doc = document.documentElement;
      const ask = document.querySelector<HTMLElement>('[data-search-actions] [data-ask-ai-link]');
      const scan = document.querySelector<HTMLElement>('[data-search-actions] button');
      const ar = ask?.getBoundingClientRect();
      const sr = scan?.getBoundingClientRect();
      return {
        overflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
        askW: ar ? Math.round(ar.width) : 0,
        askH: ar ? Math.round(ar.height) : 0,
        scanW: sr ? Math.round(sr.width) : 0,
        scanH: sr ? Math.round(sr.height) : 0,
      };
    });
    expect(wrap.overflow, '320 px / 200%: no horizontal overflow').toBe(0);
    expect(wrap.askW).toBeGreaterThanOrEqual(44);
    expect(wrap.askH).toBeGreaterThanOrEqual(44);
    expect(wrap.scanW).toBeGreaterThanOrEqual(44);
    expect(wrap.scanH).toBeGreaterThanOrEqual(44);

    await askAiLink.click();
    await expect(page.getByRole('heading', { name: 'Ask your AI' })).toBeVisible({
      timeout: 15_000,
    });
    const notNow = page.getByRole('button', { name: 'Not now' });
    await expect(notNow).toBeVisible({ timeout: 15_000 });
    await notNow.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=search`));
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(askAiLink).toBeFocused();
    await page.waitForTimeout(500);
    const vis = await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>('[data-search-actions] [data-ask-ai-link]');
      const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
      const lr = link?.getBoundingClientRect();
      const tr = tabBar?.getBoundingClientRect();
      return {
        top: lr ? Math.round(lr.top) : -999,
        bottom: lr ? Math.round(lr.bottom) : 9999,
        maxBottom: tr && tr.height > 0 ? Math.round(tr.top) : window.innerHeight,
      };
    });
    expect(vis.top, 'M3: focused Ask AI link top inside viewport').toBeGreaterThanOrEqual(0);
    expect(
      vis.bottom,
      'M3: focused Ask AI link bottom above tab bar / viewport edge',
    ).toBeLessThanOrEqual(vis.maxBottom + 1);

    if (info.project.name === 'desktop-chromium') {
      // M1: desktop 1440x900 opens embedded pane on Recent and shows Ask AI in one tap.
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/food/${today}`);
      await expect(page.getByRole('tab', { name: 'Recent', selected: true })).toBeVisible({
        timeout: 15_000,
      });
      const recentAsk = page.getByRole('link', { name: 'Ask AI about a meal photo' });
      await expect(recentAsk).toBeVisible();
      await recentAsk.click();
      await expect(page.getByRole('heading', { name: 'Ask your AI' })).toBeVisible({
        timeout: 15_000,
      });
      // B16 n1/m2: accept the privacy notice (Continue) and press the real "Back to Recent" button.
      await page.getByRole('button', { name: 'Continue' }).click();
      const backRecent = page.getByRole('button', { name: 'Back to Recent' });
      await expect(backRecent).toBeVisible();
      await backRecent.click();
      await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=recent`));
      await expect(page.getByRole('tab', { name: 'Recent', selected: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(recentAsk).toBeFocused();
    }
  });

  // Smoke test for cold-load Ask AI focus/scroll; deterministic rAF/stateKey race guard lives in
  // AddFoodPage.test.tsx (B16 M1).
  test('[AskAI] cold load at 320x568 / 200% keeps Ask AI on-screen after Not now and Back (m1, n1)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });
    await page.addInitScript(() => {
      const apply = () => {
        const root = document.documentElement as HTMLElement | null;
        if (root) {
          root.style.fontSize = '200%';
          return true;
        }
        return false;
      };
      if (!apply()) {
        const mo = new MutationObserver(() => {
          if (apply()) mo.disconnect();
        });
        mo.observe(document, { childList: true });
      }
    });

    await page.goto(`/food/${today}/add?tab=search`);
    const askAiLink = page.getByRole('link', { name: 'Ask AI about a meal photo' });
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await askAiLink.click();
    await expect(page.getByRole('button', { name: 'Not now' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Not now' }).click();

    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=search`));
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(askAiLink).toBeFocused();
    await page.waitForTimeout(500);
    const afterNotNow = await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>('[data-search-actions] [data-ask-ai-link]');
      const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
      const lr = link?.getBoundingClientRect();
      const tr = tabBar?.getBoundingClientRect();
      return {
        top: lr ? Math.round(lr.top) : -999,
        bottom: lr ? Math.round(lr.bottom) : 9999,
        maxBottom: tr && tr.height > 0 ? Math.round(tr.top) : window.innerHeight,
      };
    });
    expect(afterNotNow.top, 'm1 cold load Not now: Ask AI top >= 0').toBeGreaterThanOrEqual(0);
    expect(afterNotNow.bottom, 'm1 cold load Not now: Ask AI above tab bar').toBeLessThanOrEqual(
      afterNotNow.maxBottom + 1,
    );

    // n1/m2: accept the privacy notice (Continue) and press real "Back to Search" button.
    await askAiLink.click();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Continue' }).click();
    const backSearch = page.getByRole('button', { name: 'Back to Search' });
    await expect(backSearch).toBeVisible({ timeout: 15_000 });
    await backSearch.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=search`));
    await expect(askAiLink).toBeFocused();
    await page.waitForTimeout(500);
    const afterBack = await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>('[data-search-actions] [data-ask-ai-link]');
      const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
      const lr = link?.getBoundingClientRect();
      const tr = tabBar?.getBoundingClientRect();
      return {
        top: lr ? Math.round(lr.top) : -999,
        bottom: lr ? Math.round(lr.bottom) : 9999,
        maxBottom: tr && tr.height > 0 ? Math.round(tr.top) : window.innerHeight,
      };
    });
    expect(afterBack.top, 'm1 cold load Back: Ask AI top >= 0').toBeGreaterThanOrEqual(0);
    expect(afterBack.bottom, 'm1 cold load Back: Ask AI above tab bar').toBeLessThanOrEqual(
      afterBack.maxBottom + 1,
    );
  });

  test('[Reflow320] /food/<day> fits 320 px at 200% text across Sections and Timeline (n6, 2d)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await seedRecords(page, {
      targets: [defaultTargets({ mode: 'static' })],
      checkIns: [makeCheckIn(shiftDay(today, -7), 2200)],
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast }),
        diaryEntry(YOGURT, { day: today, grams: 170, sectionId: SECTION_IDS.lunch }),
        diaryEntry(OATS, { day: today, grams: 3000, sectionId: SECTION_IDS.dinner }),
      ],
    });

    const scanPage = async (url: string, label: string) => {
      await page.goto(url);
      await expect(page.getByTestId('macro-summary')).toBeVisible({ timeout: 15_000 });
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

      const reflow = await page.evaluate(() => {
        const doc = document.documentElement;
        const cards = [...document.querySelectorAll<HTMLElement>('[data-diary-section]')];
        const overflows: string[] = [];
        for (const card of cards) {
          const cr = card.getBoundingClientRect();
          const buttons = [...card.querySelectorAll<HTMLElement>('button')];
          for (const btn of buttons) {
            const br = btn.getBoundingClientRect();
            if (br.width === 0 || br.height === 0) continue;
            if (br.right > cr.right + 1) {
              const name = btn.getAttribute('aria-label') ?? btn.textContent.trim();
              overflows.push(
                `${name}: right=${String(Math.round(br.right))} > ${String(Math.round(cr.right))}`,
              );
            }
            if (br.width < 44 || br.height < 44) {
              const name = btn.getAttribute('aria-label') ?? btn.textContent.trim();
              overflows.push(
                `${name}: target=${String(Math.round(br.width))}x${String(Math.round(br.height))}`,
              );
            }
          }
        }
        // B16 2d: Remaining/Consumed segment buttons must not overflow their own boxes.
        const segOverflows: string[] = [];
        const segButtons = [
          ...document.querySelectorAll<HTMLElement>('[aria-label="Macro display"] [role="radio"]'),
        ];
        for (const btn of segButtons) {
          if (btn.scrollWidth > btn.clientWidth + 1) {
            segOverflows.push(
              `${btn.textContent.trim()}: sw=${String(btn.scrollWidth)} > cw=${String(btn.clientWidth)}`,
            );
          }
        }
        // B16 n6: join visible text nodes per container/row before matching so cross-element splits fail.
        const unitRe = /(?:\b[PCF] )?\d[\d.,]* (?:g(?: (?:P|C|F|fiber))?|kcal|kJ|oz|ml)\b/gu;
        const splitUnits: string[] = [];
        let unitTokenCount = 0;
        const rowSelectors = [
          '[data-testid="macro-summary"] p',
          '[data-testid="macro-summary"] [role="meter"]',
          '[data-testid="diary-week-strip"]',
          '[data-testid="diary-week-strip"] p',
          '[data-diary-section]',
          '[data-diary-section] h2',
          '[data-testid="diary-timeline"] h2',
          '[data-entry-row]',
        ].join(', ');
        for (const row of document.querySelectorAll<HTMLElement>(rowSelectors)) {
          const segments: { node: Text; start: number; end: number }[] = [];
          let joined = '';
          const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          let cur = walker.nextNode();
          while (cur) {
            const el = cur.parentElement;
            const raw = cur.textContent ?? '';
            if (el && !el.closest('.sr-only') && raw !== '') {
              const start = joined.length;
              joined += raw;
              segments.push({ node: cur as Text, start, end: joined.length });
            }
            cur = walker.nextNode();
          }
          const locateStart = (offset: number): { node: Text; pos: number } | null => {
            for (const seg of segments) {
              if (offset >= seg.start && offset < seg.end) {
                return { node: seg.node, pos: offset - seg.start };
              }
            }
            return null;
          };
          const locateEnd = (offset: number): { node: Text; pos: number } | null => {
            for (const seg of segments) {
              if (offset > seg.start && offset <= seg.end) {
                return { node: seg.node, pos: offset - seg.start };
              }
            }
            return null;
          };
          for (const match of joined.matchAll(unitRe)) {
            const from = locateStart(match.index);
            const to = locateEnd(match.index + match[0].length);
            if (!from || !to) continue;
            const range = document.createRange();
            range.setStart(from.node, from.pos);
            range.setEnd(to.node, to.pos);
            const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
            const firstRect = rects[0];
            if (!firstRect) continue;
            unitTokenCount += 1;
            if (rects.some((r) => Math.abs(r.top - firstRect.top) > 2)) {
              splitUnits.push(match[0]);
            }
          }
        }
        return {
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          overflows,
          segOverflows,
          unitTokenCount,
          splitUnits,
        };
      });

      const swMsg = [
        `${label}: scrollWidth (${String(reflow.scrollWidth)})`,
        `<= clientWidth (${String(reflow.clientWidth)})`,
      ].join(' ');
      expect(reflow.scrollWidth, swMsg).toBeLessThanOrEqual(reflow.clientWidth);
      expect(reflow.overflows, `${label}: section actions stay inside card`).toEqual([]);
      expect(reflow.segOverflows, `${label}: Remaining/Consumed buttons do not overflow`).toEqual(
        [],
      );
      expect(reflow.unitTokenCount, `${label}: scanned diary unit tokens`).toBeGreaterThan(8);
      expect(reflow.splitUnits, `${label}: numbers and units stay on one line`).toEqual([]);
    };

    await scanPage(`/food/${today}`, 'Sections 320/200%');
    await scanPage(`/food/${today}?mode=timeline`, 'Timeline 320/200%');
  });

  test('[EnergyRing5d] ring value and Consumed label stay inside inner arc at 100% and 200% text (2e, m2, n4)', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, {
      targets: [defaultTargets({ mode: 'static' })],
      checkIns: [makeCheckIn(shiftDay(today, -7), 2200)],
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 5660, sectionId: SECTION_IDS.dinner })],
    });

    await page.goto(`/food/${today}`);
    const ring = page.locator('[data-ui="energy-ring"]').first();
    await expect(ring).toBeVisible({ timeout: 15_000 });

    const measureRing = () =>
      page.evaluate(() => {
        const ringEl = document.querySelector<HTMLElement>('[data-ui="energy-ring"]');
        const valEl = ringEl?.querySelector<HTMLElement>('[data-ring-value]');
        const lblEl = ringEl?.querySelector<HTMLElement>('[data-ring-label]');
        if (!ringEl || !valEl || !lblEl) return null;
        const rr = ringEl.getBoundingClientRect();
        const cx = rr.left + rr.width / 2;
        const cy = rr.top + rr.height / 2;
        // SVG viewBox 92, r=38, strokeWidth=8 -> inner radius = 34/92 of ring width.
        const innerR = (34 / 92) * rr.width;
        const maxDistFor = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          const corners = [
            [r.left, r.top],
            [r.right, r.top],
            [r.left, r.bottom],
            [r.right, r.bottom],
          ] as const;
          return (
            Math.round(Math.max(...corners.map(([x, y]) => Math.hypot(x - cx, y - cy))) * 10) / 10
          );
        };
        return {
          valText: valEl.textContent.trim(),
          valDist: maxDistFor(valEl),
          lblText: lblEl.textContent.trim(),
          lblDist: maxDistFor(lblEl),
          innerR: Math.round(innerR * 10) / 10,
        };
      });

    for (const mode of ['Remaining', 'Consumed'] as const) {
      await page.getByRole('radio', { name: mode }).click();
      for (const scale of ['100%', '200%'] as const) {
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = s;
        }, scale);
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
        const geom = await measureRing();
        expect(geom, `EnergyRing present (${mode} ${scale})`).not.toBeNull();
        expect(
          geom?.valText.length ?? 0,
          `5-digit value (${mode} ${scale})`,
        ).toBeGreaterThanOrEqual(6);
        expect(
          geom?.valDist ?? 999,
          `${mode} ${scale} value "${geom?.valText ?? ''}" inside arc (${String(geom?.innerR)})`,
        ).toBeLessThan(geom?.innerR ?? 0);
        expect(
          geom?.lblDist ?? 999,
          `${mode} ${scale} label "${geom?.lblText ?? ''}" inside arc (${String(geom?.innerR)})`,
        ).toBeLessThan(geom?.innerR ?? 0);
      }
    }
  });

  test('[MacroSummary16rem] desktop stays side by side at 100% text while 390 px at 200% stacks (B16 m1)', async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    await seedRecords(page, {
      targets: [defaultTargets({ mode: 'static' })],
      checkIns: [makeCheckIn(shiftDay(today, -7), 2200)],
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });

    const readLayout = () =>
      page.evaluate(() => {
        const sum = document.querySelector<HTMLElement>('[data-testid="macro-summary"]');
        const ring = sum?.querySelector<HTMLElement>('[data-ui="energy-ring"]');
        const meter = sum?.querySelector<HTMLElement>('[role="meter"]');
        if (!sum || !ring || !meter) return null;
        const rr = ring.getBoundingClientRect();
        const mr = meter.getBoundingClientRect();
        return {
          sideBySide: mr.left >= rr.right - 2,
          stacked: mr.top >= rr.bottom - 2,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

    if (info.project.name !== 'iphone-webkit') {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto(`/food/${today}`);
      await expect(page.getByTestId('macro-summary')).toBeVisible({ timeout: 15_000 });
      const food1024 = await readLayout();
      expect(food1024?.sideBySide, '/food 1024x768 @ 100% stays side by side').toBe(true);
      expect(food1024?.overflow, '/food 1024x768 @ 100% no overflow').toBe(0);

      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/today');
      await expect(page.getByTestId('macro-summary')).toBeVisible({ timeout: 15_000 });
      const today1280 = await readLayout();
      expect(today1280?.sideBySide, '/today 1280x800 @ 100% stays side by side').toBe(true);
      expect(today1280?.overflow, '/today 1280x800 @ 100% no overflow').toBe(0);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/food/${today}`);
    await expect(page.getByTestId('macro-summary')).toBeVisible({ timeout: 15_000 });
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
    const food390 = await readLayout();
    expect(food390?.stacked, '/food 390x844 @ 200% stacks ring above meters').toBe(true);
    expect(food390?.overflow, '/food 390x844 @ 200% no overflow').toBe(0);
  });
});
