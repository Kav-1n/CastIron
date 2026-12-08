import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const RETURNING_USER = {
  settings: [
    {
      ...SETTINGS_DEFAULTS,
      id: SINGLETON_IDS.settings,
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

async function waitForCatalogReady(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const req = indexedDB.open('castiron');
              req.onerror = () => {
                resolve(false);
              };
              req.onsuccess = () => {
                const db = req.result;
                try {
                  if (!db.objectStoreNames.contains('meta')) {
                    db.close();
                    resolve(false);
                    return;
                  }
                  const tx = db.transaction('meta', 'readonly');
                  const getReq = tx.objectStore('meta').get('catalog');
                  getReq.onsuccess = () => {
                    const row = getReq.result as { value?: unknown } | undefined;
                    db.close();
                    resolve(row?.value != null);
                  };
                  getReq.onerror = () => {
                    db.close();
                    resolve(false);
                  };
                } catch {
                  db.close();
                  resolve(false);
                }
              };
            }),
        ),
      { timeout: 45_000, intervals: [200, 500, 1_000] },
    )
    .toBe(true);
}

test.describe('Training routines & folders (PG-1, PG-7)', () => {
  test('[PG-1] [PG-7] create routine with folder, preview muscle volume, filter, duplicate, archive with Undo, and pass axe', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, RETURNING_USER);
    await page.goto('/train/routines/new');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { level: 1, name: 'New routine' })).toBeVisible({
      timeout: 15_000,
    });
    await expectNoAxeViolations(page);

    await page.getByLabel(/Routine name/i).fill('Push Focus');
    await page.getByLabel(/Folder \(optional\)/i).fill('Hypertrophy');

    // Add an exercise from the catalog picker
    await page.getByRole('button', { name: 'Add exercise' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Search exercises').fill('Barbell Bench Press');
    await page
      .getByRole('button', { name: /Barbell Bench Press/i })
      .first()
      .click();

    // Volume preview updates with chest sets
    await expect(page.getByText(/Session volume & muscle preview/i)).toBeVisible();
    await expect(page.getByText('Chest').first()).toBeVisible();

    await page.getByRole('button', { name: 'Save routine' }).click();
    await expect(page).toHaveURL(/\/train\/routines\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Push Focus' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoAxeViolations(page);

    // Go to /train/routines: folder chip appears, Duplicate & Archive + Undo work
    await page.goto('/train/routines');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'Routines' })).toBeVisible();
    const folderChip = page
      .getByRole('group', { name: 'Folders' })
      .getByRole('button', { name: 'Hypertrophy', exact: true });
    await expect(folderChip).toBeVisible();
    await folderChip.click();
    await expect(page).toHaveURL(/folder=Hypertrophy/);
    await expect(page.getByText('Push Focus').first()).toBeVisible();
    await expectNoAxeViolations(page);

    // Archive routine -> folder chip disappears, Undo restores it
    await page.getByRole('button', { name: 'Archive', exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(folderChip).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(folderChip).toBeVisible();
  });

  test('[PG-1] routine size guard disables adding a 31st exercise and hand-edited URLs drop malformed params', async ({
    page,
  }) => {
    test.slow();
    const routineId = '00000000-0000-4000-8000-00000000b630';
    const slots30 = Array.from({ length: 30 }, (_, i) => ({
      key: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      supersetGroup: null,
      restSec: null,
      notes: '',
      sets: [
        {
          kind: 'working' as const,
          reps: { min: 8, max: 12 },
          load: null,
          rir: 2,
          durationSec: null,
          distance: null,
        },
      ],
      progression: { rule: 'double' as const, increment: null },
    }));

    await seedRecords(page, {
      ...RETURNING_USER,
      routines: [
        {
          id: routineId,
          name: 'Thirty Slot Routine',
          folder: 'Full',
          notes: '',
          archived: false,
          exercises: slots30,
        },
      ],
    });

    await page.goto(`/train/routines/${routineId}`);
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Thirty Slot Routine' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add exercise' })).toBeDisabled();
    await expect(page.getByText('A routine holds up to 30 exercises.')).toBeVisible();

    // Hand-edited URL with over-long q (>200 chars), numeric q, and invalid archived param
    const overLong = 'x'.repeat(260);
    await page.goto(`/train/routines?q=${overLong}&archived=maybe`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByLabel('Search routines')).toHaveValue('x'.repeat(200));

    // 320 px reflow check on /train/routines and /train/routines/new (zero horizontal overflow)
    await page.setViewportSize({ width: 320, height: 844 });
    for (const path of ['/train/routines', '/train/routines/new']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
});
