import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from './support/test';
import { scrollToBottom, setTextScale, settle, startSession } from './visual/support/capture';
import { IDS } from './visual/support/profile';

/**
 * NAV-B (`docs/qa/NAV-1.md` §5 P3, P6, P7): Back goes where the user came from.
 *
 * - P3: the header back link goes to the previous in-app page and names it ("Back to <page>"), keeps the History
 *   filters, puts the scroll position and focus back, and falls back to the page's fixed parent on a cold deep link
 *   (never leaving the app).
 * - P7: the workout logger's back control minimizes the workout and names its origin; the tab bar stays and is inert
 *   while the number pad is open.
 * - P6: /check-in opened from Today sits under Today, /targets opened from Progress sits under Progress (phone).
 *
 * Runs on desktop-chromium and iphone-webkit (one project per command; AGENTS.md "Server CPU rules").
 */

test.describe.configure({ timeout: 120_000 });

const HISTORY_ROW = 'main a[data-ui="card"][href^="/train/workout/"]';
const FILTERED_HISTORY = `/train/history?program=${IDS.program}`;

function isPhone(info: TestInfo): boolean {
  return info.project.name === 'iphone-webkit';
}

/** The header back link (the first link in `main` whose accessible name starts with "Back to"). */
function backLink(page: Page, name: string | RegExp): Locator {
  return page.getByRole('main').getByRole('link', { name }).first();
}

function tabBar(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Bottom navigation' });
}

async function expectCurrent(
  nav: Locator,
  label: string,
  others: readonly string[],
): Promise<void> {
  await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  for (const other of others) {
    await expect(nav.getByRole('link', { name: other, exact: true })).not.toHaveAttribute(
      'aria-current',
      'page',
    );
  }
}

/** Opens filtered History, shows every row and returns the 45th row (past the first page of 40). */
async function deepHistoryRow(
  page: Page,
): Promise<{ readonly row: Locator; readonly href: string }> {
  await page.goto(FILTERED_HISTORY);
  await settle(page);
  await page.getByRole('button', { name: /^Show more/ }).click();
  await expect(page.locator(HISTORY_ROW)).toHaveCount(48);
  const row = page.locator(HISTORY_ROW).nth(44);
  const href = (await row.getAttribute('href')) ?? '';
  const id = /\/train\/workout\/([^?]+)/.exec(href)?.[1] ?? '';
  expect(id).not.toBe('');
  return { row, href: id };
}

/**
 * Opens the past workout behind a History row: a tap on the phone; on the desktop a click selects the row (the
 * preview pane) and "Edit workout" opens it.
 */
async function openFromHistory(
  page: Page,
  info: TestInfo,
  row: Locator,
  id: string,
): Promise<void> {
  await row.scrollIntoViewIfNeeded();
  await row.click();
  if (!isPhone(info)) {
    await expect(page).toHaveURL(/selected=/);
    // Focus and Enter where the link is drawn: Playwright's click would first scroll the sticky preview's link
    // "into view", which moves the window back to the top of the list, unlike a real click.
    const edit = page.getByRole('link', { name: 'Edit workout' });
    await expect(edit).toBeInViewport();
    await edit.focus();
    await page.keyboard.press('Enter');
  }
  await expect(page).toHaveURL(new RegExp(`/train/workout/${id}`));
  await settle(page);
}

test.describe('NAV-B back goes where you came from', () => {
  test('[NAV-B P3] a past workout opened from the Train hub goes back to the hub in one tap', async ({
    page,
  }) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    await page.goto('/train');
    await settle(page);
    await page.locator(`main a[href^="/train/workout/${IDS.lastWorkout}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${IDS.lastWorkout}`));
    await settle(page);
    const back = backLink(page, 'Back to Train');
    await expect(back).toBeVisible();
    await expect(back).toContainText('Train');
    await back.click();
    await expect(page).toHaveURL(/\/train$/);
  });

  test('[NAV-B P3] filtered History keeps the filters, the row past 40 and the focus after Back', async ({
    page,
  }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    const { row, href: id } = await deepHistoryRow(page);
    await openFromHistory(page, testInfo, row, id);
    await backLink(page, /^Back to History/).click();
    await expect(page).toHaveURL(new RegExp(`/train/history\\?.*program=${IDS.program}`));
    if (isPhone(testInfo)) {
      const again = page.locator(`main a[href^="/train/workout/${id}"]`).first();
      await expect(again).toBeFocused({ timeout: 10_000 });
      await expect(again).toBeInViewport();
    } else {
      await expect(page).toHaveURL(new RegExp(`selected=${id}`));
      await expect(page.locator(`main a[href^="/train/workout/${id}"]`).first()).toBeInViewport({
        timeout: 10_000,
      });
      await expect(page.getByRole('link', { name: 'Edit workout' })).toBeFocused({
        timeout: 10_000,
      });
    }
  });

  test('[NAV-B P7] the logger opened from Today minimizes back to Today and keeps the workout in the bar', async ({
    page,
  }, testInfo) => {
    await startSession(page, { profile: 'active', theme: 'light' });
    await page.goto('/today');
    await settle(page);
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Resume workout' })
      .or(page.getByRole('main').getByRole('button', { name: 'Resume workout' }))
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${IDS.activeWorkout}`));
    await settle(page);
    if (isPhone(testInfo)) await expect(tabBar(page)).toBeVisible();
    const minimize = backLink(page, 'Minimize workout, back to Today');
    await expect(minimize).toBeVisible();
    await expect(minimize).toContainText('Today');
    await minimize.click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(
      page.getByRole('complementary', { name: 'Active session controls' }),
    ).toContainText('Upper A');
  });

  test('[NAV-B P3] an exercise opened from the logger goes back to the logger', async ({
    page,
  }) => {
    await startSession(page, { profile: 'active', theme: 'light' });
    const logger = `/train/workout/${IDS.activeWorkout}`;
    await page.goto(logger);
    await settle(page);
    const region = page.getByRole('region', { name: /^Barbell Bench Press/ }).first();
    await region
      .getByRole('button', { name: /options$/ })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'History' }).click();
    const sheet = page.getByRole('dialog', { name: /history$/ });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('link', { name: 'Exercise info' }).click();
    await expect(page).toHaveURL(/\/train\/exercises\//);
    await settle(page);
    const back = backLink(page, 'Back to Upper A');
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(new RegExp(`${logger}$`));
  });

  test('[NAV-B P3] a cold deep link uses the fixed parent and a checked "from"', async ({
    page,
  }) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    const workout = `/train/workout/${IDS.lastWorkout}`;
    const origin = new URL(page.url()).origin;

    await page.goto(workout);
    await settle(page);
    const back = backLink(page, 'Back to History');
    await expect(back).toHaveAttribute('href', '/train/history');

    const filtered = `/train/history?program=${IDS.program}`;
    await page.goto(`${workout}?from=${encodeURIComponent(filtered)}`);
    await settle(page);
    await expect(backLink(page, 'Back to History')).toHaveAttribute('href', filtered);

    for (const bad of [
      'https://example.com/train/history',
      '//example.com/train/history',
      '/train/exercises',
    ]) {
      await page.goto(`${workout}?from=${encodeURIComponent(bad)}`);
      await settle(page);
      await expect(backLink(page, 'Back to History')).toHaveAttribute('href', '/train/history');
    }
    await backLink(page, 'Back to History').click();
    await expect(page).toHaveURL(`${origin}/train/history`);
  });

  test('[NAV-B P3] browser Back and Forward keep the back label right', async ({ page }) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    await page.goto('/train');
    await settle(page);
    await page.locator(`main a[href^="/train/workout/${IDS.lastWorkout}"]`).first().click();
    await settle(page);
    await expect(backLink(page, 'Back to Train')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/train$/);
    await settle(page);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${IDS.lastWorkout}`));
    await settle(page);
    const back = backLink(page, 'Back to Train');
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(/\/train$/);

    // History opened from the hub names the hub, also after Back and Forward.
    await page
      .getByRole('main')
      .getByRole('link', { name: 'See all', exact: true })
      .and(page.locator('a[href="/train/history"]'))
      .click();
    await expect(page).toHaveURL(/\/train\/history/);
    await settle(page);
    await page.goBack();
    await settle(page);
    await page.goForward();
    await settle(page);
    const historyBack = backLink(page, 'Back to Train');
    await expect(historyBack).toBeVisible();
    await expect(historyBack).toContainText('Train');
  });

  test('[NAV-B P3] deleting a past workout opened from filtered History keeps the filters', async ({
    page,
  }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    const { row, href: id } = await deepHistoryRow(page);
    await openFromHistory(page, testInfo, row, id);
    await page.getByRole('main').getByRole('button', { name: 'Delete workout' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete workout' }).click();
    await expect(page).toHaveURL(new RegExp(`/train/history\\?.*program=${IDS.program}`));
  });

  test('[NAV-B P7] the tab bar is inert while the number pad is open', async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo), 'The docked number pad is the touch input (coarse pointer).');
    await startSession(page, { profile: 'active', theme: 'light' });
    await page.goto(`/train/workout/${IDS.activeWorkout}`);
    await settle(page);
    const nav = tabBar(page);
    await expect(nav).toBeVisible();
    await expect.poll(() => nav.evaluate((el) => (el as HTMLElement).inert)).toBe(false);

    const row = page.getByRole('region', { name: 'Barbell Bent-Over Row' });
    await row
      .getByRole('button', { name: /weight in/i })
      .first()
      .click();
    const pad = page.getByRole('group', { name: 'Set value keypad' });
    await expect(pad).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => nav.evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    const focused = await nav.getByRole('link', { name: 'Food', exact: true }).evaluate((el) => {
      (el as HTMLElement).focus();
      return document.activeElement === el;
    });
    expect(focused).toBe(false);

    await page.keyboard.press('Escape');
    await expect(pad).toBeHidden();
    await expect.poll(() => nav.evaluate((el) => (el as HTMLElement).inert)).toBe(false);
  });

  test('[NAV-B P6] check-in from Today and Targets from Progress keep their tab highlighted', async ({
    page,
  }, testInfo) => {
    if (!isPhone(testInfo)) await page.setViewportSize({ width: 390, height: 844 });
    await startSession(page, { profile: 'seeded', theme: 'light' });
    const nav = tabBar(page);

    await page.goto('/today');
    await settle(page);
    await page.getByRole('button', { name: 'Review' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    await settle(page);
    await expectCurrent(nav, 'Today', ['More']);

    await page.goto('/progress');
    await settle(page);
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Targets', exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/targets/);
    await settle(page);
    await expectCurrent(nav, 'Progress', ['More']);

    // A reload keeps the tab's stack, so Targets stays under Progress.
    await page.reload();
    await settle(page);
    await expectCurrent(nav, 'Progress', ['More']);

    // Nothing kept for this entry (opened from outside the app): today's mapping, Targets under More. Going to
    // the same URL would replace the entry like a reload, so another page loads first.
    await page.goto('/today');
    await settle(page);
    await page.goto('/targets');
    await settle(page);
    await expectCurrent(nav, 'More', ['Progress']);
  });

  test('[NAV-B P6] desktop sidebar: check-in from Today highlights Today, Targets keeps its item', async ({
    page,
  }, testInfo) => {
    test.skip(isPhone(testInfo), 'The sidebar is the desktop navigation.');
    await startSession(page, { profile: 'seeded', theme: 'light' });
    const primary = page.getByRole('navigation', { name: 'Primary navigation' });
    const secondary = page.getByRole('navigation', { name: 'Secondary navigation' });

    await page.goto('/today');
    await settle(page);
    await page.getByRole('button', { name: 'Review' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    await settle(page);
    await expectCurrent(primary, 'Today', ['Progress']);

    await page.goto('/progress');
    await settle(page);
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Targets', exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/targets/);
    await settle(page);
    await expectCurrent(secondary, 'Targets', []);
    await expect(primary.getByRole('link', { name: 'Progress', exact: true })).not.toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('[NAV-B P3 P7] the back label and the minimize control fit at 320x568 with 200% text', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await startSession(page, { profile: 'active', theme: 'light' });

    const fits = async (control: Locator, label: string) => {
      await expect(control).toBeVisible();
      await expect(control).toContainText(label);
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      if (box === null) return;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const cut = await control.evaluate((el) =>
        Array.from(el.querySelectorAll('span'))
          .filter((span) => span.scrollWidth > span.clientWidth + 1)
          .map((span) => `${String(span.scrollWidth)}>${String(span.clientWidth)}`),
      );
      expect(cut, `${label} is cut off`).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    };

    await page.goto('/today');
    await settle(page);
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Resume workout' })
      .or(page.getByRole('main').getByRole('button', { name: 'Resume workout' }))
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${IDS.activeWorkout}`));
    await settle(page);
    await setTextScale(page, 2);
    await fits(backLink(page, 'Minimize workout, back to Today'), 'Today');

    await page.goto('/train');
    await settle(page);
    await page
      .getByRole('main')
      .getByRole('link', { name: /See all/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/train\/history/);
    await settle(page);
    await setTextScale(page, 2);
    await fits(backLink(page, 'Back to Train'), 'Train');
  });

  test('[NAV-B M-1] scrolling or focusing a field cancels a restore that is still waiting', async ({
    page,
  }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    await page.goto(FILTERED_HISTORY);
    await settle(page);
    await page.getByRole('button', { name: /^Show more/ }).click();
    await expect(page.locator(HISTORY_ROW)).toHaveCount(48);
    // The last row, from the bottom of the list: once it is deleted the list is shorter than the saved position, so
    // the restore waits for its 3 s deadline.
    await scrollToBottom(page);
    const last = page.locator(HISTORY_ROW).nth(47);
    const id = /\/train\/workout\/([^?]+)/.exec((await last.getAttribute('href')) ?? '')?.[1] ?? '';
    expect(id).not.toBe('');
    await openFromHistory(page, testInfo, last, id);
    await page.getByRole('main').getByRole('button', { name: 'Delete workout' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete workout' }).click();
    await expect(page).toHaveURL(new RegExp(`/train/history\\?.*program=${IDS.program}`));
    // The user moves on at once: focuses the search field and goes to the top.
    const field = page.locator('main input[type="search"]').first();
    await field.focus();
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(3_500);
    await expect(field).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(2);
  });

  test.describe('before the restore code has loaded', () => {
    // The route below has to see the chunk request, so no service worker.
    test.use({ serviceWorkers: 'block' });

    for (const action of ['focusing a field', 'scrolling with the keyboard'] as const) {
      test(`[NAV-RACE] ${action} cancels a restore whose code is still loading`, async ({
        page,
      }, testInfo) => {
        let release = (): void => undefined;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        let requested = false;
        await page.route(/\/assets\/navRestore-[^/]+\.js$/, async (route) => {
          requested = true;
          await held;
          await route.continue();
        });
        await startSession(page, { profile: 'seeded', theme: 'light' });
        const { row, href: id } = await deepHistoryRow(page);
        await openFromHistory(page, testInfo, row, id);
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`/train/history\\?.*program=${IDS.program}`));
        await expect.poll(() => requested).toBe(true);
        await expect(page.locator(HISTORY_ROW)).toHaveCount(48);
        // The page is drawn and two frames old (focus is watched from then on).
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => {
                    resolve();
                  }),
                ),
              );
            }),
        );
        const field = page.locator('main input[type="search"]').first();
        if (action === 'focusing a field') {
          await field.focus();
        } else {
          await page.keyboard.press('Home');
        }
        await page.evaluate(() => {
          window.scrollTo(0, 0);
        });
        const loaded = page.waitForResponse(/\/assets\/navRestore-/);
        release();
        await (await loaded).finished();
        // Longer than the restore's 3 s deadline: a restore that was not cancelled has run by now.
        await page.waitForTimeout(3_500);
        expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(2);
        if (action === 'focusing a field') await expect(field).toBeFocused();
      });
    }
  });

  test('[NAV-B m-1] a plain reload keeps the scroll position', async ({ page }) => {
    // Real clock: Playwright's fake clock replaces `performance`, so the page could not see that it was reloaded.
    await startSession(page, { profile: 'seeded', theme: 'light', realClock: true });
    await page.goto('/train/history');
    await settle(page);
    await page.evaluate(() => {
      window.scrollTo(0, 1200);
    });
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(1200);
    await page.reload();
    await settle(page);
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1198);
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBeLessThanOrEqual(1202);
  });

  test('[NAV-B m-3] Back from one workout to another with the pad open closes the pad and frees the tab bar', async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo), 'The docked number pad is the touch input (coarse pointer).');
    await startSession(page, { profile: 'active', theme: 'light' });
    await page.goto(`/train/workout/${IDS.lastWorkout}`);
    await settle(page);
    await page
      .getByRole('region', { name: 'Active workout and rest timer' })
      .getByRole('button', { name: 'Resume' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${IDS.activeWorkout}`));
    await settle(page);
    await page
      .getByRole('region', { name: 'Barbell Bent-Over Row' })
      .getByRole('button', { name: /weight in/i })
      .first()
      .click();
    const pad = page.getByRole('group', { name: 'Set value keypad' });
    await expect(pad).toBeVisible({ timeout: 10_000 });
    const nav = tabBar(page);
    await expect.poll(() => nav.evaluate((el) => (el as HTMLElement).inert)).toBe(true);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${IDS.lastWorkout}`));
    await settle(page);
    await expect(pad).toBeHidden();
    await expect.poll(() => nav.evaluate((el) => (el as HTMLElement).inert)).toBe(false);
    await expect(nav.getByRole('link', { name: 'Food', exact: true })).toBeVisible();
  });

  test('[Q4-BUG-1] a missing workout has one h1 and a way back', async ({ page }) => {
    await startSession(page, { profile: 'seeded', theme: 'light' });
    await page.goto('/train/workout/00000000-0000-4000-8000-00000000ffff');
    await expect(page.getByRole('heading', { level: 1, name: 'Workout not found' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('h1')).toHaveCount(1);
    const back = page.getByRole('main').getByRole('link', { name: 'Back to Train' });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(/\/train$/);
  });

  test('[NAV-B F3] a library editor opened from Today goes back to Today; a cold load keeps its list', async ({
    page,
  }, testInfo) => {
    // The editor's header back link is the phone's (the desktop has the sidebar).
    if (!isPhone(testInfo)) await page.setViewportSize({ width: 390, height: 844 });
    await startSession(page, { profile: 'seeded', theme: 'light' });
    await page.goto('/today');
    await settle(page);
    await page.keyboard.press('Control+k');
    await page.getByLabel('Search commands and actions').fill('New custom food');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/food\/library\/foods\/new/);
    const back = backLink(page, 'Back to Today');
    await expect(back).toBeVisible({ timeout: 30_000 });
    await expect(back).toContainText('Today');
    await expect(back).toHaveAttribute('data-back-source', 'stack');
    await back.click();
    await expect(page).toHaveURL(/\/today$/);

    await page.goto('/food/library/foods/new');
    const cold = backLink(page, 'Back to Custom foods');
    await expect(cold).toBeVisible({ timeout: 30_000 });
    await expect(cold).toContainText('Custom foods');
    await expect(cold).toHaveAttribute('data-back-source', 'fallback');
    await cold.click();
    await expect(page).toHaveURL(/\/food\/library\/foods$/);
  });

  for (const size of ['390x844', '320x568 with 200% text'] as const) {
    test(`[K84] Create exercise clears the workout bar as soon as the bar shows, ${size}`, async ({
      page,
    }, info) => {
      test.skip(!isPhone(info), 'the workout bar floats above the phone tab bar');
      if (size !== '390x844') {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.addInitScript(() => {
          // WebKit runs init scripts before the root element exists, so apply again once the document is parsed.
          const apply = () => {
            const root = document.documentElement as HTMLElement | null;
            if (root) root.style.fontSize = '200%';
          };
          apply();
          document.addEventListener('DOMContentLoaded', apply);
        });
      }
      await startSession(page, { profile: 'active', theme: 'light' });
      await page.goto('/train/exercises/new');
      await expect(page.getByRole('button', { name: 'Create exercise' })).toBeVisible({
        timeout: 30_000,
      });
      // The reader is at the bottom of the editor before the bar has drawn (the first WebKit visit in K84).
      await scrollToBottom(page);
      await expect(page.locator('aside[aria-label="Active session controls"]')).toBeVisible();
      const gap = () =>
        page.evaluate(() => {
          const create = Array.from(document.querySelectorAll('main button')).find(
            (button) => button.textContent.trim() === 'Create exercise',
          );
          const bar = document.querySelector('aside[aria-label="Active session controls"]');
          if (!create || !bar) return Number.NaN;
          return bar.getBoundingClientRect().top - create.getBoundingClientRect().bottom;
        });
      expect(
        await gap(),
        'Create is above the bar the moment the bar shows',
      ).toBeGreaterThanOrEqual(0);
      await scrollToBottom(page);
      const settled = await gap();
      expect(settled, 'Create is above the bar at full scroll').toBeGreaterThanOrEqual(0);
      // The editor's own space under Create is in rem (28 px, 56 px at 200% text); the room above the bar is 8 px.
      // Before the fix the band was 16 px wider (52 px at 390x844).
      const band = size === '390x844' ? 44 : 72;
      expect(settled, 'no wide empty band above the bar').toBeLessThanOrEqual(band);
    });
  }
});
