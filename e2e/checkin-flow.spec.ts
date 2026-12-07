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
});
