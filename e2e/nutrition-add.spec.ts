import type { Page } from '@playwright/test';
import { OATS, diaryEntry, localDay, shiftDay } from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: Add Food (`/food/$day/add`) on every project: logging a recent food from Today in three taps (NU-2), and
 * natural-text multi-add with a correction in the review list, matched offline on the search worker (NU-2).
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();

async function openToday(page: Page): Promise<void> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe('Add food', () => {
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('[FD-10] logs a recent food from Today in three taps', async ({ page }) => {
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: shiftDay(today, -1), grams: 60 })],
    });
    await openToday(page);

    // Tap 1: Log food on the Nutrition card opens Add Food on the Recent tab.
    await page.getByTestId('nutrition-card').getByRole('button', { name: 'Log food' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?tab=recent`));
    const recent = page.getByRole('list', { name: 'Recent foods' });
    await expect(recent).toBeVisible({ timeout: 15_000 });
    await expectAxeClean(page);

    // Tap 2: the row's + logs the usual serving (60 g, from yesterday) at once, with Undo.
    await recent.getByRole('button', { name: new RegExp(`^Log 60 grams ${OATS.name}`) }).click();
    await expect(toast(page, new RegExp(`^Added ${OATS.name} to `))).toBeVisible();

    // Tap 3: close Add Food; today's diary has the entry.
    await page.getByRole('button', { name: 'Close Add food' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${OATS.name}\\b.*\\b60 g\\b`) }),
    ).toBeVisible();
  });

  // A log recomputes the Recent and Frequent rows. A press that is down while that happens must still log: the list
  // used to be swapped for a skeleton, which removed the pressed button and dropped the tap with no toast and no error.
  test('logs a + press that is held while the list refreshes', async ({ page, context }) => {
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: shiftDay(today, -1), grams: 60 })],
    });
    // Frequent shows each food's log count, so the screen itself says when the new rows are in.
    const url = `/food/${today}/add?tab=frequent`;
    const plusName = new RegExp(`^Log 60 grams ${OATS.name}`);
    await page.goto(url);
    const list = page.getByRole('list', { name: 'Frequent foods' });
    const plus = list.getByRole('button', { name: plusName });
    await expect(plus).toBeVisible({ timeout: 15_000 });
    await expect(list).toContainText('Logged 1 time');
    const other = await context.newPage();
    await other.goto(url);
    const otherList = other.getByRole('list', { name: 'Frequent foods' });
    await expect(otherList).toBeVisible({ timeout: 15_000 });

    await page.bringToFront();
    const pressed = await plus.elementHandle();
    await plus.hover();
    await page.mouse.down();
    // The other tab logs the same food, so this tab's rows are recomputed under the press.
    await otherList.getByRole('button', { name: plusName }).click();
    await expect(toast(other, new RegExp(`^Added ${OATS.name} to `))).toBeVisible();
    // Still pressed: wait until this tab shows the recomputed rows.
    await expect(list).toContainText('Logged 2 times');
    expect(await pressed.evaluate((node) => node.isConnected)).toBe(true);
    await page.mouse.up();
    await expect(toast(page, new RegExp(`^Added ${OATS.name} to `))).toBeVisible();
  });

  test('[FD-8] multi-add matches typed lines and takes a correction', async ({ page }) => {
    await page.goto(`/food/${today}/add`);
    await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: 'Add several at once' }).click();
    await page.getByRole('textbox', { name: 'Foods' }).fill('120 g bananas\n100 g zzqqxxj');
    await page.getByRole('button', { name: 'Review' }).click();

    const review = page.getByRole('list', { name: 'Foods to review' });
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(review.getByText(/^Bananas/)).toBeVisible();
    const second = page.getByRole('textbox', { name: 'Line 2' });
    await expect(second).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: /^Add all \(1\)/ })).toBeEnabled();
    await expectAxeClean(page);

    // Correct line 2; leaving the field re-matches only that line.
    await second.fill('100 g spinach');
    await second.press('Tab');
    await expect(review.getByText(/^Spinach/)).toBeVisible();
    await expect(second).not.toHaveAttribute('aria-invalid', 'true');

    await page.getByRole('button', { name: /^Add all \(2\)/ }).click();
    await expect(toast(page, /^Added 2 foods to /)).toBeVisible();

    await page.goto(`/food/${today}`);
    await expect(page.getByRole('button', { name: /^Edit Bananas/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: /^Edit Spinach/ })).toBeVisible();
  });

  test('[Q3-2-9][Q3-2-17] persistent search from Recent works in one step, offers Create custom food on no-results, and Multi-Add resolves 200 ml milk and 1 banana', async ({
    page,
  }) => {
    await page.goto(`/food/${today}/add?tab=recent`);
    // Q3-2-9: Search foods is pinned above the tabs so searching from Recent needs no tab-switch tap.
    const search = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(search).toBeVisible({ timeout: 15_000 });
    await search.fill('zzqqxxj');
    await expect(page.getByRole('heading', { name: /No local matches/ })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('button', { name: 'Create custom food' })).toBeVisible();

    // Q3-2-17: Multi-Add resolves 200 ml milk and 1 banana cleanly without unit-mismatch failure.
    await page.goto(`/food/${today}/add?tab=quick`);
    await page.getByRole('radio', { name: 'Multi-Add' }).click();
    await page.getByRole('textbox', { name: 'Foods' }).fill('80 g oats\n200 ml milk\n1 banana');
    await page.getByRole('button', { name: 'Review' }).click();
    const review = page.getByRole('list', { name: 'Foods to review' });
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Add all \(3\)/ })).toBeEnabled({
      timeout: 15_000,
    });
    await expect(review).not.toContainText(/1 cup, mashed/i);
  });

  test('[Q3-2-12] Tabs scroll the active tab into view and show overflow fade cues at 320x568', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`/food/${today}/add?tab=quick`);
    const tabList = page.getByRole('tablist', { name: 'Ways to add food' });
    const quickTab = page.getByRole('tab', { name: 'Quick', selected: true });
    await expect(quickTab).toBeVisible({ timeout: 15_000 });

    for (const scale of ['100%', '200%'] as const) {
      await page.evaluate((s) => {
        document.documentElement.style.fontSize = s === '100%' ? '' : s;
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

      const metrics = await tabList.evaluate((list) => {
        const selected = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        if (!selected) throw new Error('No selected tab');
        const lr = list.getBoundingClientRect();
        const tr = selected.getBoundingClientRect();
        const cs = getComputedStyle(list);
        const mask =
          cs.getPropertyValue('mask-image') || cs.getPropertyValue('-webkit-mask-image') || '';
        return {
          listLeft: lr.left,
          listRight: lr.right,
          tabLeft: tr.left,
          tabRight: tr.right,
          overflowLeft: list.dataset.overflowLeft ?? null,
          mask,
        };
      });

      expect(metrics.tabLeft, `Quick tab left at 320px/${scale}`).toBeGreaterThanOrEqual(
        metrics.listLeft - 1,
      );
      expect(metrics.tabRight, `Quick tab right at 320px/${scale}`).toBeLessThanOrEqual(
        metrics.listRight + 1,
      );
      expect(metrics.overflowLeft, `left overflow cue at 320px/${scale}`).toBe('true');
      expect(metrics.mask, `fade mask at 320px/${scale}`).toContain('linear-gradient');
    }
  });

  test('[Q3-2-14] SearchInput clear button is hidden when empty and shown only when text is entered', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/food/${today}/add?tab=search`);
    const search = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(search).toBeVisible({ timeout: 15_000 });

    const clearBtn = page.getByRole('button', { name: 'Clear search' });
    await expect(clearBtn).toBeHidden();

    await search.fill('oats');
    await expect(clearBtn).toBeVisible();

    await clearBtn.click();
    await expect(search).toHaveValue('');
    await expect(clearBtn).toBeHidden();
  });

  test('[Q3-2-21] SegmentedControl keeps Quick Add on a single line at 1440x900', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/food/${today}/add?tab=quick`);
    const quickRadio = page.getByRole('radio', { name: 'Quick Add' });
    await expect(quickRadio).toBeVisible({ timeout: 15_000 });

    const lines = await quickRadio.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      return new Set(rects.map((r) => Math.round(r.top))).size;
    });
    expect(lines, '"Quick Add" should stay on one line at 1440x900').toBe(1);

    // Quick Add and Multi-Add share equal widths on one row (n1).
    const quickWidths = await page
      .getByRole('radiogroup', { name: 'Quick add mode' })
      .evaluate((group) =>
        Array.from(group.querySelectorAll<HTMLElement>('[data-ui="segmented-item"]')).map((el) =>
          Math.round(el.getBoundingClientRect().width),
        ),
      );
    expect(quickWidths).toHaveLength(2);
    expect(Math.abs((quickWidths[0] ?? 0) - (quickWidths[1] ?? 0))).toBeLessThanOrEqual(1);

    // Mine filter at 1440x900 and 390x844 (100% text) must fit in at most 2 symmetric rows
    // (1x4 or 2x2) with no clipping (m2, R-M2).
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ] as const) {
      await page.setViewportSize(vp);
      await page.goto(`/food/${today}/add?tab=mine`);
      const mineGroup = page.getByRole('radiogroup', { name: 'Show' });
      await expect(mineGroup).toBeVisible({ timeout: 15_000 });
      const check = await mineGroup.evaluate((group) => {
        const items = Array.from(group.querySelectorAll<HTMLElement>('[data-ui="segmented-item"]'));
        const byTop = new Map<number, number>();
        const clipped: string[] = [];
        for (const item of items) {
          const top = Math.round(item.getBoundingClientRect().top / 4) * 4;
          byTop.set(top, (byTop.get(top) ?? 0) + 1);
          if (item.scrollWidth > item.clientWidth + 1) {
            clipped.push(item.textContent.trim());
          }
        }
        return {
          layout: group.getAttribute('data-layout'),
          rowCounts: Array.from(byTop.values()),
          clipped,
        };
      });
      const symmetric = check.rowCounts.every((c) => c === check.rowCounts[0]);
      expect(
        check.rowCounts.length,
        `Mine filter rows at ${String(vp.width)}px: ${JSON.stringify(check)}`,
      ).toBeLessThanOrEqual(2);
      expect(
        symmetric,
        `Mine filter uneven rows at ${String(vp.width)}px: ${JSON.stringify(check.rowCounts)}`,
      ).toBe(true);
      expect(check.clipped, `Mine filter clipped at ${String(vp.width)}px`).toEqual([]);
    }
  });
});
