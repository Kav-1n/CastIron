/**
 * A tap on Today must not be lost because a card above it finishes loading (TODAY-LOST-CLICK): the order is forced by
 * holding the reads of one table, pressing, releasing the data while the button is down, then releasing the button.
 */
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS } from '@castiron/core/schema';
import {
  FIXTURE_OATS,
  defaultTargets,
  makeCheckIn,
  makeDiaryEntry,
  returningSettings,
  seedJourney,
  utcDay,
} from './support/records';
import { expect, test } from './support/test';

test.use({ serviceWorkers: 'block', timezoneId: 'UTC' });

const ROUTINE = 'Upper Bench & Pull';

async function seedPlan(
  page: Page,
  options: { readonly targets?: boolean; readonly entry?: boolean },
): Promise<void> {
  const routineId = randomUUID();
  await seedJourney(page, {
    // With the readiness prompt on, as in the journey that lost the tap: "Start" opens a dialog.
    settings: [
      returningSettings({ training: { ...SETTINGS_DEFAULTS.training, readinessPrompt: true } }),
    ],
    // Targets apply from a check-in.
    ...(options.targets
      ? { targets: [defaultTargets()], checkIns: [makeCheckIn('2026-12-01', 2200)] }
      : {}),
    ...(options.entry
      ? { diaryEntries: [makeDiaryEntry(FIXTURE_OATS, { day: utcDay(new Date()), grams: 60 })] }
      : {}),
    routines: [
      {
        id: routineId,
        name: ROUTINE,
        folder: '',
        notes: '',
        archived: false,
        exercises: [
          {
            key: randomUUID(),
            exerciseId: 'fx:Pullups',
            supersetGroup: null,
            restSec: 90,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: { min: 8, max: 8 },
                load: { value: 0, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'none', increment: null },
          },
        ],
      },
    ],
    programs: [
      {
        id: randomUUID(),
        name: 'Upper Plan',
        templateId: null,
        routineIds: [routineId],
        schedule: { type: 'rotation' },
        startDay: '2026-12-01',
        deloadEveryWeeks: null,
        active: true,
        endedDay: null,
        schemeState: {},
      },
    ],
  });
}

/** Keeps a write transaction on `store` open until `window.__release` is called, so every read of it waits. */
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
          (window as unknown as { __release: () => void }).__release = () => {
            released = true;
          };
          // One request after another keeps the transaction open.
          const next = () => {
            const request = transaction.objectStore(name).count();
            request.onsuccess = () => {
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
      (window as unknown as { __release: () => void }).__release();
    });
}

/** Opens Today inside the app (a reload would drop the hold). */
async function openTodayInApp(page: Page): Promise<void> {
  const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
  const nav = (await bottomNav.isVisible())
    ? bottomNav
    : page.getByRole('complementary', { name: 'Sidebar navigation' });
  await nav.getByRole('link', { name: 'Today', exact: true }).click();
}

// `held` is the table whose reads wait: the entries (the count is then unknown too), or only the cached totals.
for (const scene of [
  { name: 'an empty day without targets', held: 'diaryEntries' },
  { name: 'an empty day with targets', held: 'diaryEntries', targets: true },
  { name: 'a logged food and targets', held: 'derived', targets: true, entry: true },
]) {
  test(`a press on "Start" survives the nutrition totals arriving: ${scene.name}`, async ({
    page,
  }) => {
    // Tall enough that nothing needs scrolling: on a page scrolled to its end, a card that shrinks above is made up for
    // by the scroll, which hides the move.
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 1440, height: 1200 });
    await seedPlan(page, scene);
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1, name: /About/ })).toBeVisible();
    const release = await holdReads(page, scene.held);
    await openTodayInApp(page);

    const start = page.getByRole('button', { name: `Start ${ROUTINE}` });
    await expect(page.getByRole('status', { name: "Loading today's nutrition" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add 250 ml water' })).toBeVisible();
    await start.hover();
    // The card, not the button: a pressed button is drawn slightly smaller.
    const card = page.getByRole('region', { name: "Today's workout" });
    const placed = await card.boundingBox();
    await page.mouse.down();
    await release();
    await expect(
      page.getByTestId('nutrition-card').getByRole('button', { name: 'Log food' }),
    ).toBeVisible();
    expect.soft(await card.boundingBox()).toEqual(placed);
    await page.mouse.up();

    await expect(page.getByRole('dialog')).toBeVisible();
  });
}
