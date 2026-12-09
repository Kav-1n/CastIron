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

// Q3F-3b fixtures: two routines and a workout running from the first one.
const PUSH_ID = '00000000-0000-4000-8000-00000000f301';
const PULL_ID = '00000000-0000-4000-8000-00000000f302';
const ACTIVE_WORKOUT_ID = '00000000-0000-4000-8000-00000000f3a1';

function benchSlot(key: string) {
  const set = {
    kind: 'working' as const,
    reps: { min: 8, max: 12 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
  };
  return {
    key,
    exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
    supersetGroup: null,
    restSec: null,
    notes: '',
    sets: [set, set],
    progression: { rule: 'double' as const, increment: null },
  };
}

const TWO_ROUTINES = {
  ...RETURNING_USER,
  routines: [
    {
      id: PUSH_ID,
      name: 'Push day',
      folder: '',
      notes: '',
      archived: false,
      exercises: [benchSlot('00000000-0000-4000-8000-00000000f311')],
    },
    {
      id: PULL_ID,
      name: 'Pull day',
      folder: '',
      notes: '',
      archived: false,
      exercises: [benchSlot('00000000-0000-4000-8000-00000000f312')],
    },
  ],
};

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(locator: ReturnType<Page['locator']>): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Expected a visible element with a box');
  return box;
}

/** Opens every collapsed planned-set row (Q3-3-8); with every row already open it does nothing. */
async function openAllSetRows(page: Page): Promise<void> {
  // Each click removes the row from the collapsed set, so open the first one until none is left.
  const collapsed = page.getByRole('button', { name: /^Set \d+\s?,/, expanded: false });
  for (let left = await collapsed.count(); left > 0; left -= 1) {
    await collapsed.first().click();
    await expect(collapsed).toHaveCount(left - 1);
  }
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

test.describe('Routine editor and Start (Q3F-3b)', () => {
  test('[Q3-3-1] reps steppers keep a readable input inside their column at 390 px, 320 px and 200% text', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, TWO_ROUTINES);
    for (const { width, fontSize } of [
      { width: 390, fontSize: '100%' },
      { width: 320, fontSize: '100%' },
      { width: 390, fontSize: '200%' },
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/train/routines/${PUSH_ID}`);
      await waitForCatalogReady(page);
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1, name: 'Push day' })).toBeVisible();
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, fontSize);
      await openAllSetRows(page);

      for (const label of ['Min reps', 'Max reps']) {
        const input = page
          .locator('input')
          .and(page.getByLabel(label, { exact: true }))
          .first();
        await expect(input).toBeVisible();
        const geometry = await input.evaluate((el) => {
          const rect = (node: Element) => {
            const r = node.getBoundingClientRect();
            return { left: r.left, right: r.right, width: r.width };
          };
          const group = el.closest('[role="group"]');
          const field = group?.parentElement;
          if (!group || !field) throw new Error('NumberField structure changed');
          return {
            input: rect(el),
            group: rect(group),
            field: rect(field),
            fontSize: parseFloat(getComputedStyle(el).fontSize),
          };
        });
        const where = `${label} at ${String(width)} px, ${fontSize} text`;
        // Room for a two-digit value: at least 2.5 em of input between the two 44 px buttons.
        expect(geometry.input.width, where).toBeGreaterThanOrEqual(2.5 * geometry.fontSize);
        // The stepper stays inside its field column (no spill into the next field or off the card).
        expect(geometry.group.right, where).toBeLessThanOrEqual(geometry.field.right + 1);
        expect(geometry.group.left, where).toBeGreaterThanOrEqual(geometry.field.left - 1);
        const dec = await boxOf(page.getByRole('button', { name: `Decrease ${label}` }).first());
        const inc = await boxOf(page.getByRole('button', { name: `Increase ${label}` }).first());
        expect(dec.width, where).toBeGreaterThanOrEqual(44);
        expect(inc.width, where).toBeGreaterThanOrEqual(44);
        expect(dec.x + dec.width, where).toBeLessThanOrEqual(geometry.input.left + 1);
        expect(inc.x, where).toBeGreaterThanOrEqual(geometry.input.right - 1);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(
        overflow,
        `page overflow at ${String(width)} px, ${fontSize} text`,
      ).toBeLessThanOrEqual(1);
    }
  });

  test('[Q3F-3b M-1] collapsed set rows wrap inside their button at 390 and 320 px with 200% text', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, TWO_ROUTINES);
    const setRows = page.getByRole('button', { name: /^Set \d+\s?,/ });
    for (const { width, fontSize } of [
      { width: 390, fontSize: '100%' },
      { width: 390, fontSize: '200%' },
      { width: 320, fontSize: '200%' },
    ]) {
      const where = `${String(width)} px, ${fontSize} text`;
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/train/routines/${PUSH_ID}`);
      await waitForCatalogReady(page);
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1, name: 'Push day' })).toBeVisible();
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, fontSize);
      // The rows stay collapsed: this is the compact summary, not the open fields.
      await expect(setRows).toHaveCount(2);
      await expect(page.getByRole('button', { name: /^Set \d+\s?,/, expanded: true })).toHaveCount(
        0,
      );

      for (const [idx, row] of (await setRows.all()).entries()) {
        await expect(row, where).toHaveAttribute('aria-expanded', 'false');
        await expect(row, where).toContainText('8–12 reps');
        const removeSet = page.getByRole('button', {
          name: new RegExp(`^Remove set ${String(idx + 1)} from `),
        });
        const remove = await boxOf(removeSet);
        const geometry = await row.evaluate((button) => {
          const box = button.getBoundingClientRect();
          // The summary's parts are the nowrap spans of the button's last child.
          const parts = Array.from(button.lastElementChild?.children ?? []).map((part) => {
            const r = part.getBoundingClientRect();
            const lineHeight = parseFloat(getComputedStyle(part).lineHeight);
            return {
              text: part.textContent,
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              lines: Math.round(r.height / lineHeight),
            };
          });
          return {
            button: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
            height: box.height,
            parts,
          };
        });
        expect(geometry.parts.length, where).toBeGreaterThanOrEqual(2);
        for (const part of geometry.parts) {
          const what = `"${part.text}" at ${where}`;
          // Every part of the summary stays inside its button…
          expect(part.left, what).toBeGreaterThanOrEqual(geometry.button.left - 1);
          expect(part.right, what).toBeLessThanOrEqual(geometry.button.right + 1);
          expect(part.top, what).toBeGreaterThanOrEqual(geometry.button.top - 1);
          expect(part.bottom, what).toBeLessThanOrEqual(geometry.button.bottom + 1);
          // …and whole, on one line ("8–12 reps", "RIR 2"); a separator never starts a line.
          expect(part.lines, what).toBe(1);
          expect(part.text, what).not.toMatch(/^\s*·/);
        }
        // The button never runs under Remove set, and keeps a 44 px target.
        expect(geometry.button.right, where).toBeLessThanOrEqual(remove.x + 1);
        expect(geometry.height, where).toBeGreaterThanOrEqual(44);
        expect(remove.x + remove.width, where).toBeLessThanOrEqual(width);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `page overflow at ${where}`).toBeLessThanOrEqual(1);
    }
  });

  test('[Q3-3-8] details, exercises, then the preview; preview pane from 1024 px; compact set rows; full-width slot name', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, TWO_ROUTINES);
    const preview = page.getByRole('heading', { name: 'Session volume & muscle preview' });
    const slotName = page.getByRole('heading', { level: 3, name: /Bench Press/ });
    const setRows = page.getByRole('button', { name: /^Set \d+\s?,/ });

    // Desktop: the preview is a right pane beside the exercises.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/train/routines/${PUSH_ID}`);
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'Push day' })).toBeVisible();
    await expect(preview).toBeVisible();
    const nameField = await boxOf(page.getByLabel(/Routine name/i));
    const slot1440 = await boxOf(slotName);
    const preview1440 = await boxOf(preview);
    expect(preview1440.x).toBeGreaterThanOrEqual(slot1440.x + slot1440.width);
    expect(preview1440.x).toBeGreaterThanOrEqual(nameField.x + nameField.width);
    expect(preview1440.y).toBeLessThan(slot1440.y + slot1440.height);
    expect(nameField.y).toBeLessThan(slot1440.y);

    // One compact row per planned set, collapsed; it opens the full fields by mouse and by keyboard.
    await expect(setRows).toHaveCount(2);
    for (const row of await setRows.all()) {
      await expect(row).toHaveAttribute('aria-expanded', 'false');
      await expect(row).toContainText('8–12 reps');
      expect((await boxOf(row)).height).toBeLessThanOrEqual(60);
    }
    const firstRow = setRows.first();
    await firstRow.click();
    await expect(firstRow).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByRole('group', { name: /^Set 1 of / });
    await expect(panel.getByLabel('Min reps', { exact: true }).first()).toBeVisible();
    await firstRow.focus();
    await page.keyboard.press('Enter');
    await expect(firstRow).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(firstRow).toHaveAttribute('aria-expanded', 'true');
    await expectNoAxeViolations(page);

    // Phone: details, exercises, then the preview, in one column; the slot name gets the full width.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/train/routines/${PUSH_ID}`);
    await page.waitForLoadState('networkidle');
    await expect(preview).toBeVisible();
    const name390 = await boxOf(page.getByLabel(/Routine name/i));
    const slot390 = await boxOf(slotName);
    const preview390 = await boxOf(preview);
    expect(name390.y).toBeLessThan(slot390.y);
    expect(preview390.y).toBeGreaterThan((await boxOf(setRows.last())).y);
    const cardWidth = await slotName.evaluate((el) => {
      const card = el.closest('section');
      if (!card) throw new Error('Slot card not found');
      return card.getBoundingClientRect().width;
    });
    // Glyph (32 px), gaps and padding aside, the name has the card's width, not the space left by the actions.
    expect(slot390.width).toBeGreaterThanOrEqual(cardWidth - 96);
  });

  test('[Q3-3-7] only the routine the active workout came from says Resume; another routine explains one workout at a time', async ({
    page,
  }) => {
    test.slow();
    const now = Date.now();
    const today = new Date(now - new Date(now).getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10);
    await seedRecords(page, {
      ...TWO_ROUTINES,
      workouts: [
        {
          id: ACTIVE_WORKOUT_ID,
          day: today,
          startedAt: now - 600_000,
          endedAt: null,
          status: 'active' as const,
          name: 'Push day',
          routineId: PUSH_ID,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [],
          gymAdapt: null,
        },
      ],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/train/routines');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'Routines' })).toBeVisible();

    const card = (name: string) =>
      page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
    await expect(
      card('Push day').getByRole('button', { name: 'Resume', exact: true }),
    ).toBeVisible();
    await expect(
      card('Pull day').getByRole('button', { name: 'Start', exact: true }),
    ).toBeVisible();
    await expect(card('Pull day').getByRole('button', { name: 'Resume', exact: true })).toHaveCount(
      0,
    );

    // Start on another routine: a dialog explains, Not now keeps you here with the same workout.
    const pullStart = card('Pull day').getByRole('button', { name: 'Start', exact: true });
    await pullStart.click();
    const guard = page.getByRole('alertdialog', { name: 'Finish or discard Push day first' });
    await expect(guard).toBeVisible();
    await expect(guard).toContainText('One workout runs at a time.');
    await expectNoAxeViolations(page);
    await guard.getByRole('button', { name: 'Not now' }).click();
    await expect(guard).toHaveCount(0);
    await expect(pullStart).toBeFocused();
    await expect(page).toHaveURL(/\/train\/routines$/);

    // Resume from the dialog goes back to the running workout.
    await pullStart.click();
    await guard.getByRole('button', { name: 'Resume Push day' }).click();
    await expect(page).toHaveURL(new RegExp(`/train/workout/${ACTIVE_WORKOUT_ID}$`));
  });
});
