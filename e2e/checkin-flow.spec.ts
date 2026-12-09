import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  deficitUser,
  liveRows,
  readTable,
  readyUser,
  shot,
  todayWeekday,
  warmUpUser,
} from './fixtures/checkin/data';

/** The toast region, so the polite live-region copy of the same text is not matched twice. */
function toast(page: Page) {
  return page.getByRole('region', { name: 'Notifications' });
}

/** The energy figure of a table cell: `2,625 kcal` → 2625. */
function kcalOf(text: string | null): number {
  return Number((text ?? '').replace(/[^\d]/g, ''));
}

async function runCommand(page: Page, query: string): Promise<void> {
  await page.keyboard.press('Control+k');
  const search = page.getByLabel('Search commands and actions');
  await expect(search).toBeVisible();
  await search.fill(query);
  await page.keyboard.press('Enter');
}

async function openCheckIn(page: Page): Promise<void> {
  await page.goto('/check-in');
  await expect(page.getByRole('heading', { level: 1, name: 'Weekly check-in' })).toBeVisible();
}

test.describe('weekly check-in flow (TG-2, TG-3, TG-7)', () => {
  test('[TG-2] explains the warm-up while the expenditure estimate is still forming, with no Accept', async ({
    page,
  }) => {
    await seedRecords(page, warmUpUser());
    await openCheckIn(page);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Adaptive expenditure is warming up' }),
    ).toBeVisible();
    await expect(page.getByText(/^Days elapsed: \d+ \/ 14 · Weigh-ins: \d+ \/ 8/)).toBeVisible();
    await expect(
      page.getByText('Your starting formula targets stay active meanwhile.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accept' })).toBeHidden();
    await expectNoAxeViolations(page);
    await shot(page, 'warm-up');
  });

  for (const width of [390, 320]) {
    test(`[TG-2] the warm-up title wraps instead of truncating at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await seedRecords(page, warmUpUser());
      await openCheckIn(page);
      const heading = page.getByRole('heading', {
        level: 2,
        name: 'Adaptive expenditure is warming up',
      });
      await expect(heading).toBeVisible();
      const fits = await heading.evaluate((node) => ({
        clipped: node.scrollWidth > node.clientWidth,
        ellipsis: getComputedStyle(node).textOverflow === 'ellipsis',
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }));
      expect(fits).toEqual({ clipped: false, ellipsis: false, overflowX: false });
      await expectNoAxeViolations(page);
      if (width === 390) await shot(page, 'warm-up-390');
    });
  }

  test('[TG-2] the ready state shows what changed, the effective date and the rule behind it', async ({
    page,
  }) => {
    await seedRecords(page, readyUser());
    await openCheckIn(page);
    await expect(page.getByRole('heading', { level: 2, name: "This week's inputs" })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Proposed targets' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'What changed' })).toBeVisible();
    await expect(page.getByText(/^Effective from today \(/)).toBeVisible();
    await expect(page.getByText('Past days keep earlier targets.')).toBeVisible();
    await expect(page.getByText(/\d of 7 complete days/)).toBeVisible();
    const table = page.getByRole('table');
    for (const header of ['Metric', 'Current', 'Proposed', 'Change']) {
      await expect(table.getByRole('columnheader', { name: header })).toBeVisible();
    }
    await expect(table.getByRole('row')).toHaveCount(6);
    const energy = table.getByRole('row', { name: /^Energy/ });
    await expect(energy).toContainText('2,500 kcal');
    await expect(page.getByRole('button', { name: 'Accept' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Keep current' })).toBeEnabled();

    await page.getByRole('button', { name: 'Why this number?' }).click();
    await expect(page.getByText(/Rule version/i)).toBeVisible();
    await expect(page.getByText(/Changes are limited to/)).toBeVisible();
    await shot(page, 'ready');
  });

  test('[TG-3] Accept from the Today card writes one check-in, returns to Today with Undo and focuses its heading', async ({
    page,
  }) => {
    await seedRecords(page, readyUser());
    await page.goto('/today');
    await expect(page.getByText('Your weekly check-in is ready')).toBeVisible();
    await shot(page, 'today-card');
    await page.getByRole('button', { name: 'Review' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Weekly check-in' })).toBeVisible();

    const proposed = kcalOf(
      await page
        .getByRole('table')
        .getByRole('row', { name: /^Energy/ })
        .getByRole('cell')
        .nth(1)
        .textContent(),
    );
    expect(proposed).toBeGreaterThan(0);
    expect(proposed).not.toBe(2500);

    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(
      toast(page).getByText(/^Targets updated to .* kcal starting today$/),
    ).toBeVisible();
    await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await shot(page, 'accepted');

    const rows = await liveRows(page, 'checkIns');
    expect(rows).toHaveLength(2);
    const accepted = rows.find((row) => row.kind === 'adaptive');
    expect(accepted).toBeDefined();
    expect((accepted?.targets as { energyKcal: number }).energyKcal).toBe(proposed);
    await expect(page.getByText('Your weekly check-in is ready')).toBeHidden();

    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await liveRows(page, 'checkIns')).length).toBe(1);
  });

  test('[TG-3] Keep current records the decision with the earlier targets', async ({ page }) => {
    await seedRecords(page, readyUser());
    await openCheckIn(page);
    await page.getByRole('button', { name: 'Keep current' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(toast(page).getByText('Kept your current targets')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    const rows = await liveRows(page, 'checkIns');
    expect(rows).toHaveLength(2);
    const kept = rows.find((row) => row.kind !== 'initial');
    expect((kept?.targets as { energyKcal: number }).energyKcal).toBe(2500);
    expect((kept?.inputs as { decision?: string }).decision).toBe('keepCurrent');
  });

  test('[TG-3] after a check-in the page shows the last one, the next date and Undo', async ({
    page,
  }) => {
    await seedRecords(page, readyUser({ targets: { checkInWeekday: (todayWeekday() + 3) % 7 } }));
    await openCheckIn(page);
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await openCheckIn(page);
    await expect(page.getByText(/^Last check-in: .* \(Accepted · [\d,]+ kcal\)$/)).toBeVisible();
    await expect(page.getByText(/^Next check-in: /)).toBeVisible();
    await shot(page, 'checked-in');
    await page.getByRole('button', { name: 'Undo last check-in' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Undo last check-in' }).click();
    await expect.poll(async () => (await liveRows(page, 'checkIns')).length).toBe(1);
    await expect(dialog).toBeHidden();
    // K33: a confirm that closes its dialog must not leave an orphaned role=img node behind.
    await expectNoAxeViolations(page);
  });

  test('[TG-3] the palette cannot record a second check-in on the already-checked-in screen', async ({
    page,
  }) => {
    await seedRecords(page, readyUser({ targets: { checkInWeekday: (todayWeekday() + 3) % 7 } }));
    await openCheckIn(page);
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await openCheckIn(page);
    await expect(page.getByText(/^Last check-in: /)).toBeVisible();
    expect(await liveRows(page, 'checkIns')).toHaveLength(2);

    for (const command of ['Accept check-in', 'Keep current targets']) {
      await runCommand(page, command);
      await expect(page.getByRole('status').filter({ hasText: /already checked in/ })).toHaveText(
        "You've already checked in this week.",
      );
      await expect(page).toHaveURL(/\/check-in$/);
      await page.waitForTimeout(300);
      expect(await liveRows(page, 'checkIns')).toHaveLength(2);
    }
  });

  test('[TG-7] after 12 weeks in a deficit a maintenance break is offered, and Switch to maintain changes the goal', async ({
    page,
  }) => {
    await seedRecords(page, deficitUser());
    await openCheckIn(page);
    await expect(page.getByRole('heading', { name: 'Maintenance break' })).toBeVisible();
    await expect(page.getByText(/^12 weeks in a deficit/)).toBeVisible();
    await expectNoAxeViolations(page);
    await shot(page, 'maintenance-break');
    await page.getByRole('button', { name: 'Switch to maintain' }).click();
    await expect(toast(page).getByText('Switched to Maintain')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'targets'))[0]?.goal).toBe('maintain');
    // K33: the card unmounts after the switch; no orphaned role=img node may remain.
    await expectNoAxeViolations(page);
    const goalChanges = (await liveRows(page, 'checkIns')).filter(
      (row) => row.kind === 'goalChange',
    );
    expect(goalChanges).toHaveLength(1);
  });

  test('[TG-7] Continue current goal hides the break for this visit and writes nothing', async ({
    page,
  }) => {
    await seedRecords(page, deficitUser());
    await openCheckIn(page);
    await expect(page.getByRole('heading', { name: 'Maintenance break' })).toBeVisible();
    const before = (await liveRows(page, 'checkIns')).length;
    await page.getByRole('button', { name: 'Continue current goal' }).click();
    await expect(page.getByRole('heading', { name: 'Maintenance break' })).toBeHidden();
    expect((await liveRows(page, 'checkIns')).length).toBe(before);
  });

  test('[TG-2] (Q3-4-1) proposed targets columns stay readable inside the card at 320 and 390 px with 200% text', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', '200%-text reflow guard runs on desktop-chromium');
    test.slow();
    await seedRecords(page, readyUser());
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await openCheckIn(page);
      const table = page.getByRole('table');
      await expect(table).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const metrics = await page.evaluate(() => {
        const tbl = document.querySelector('table');
        const card = tbl?.closest('[data-ui="card"]');
        if (!tbl || !card) return null;
        const cardRect = card.getBoundingClientRect();
        const cells = Array.from(tbl.querySelectorAll('tbody td')).map((cell) => {
          const rect = cell.getBoundingClientRect();
          return {
            text: cell.textContent.trim(),
            right: Math.round(rect.right),
            width: Math.round(rect.width),
            clipped: cell.scrollWidth > cell.clientWidth + 1,
          };
        });
        return {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          cardRight: Math.round(cardRect.right),
          maxCellRight: Math.max(...cells.map((c) => c.right)),
          clippedCells: cells.filter((c) => c.clipped || c.right > Math.round(cardRect.right) + 1),
        };
      });
      expect(metrics).not.toBeNull();
      expect(
        metrics?.clippedCells,
        `Proposed targets clipped at ${String(width)}px 200% text: ${JSON.stringify(metrics)}`,
      ).toEqual([]);
      expect(metrics?.scrollWidth).toBeLessThanOrEqual(metrics?.clientWidth ?? width);
    }
  });

  test('[TG-2] (Q3-4-16) mobile check-in has a 44x44 Back link to Today', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, readyUser());
    await openCheckIn(page);
    const back = page.locator('main header').getByRole('link', { name: /Back to Today/i });
    await expect(back).toBeVisible();
    const box = await back.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL(/\/today$/);
  });
});
