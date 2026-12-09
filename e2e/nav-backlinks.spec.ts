import type { Page } from '@playwright/test';
import {
  customFoodRecord,
  mealRecord,
  plainFood,
  recipeRecord,
  snapshotItem,
} from './nutrition-library-records';
import { returningSettings } from './support/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * NAV-C (P2 of `docs/qa/NAV-1.md` §5): consistent header back links across sub-pages.
 *
 * - Every Step 3 & Step 4 sub-page on a phone (390x844) renders a real `<a href>` back link before the
 *   `<h1>` in DOM order, with visible parent text, accessible name `"Back to <parent>"`, a >= 44x44
 *   hit target, and one tap landing on the parent route.
 * - Desktop (1440x900) hides back links on sidebar roots and desktop master-detail library editors,
 *   while keeping them visible on non-sidebar sub-pages (`/check-in`, `/about/licenses`, `/body/photos`,
 *   `/train/routines`, `/train/exercises`).
 * - Food-library item screens use the item's name as the single `<h1>` on phone and keep `"Food library"`
 *   as the single `<h1>` (with item name as `<h2>`) on desktop master-detail.
 * - At 320x568 with 200% root text size, headers fit without horizontal scroll or back-link/h1 overlap.
 */

const FOOD_ID = '00000000-0000-4000-8000-00000000c101';
const RECIPE_ID = '00000000-0000-4000-8000-00000000c102';
const MEAL_ID = '00000000-0000-4000-8000-00000000c103';
const LONG_FOOD_ID = '00000000-0000-4000-8000-00000000c104';

const FOOD_NAME = 'Overnight oats blend';
const RECIPE_NAME = 'Turkey chili pot';
const MEAL_NAME = 'Post-workout shake';
const LONG_FOOD_NAME = 'Extra crunchy cinnamon almond buckwheat breakfast granola clusters';
const RETURN_TO_ADD_HREF =
  '/food/library/foods/new?name=Custom%20granola' +
  '&returnTo=%2Ffood%2F2026-12-06%2Fadd%3Fmeal%3Dbreakfast';

async function seedNavFixtures(page: Page): Promise<void> {
  const staple = plainFood('Rolled oats', 380);
  await seedRecords(page, {
    settings: [returningSettings()],
    customFoods: [
      { ...customFoodRecord({ name: FOOD_NAME }), id: FOOD_ID },
      { ...customFoodRecord({ name: LONG_FOOD_NAME }), id: LONG_FOOD_ID },
    ],
    recipes: [
      {
        ...recipeRecord({ name: RECIPE_NAME, ingredients: [snapshotItem(staple, 80)] }),
        id: RECIPE_ID,
      },
    ],
    savedMeals: [
      { ...mealRecord({ name: MEAL_NAME, items: [snapshotItem(staple, 80)] }), id: MEAL_ID },
    ],
  });
}

async function setTextZoom(page: Page, zoom: '100%' | '200%'): Promise<void> {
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

interface BackHeaderMetrics {
  readonly h1Texts: readonly string[];
  readonly backCount: number;
  readonly backText: string;
  readonly backAria: string;
  readonly backBeforeH1: boolean;
  readonly backBox: {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly h1Box: {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  } | null;
  readonly overlaps: boolean;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

async function readBackHeader(page: Page, expectedAria: string): Promise<BackHeaderMetrics> {
  return page.evaluate((aria) => {
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const main = document.querySelector('main');
    const h1s = [...(main?.querySelectorAll('h1') ?? [])].filter(visible);
    const h1 = h1s[0] ?? null;
    const links = [...(main?.querySelectorAll('header a') ?? [])].filter(
      (el) => visible(el) && el.getAttribute('aria-label') === aria,
    );
    const back = links[0] ?? null;
    const br = back?.getBoundingClientRect() ?? null;
    const hr = h1?.getBoundingClientRect() ?? null;
    const overlaps =
      br !== null &&
      hr !== null &&
      br.left < hr.right - 0.5 &&
      br.right > hr.left + 0.5 &&
      br.top < hr.bottom - 0.5 &&
      br.bottom > hr.top + 0.5;
    return {
      h1Texts: h1s.map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
      backCount: links.length,
      backText: back ? back.textContent.replace(/\s+/g, ' ').trim() : '',
      backAria: back?.getAttribute('aria-label') ?? '',
      backBeforeH1:
        back !== null &&
        h1 !== null &&
        (back.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      backBox: br
        ? {
            left: Math.round(br.left * 10) / 10,
            top: Math.round(br.top * 10) / 10,
            right: Math.round(br.right * 10) / 10,
            bottom: Math.round(br.bottom * 10) / 10,
            width: Math.round(br.width * 10) / 10,
            height: Math.round(br.height * 10) / 10,
          }
        : null,
      h1Box: hr
        ? {
            left: Math.round(hr.left * 10) / 10,
            top: Math.round(hr.top * 10) / 10,
            right: Math.round(hr.right * 10) / 10,
            bottom: Math.round(hr.bottom * 10) / 10,
          }
        : null,
      overlaps,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  }, expectedAria);
}

interface SubPageCase {
  readonly path: string;
  readonly parentLabel: string;
  readonly ariaLabel: string;
  readonly parentUrl: RegExp;
  readonly parentH1: string | RegExp;
  readonly expectedH1: string;
  readonly hideOnDesktop: boolean;
  readonly step3?: boolean;
}

const STEP3_CASES: readonly SubPageCase[] = [
  {
    path: '/body',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Body',
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: '/targets',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Targets',
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: '/settings',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Settings',
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: '/food/library/foods',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Food library',
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: '/food/library/recipes',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Food library',
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: '/food/library/meals',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Food library',
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: `/food/library/foods/${FOOD_ID}`,
    parentLabel: 'Custom foods',
    ariaLabel: 'Back to Custom foods',
    parentUrl: /\/food\/library\/foods$/,
    parentH1: 'Food library',
    expectedH1: FOOD_NAME,
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: `/food/library/recipes/${RECIPE_ID}`,
    parentLabel: 'Recipes',
    ariaLabel: 'Back to Recipes',
    parentUrl: /\/food\/library\/recipes$/,
    parentH1: 'Food library',
    expectedH1: RECIPE_NAME,
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: `/food/library/meals/${MEAL_ID}`,
    parentLabel: 'Saved meals',
    ariaLabel: 'Back to Saved meals',
    parentUrl: /\/food\/library\/meals$/,
    parentH1: 'Food library',
    expectedH1: MEAL_NAME,
    hideOnDesktop: true,
    step3: true,
  },
  {
    path: '/check-in',
    parentLabel: 'Today',
    ariaLabel: 'Back to Today',
    parentUrl: /\/today$/,
    parentH1: /^(?!Weekly check-in$).+/,
    expectedH1: 'Weekly check-in',
    hideOnDesktop: false,
    step3: true,
  },
];

const STEP4_CASES: readonly SubPageCase[] = [
  {
    path: '/settings/general',
    parentLabel: 'Settings',
    ariaLabel: 'Back to Settings',
    parentUrl: /\/settings$/,
    parentH1: 'Settings',
    expectedH1: 'Units & Display',
    hideOnDesktop: true,
  },
  {
    path: '/account',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Account & Sync',
    hideOnDesktop: true,
  },
  {
    path: '/diagnostics',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Diagnostics',
    hideOnDesktop: true,
  },
  {
    path: '/about',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'About Castiron',
    hideOnDesktop: true,
  },
  {
    path: '/about/licenses',
    parentLabel: 'About',
    ariaLabel: 'Back to About',
    parentUrl: /\/about$/,
    parentH1: 'About Castiron',
    expectedH1: 'Data sources & licences',
    hideOnDesktop: false,
  },
  {
    path: '/data',
    parentLabel: 'More',
    ariaLabel: 'Back to More',
    parentUrl: /\/more$/,
    parentH1: 'More',
    expectedH1: 'Export & Import',
    hideOnDesktop: true,
  },
  {
    path: '/body/photos',
    parentLabel: 'Body',
    ariaLabel: 'Back to Body',
    parentUrl: /\/body$/,
    parentH1: 'Body',
    expectedH1: 'Progress photos',
    hideOnDesktop: false,
  },
  {
    path: '/train/routines',
    parentLabel: 'Train',
    ariaLabel: 'Back to Train',
    parentUrl: /\/train$/,
    parentH1: 'Train',
    expectedH1: 'Routines',
    hideOnDesktop: false,
  },
  {
    path: '/train/exercises',
    parentLabel: 'Train',
    ariaLabel: 'Back to Train',
    parentUrl: /\/train$/,
    parentH1: 'Train',
    expectedH1: 'Exercises',
    hideOnDesktop: false,
  },
];

const ALL_CASES: readonly SubPageCase[] = [...STEP3_CASES, ...STEP4_CASES];

test.describe('NAV-C consistent header back links', () => {
  test(
    'phone (390x844): Step 3 and Step 4 sub-pages have a labelled back link before h1 ' +
      'that lands on the parent in one tap',
    async ({ page }) => {
      test.setTimeout(180_000);
      await seedNavFixtures(page);
      await page.setViewportSize({ width: 390, height: 844 });

      for (const c of ALL_CASES) {
        await page.goto(c.path);
        await expect(
          page.getByRole('heading', { level: 1, name: c.expectedH1 }),
          `${c.path}: expected h1 "${c.expectedH1}"`,
        ).toBeVisible({ timeout: 15_000 });

        const metrics = await readBackHeader(page, c.ariaLabel);
        expect(metrics.h1Texts, `${c.path}: exactly one visible h1`).toEqual([c.expectedH1]);
        expect(metrics.backCount, `${c.path}: one visible back link "${c.ariaLabel}"`).toBe(1);
        expect(metrics.backText, `${c.path}: visible parent label`).toBe(c.parentLabel);
        expect(metrics.backAria, `${c.path}: accessible name`).toBe(c.ariaLabel);
        expect(metrics.backBeforeH1, `${c.path}: back link precedes h1 in DOM order`).toBe(true);
        expect(
          metrics.backBox?.width ?? 0,
          `${c.path}: back link width >= 44`,
        ).toBeGreaterThanOrEqual(44);
        expect(
          metrics.backBox?.height ?? 0,
          `${c.path}: back link height >= 44`,
        ).toBeGreaterThanOrEqual(44);

        await page.locator('main header').getByRole('link', { name: c.ariaLabel }).click();
        await expect(page, `${c.path}: one tap lands on parent`).toHaveURL(c.parentUrl, {
          timeout: 15_000,
        });
        // Wait for the parent page's own h1 so the client transition & lazy chunk finish
        // before the next `goto`.
        await expect(
          page.getByRole('heading', { level: 1, name: c.parentH1 }),
          `${c.path}: parent page rendered`,
        ).toBeVisible({ timeout: 15_000 });
      }
    },
  );

  test(
    'desktop (1440x900): back links hide on sidebar roots & master-detail items, ' +
      'and stay visible on non-sidebar sub-pages',
    async ({ page }) => {
      test.setTimeout(180_000);
      await seedNavFixtures(page);
      await page.setViewportSize({ width: 1440, height: 900 });

      for (const c of ALL_CASES) {
        await page.goto(c.path);
        const isLibraryItem = /^\/food\/library\/(foods|recipes|meals)\/[^/]+$/.test(c.path);
        const desktopH1 = isLibraryItem
          ? 'Food library'
          : c.path === '/settings/general'
            ? 'Settings'
            : c.expectedH1;
        await expect(
          page.getByRole('heading', { level: 1, name: desktopH1 }),
          `${c.path} (desktop): expected h1 "${desktopH1}"`,
        ).toBeVisible({ timeout: 15_000 });

        const metrics = await readBackHeader(page, c.ariaLabel);
        expect(metrics.h1Texts, `${c.path} (desktop): exactly one visible h1`).toEqual([desktopH1]);

        if (c.hideOnDesktop) {
          expect(metrics.backCount, `${c.path} (desktop): back link must be hidden`).toBe(0);
        } else {
          expect(metrics.backCount, `${c.path} (desktop): back link must stay visible`).toBe(1);
          expect(metrics.backText, `${c.path} (desktop): visible parent label`).toBe(c.parentLabel);
          expect(metrics.backBeforeH1, `${c.path} (desktop): back link precedes h1`).toBe(true);
        }

        if (isLibraryItem) {
          await expect(
            page.getByRole('heading', { level: 2, name: c.expectedH1 }),
            `${c.path} (desktop): editor heading is h2 with item name`,
          ).toBeVisible();
        }
      }
    },
  );

  test(
    '320x568 with 200% text: all headers, long library title, and returnTo fit ' +
      'without horizontal scroll or overlap',
    async ({ page }) => {
      test.setTimeout(240_000);
      await seedNavFixtures(page);
      await page.setViewportSize({ width: 320, height: 568 });

      const reflowCases: readonly {
        readonly path: string;
        readonly parentLabel: string;
        readonly ariaLabel: string;
        readonly expectedH1: string;
      }[] = [
        ...ALL_CASES,
        {
          path: `/food/library/foods/${LONG_FOOD_ID}`,
          parentLabel: 'Custom foods',
          ariaLabel: 'Back to Custom foods',
          expectedH1: LONG_FOOD_NAME,
        },
        {
          path: RETURN_TO_ADD_HREF,
          parentLabel: 'Add food',
          ariaLabel: 'Back to Add food',
          expectedH1: 'New custom food',
        },
      ];

      for (const c of reflowCases) {
        await page.goto(c.path);
        await expect(
          page.getByRole('heading', { level: 1, name: c.expectedH1 }),
          `${c.path} @ 320/200%: expected h1`,
        ).toBeVisible({ timeout: 15_000 });
        if (c.path === '/about/licenses') {
          await expect(page.getByText('Loading open-source software notices…')).toHaveCount(0, {
            timeout: 15_000,
          });
        }
        await setTextZoom(page, '200%');

        const metrics = await readBackHeader(page, c.ariaLabel);
        const tag = `${c.path} @ 320x568 200%`;
        expect(metrics.backCount, `${tag}: back link visible`).toBe(1);
        expect(metrics.backText, `${tag}: visible parent label`).toBe(c.parentLabel);
        expect(metrics.backBeforeH1, `${tag}: back link precedes h1`).toBe(true);
        expect(metrics.overlaps, `${tag}: back link and h1 do not overlap`).toBe(false);
        expect(metrics.backBox?.width ?? 0, `${tag}: back link width >= 44`).toBeGreaterThanOrEqual(
          44,
        );
        expect(
          metrics.backBox?.height ?? 0,
          `${tag}: back link height >= 44`,
        ).toBeGreaterThanOrEqual(44);
        expect(
          metrics.scrollWidth,
          `${tag}: no horizontal overflow ` +
            `(${String(metrics.scrollWidth)} > ${String(metrics.clientWidth)})`,
        ).toBeLessThanOrEqual(metrics.clientWidth);
      }
    },
  );
});

test.describe('NAV-C fix round: F1 returnTo back link and G About/Licences reflow', () => {
  test('F1: new custom food opened from Add food names Add food and returns there in one tap', async ({
    page,
  }) => {
    await seedNavFixtures(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RETURN_TO_ADD_HREF);

    await expect(page.getByRole('heading', { level: 1, name: 'New custom food' })).toBeVisible({
      timeout: 15_000,
    });

    const metrics = await readBackHeader(page, 'Back to Add food');
    expect(metrics.h1Texts, 'single visible h1').toEqual(['New custom food']);
    expect(metrics.backCount, 'one Back to Add food link').toBe(1);
    expect(metrics.backText, 'visible parent label').toBe('Add food');
    expect(metrics.backAria, 'accessible name').toBe('Back to Add food');
    expect(metrics.backBeforeH1, 'back link precedes h1').toBe(true);
    expect(metrics.backBox?.width ?? 0, 'back link width >= 44').toBeGreaterThanOrEqual(44);
    expect(metrics.backBox?.height ?? 0, 'back link height >= 44').toBeGreaterThanOrEqual(44);

    await page.locator('main header').getByRole('link', { name: 'Back to Add food' }).click();
    await expect(page).toHaveURL(/\/food\/2026-12-06\/add\?meal=breakfast$/, {
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { level: 1, name: /^Add / })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('G: /about and /about/licenses fit 320x568 at 200% text with zero sideways scroll', async ({
    page,
  }) => {
    await seedNavFixtures(page);
    await page.setViewportSize({ width: 320, height: 568 });

    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1, name: 'About Castiron' })).toBeVisible({
      timeout: 15_000,
    });
    await setTextZoom(page, '200%');

    const aboutMetrics = await page.evaluate(() => {
      const h2 = document.querySelector('main h2');
      const card = h2?.closest('[data-ui="card"]');
      const h2Rect = h2?.getBoundingClientRect() ?? null;
      const cardRect = card?.getBoundingClientRect() ?? null;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        h2ClippedRight:
          h2Rect !== null && cardRect !== null ? h2Rect.right > cardRect.right + 1 : true,
        h2OverflowX: h2 !== null ? h2.scrollWidth > h2.clientWidth + 1 : true,
      };
    });
    expect(
      aboutMetrics.scrollWidth,
      `/about scrollWidth ${String(aboutMetrics.scrollWidth)} <= 320`,
    ).toBeLessThanOrEqual(320);
    expect(aboutMetrics.h2ClippedRight, '/about brand heading fits inside its card').toBe(false);
    expect(aboutMetrics.h2OverflowX, '/about brand heading does not clip horizontally').toBe(false);

    await page.goto('/about/licenses');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Data sources & licences' }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Loading open-source software notices…')).toHaveCount(0, {
      timeout: 15_000,
    });
    await setTextZoom(page, '200%');

    const licMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(
      licMetrics.scrollWidth,
      `/about/licenses scrollWidth ${String(licMetrics.scrollWidth)} <= 320`,
    ).toBeLessThanOrEqual(320);
  });
});
