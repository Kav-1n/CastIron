import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/test';
import {
  chunk,
  chunkFailureErrors,
  failRequests,
  holdRequests,
  keepImage,
  scrollToBottom,
  settle,
  shoot,
  startSession,
  type ShotInfo,
} from './support/capture';
import { BENCH, IDS } from './support/profile';
import { captureSmall } from './support/small';

/**
 * @train (Q3-3) states, dark: the active logger (rest timer, number pad, sheets, the finish summary), a long workout,
 * the workout bar over the Train hub, 320 px and 200% text, the readiness prompt while its chunk is held (K62), and the
 * muscle map while its chunk is held or fails.
 */

const ACTIVE = `/train/workout/${IDS.activeWorkout}`;

/** Every training setting: `returningSettings` overrides are shallow, so a partial `training` would drop the rest. */
const READINESS_ON = {
  training: {
    effort: 'rir',
    autoStartRest: true,
    wakeLock: true,
    haptics: true,
    sound: false,
    weekStart: 1,
    readinessPrompt: true,
  },
};

captureSmall('train', [
  { slug: 'train', path: '/train' },
  {
    slug: 'train-workout-past',
    path: `/train/workout/${IDS.lastWorkout}`,
    known: ['Q3-3 WorkoutKpiStrip at 320 with 200% text'],
  },
  {
    slug: 'train-routines-id',
    path: `/train/routines/${IDS.routines[0]}`,
    known: ['Q3-3 routine editor slot name at 390'],
  },
  {
    slug: 'train-exercises-id',
    path: `/train/exercises/${BENCH}`,
    known: ['Q3-3 ExerciseDetailView fact labels'],
  },
  { slug: 'train-programs', path: '/train/programs', known: ['Q3-3 /train/programs page header'] },
  {
    slug: 'progress-strength',
    path: '/progress/strength',
    known: ['Q3-3 /progress/strength at 320 with 200% text'],
  },
]);

captureSmall(
  'train',
  [
    {
      slug: 'train-workout-active',
      path: ACTIVE,
      known: ['Q3-3 WorkoutKpiStrip at 320 with 200% text'],
      note: 'The active logger (Upper A, bench press done).',
    },
  ],
  'active',
);

function active(state: string, note: string, extra: Partial<ShotInfo> = {}): ShotInfo {
  return {
    area: 'train',
    slug: 'train-workout-active',
    state,
    theme: 'dark',
    profile: 'active',
    note,
    ...extra,
  };
}

async function openDialog(page: Page, name: string | RegExp): Promise<void> {
  await expect(
    page.getByRole('dialog', { name }).or(page.getByRole('alertdialog', { name })),
  ).toBeVisible({ timeout: 15_000 });
  await settle(page, { ready: false });
}

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
}

test.describe('@train states: the logger', () => {
  test('active logger, rest timer, number pad, sheets and the finish summary', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'iphone-webkit';
    await startSession(page, { profile: 'active', theme: 'dark' });
    await page.goto(ACTIVE);
    await settle(page);
    await shoot(page, info, active('active', 'The active logger: bench press done, the row next.'));

    if (phone) {
      const row = page.getByRole('region', { name: 'Barbell Bent-Over Row' });
      await row
        .getByRole('button', { name: /weight in/i })
        .first()
        .click();
      await expect(page.getByRole('group', { name: 'Set value keypad' })).toBeVisible({
        timeout: 10_000,
      });
      await settle(page, { ready: false });
      await shoot(
        page,
        info,
        active('keypad', 'The docked number pad for the first row set.', { screenOnly: true }),
      );
      await page.keyboard.press('Escape');
      await expect(page.getByRole('group', { name: 'Set value keypad' })).toBeHidden({
        timeout: 10_000,
      });
    }

    await page
      .getByRole('checkbox', { name: /^Complete Set/, checked: false })
      .first()
      .click();
    await expect(page.getByRole('button', { name: 'Skip', exact: true }).first()).toBeVisible({
      timeout: 10_000,
    });
    await settle(page);
    await shoot(
      page,
      info,
      active('rest-timer', 'A set was just completed: the rest timer runs.', { screenOnly: true }),
    );
    await page.getByRole('button', { name: 'Skip', exact: true }).first().click();

    await page
      .getByRole('button', { name: /^Add exercise$/ })
      .first()
      .click();
    await openDialog(page, /Add exercise/i);
    await shoot(
      page,
      info,
      active('sheet-add-exercise', 'The Add exercise sheet.', { screenOnly: true }),
    );
    await closeDialog(page);

    await page
      .getByRole('button', { name: /Barbell Bench Press options/ })
      .first()
      .click();
    await expect(page.getByRole('menu').or(page.getByRole('dialog')).first()).toBeVisible({
      timeout: 10_000,
    });
    await settle(page, { ready: false });
    await shoot(
      page,
      info,
      active('menu-exercise', 'The exercise options menu.', { screenOnly: true }),
    );
    await page.keyboard.press('Escape');

    // Q3F-3a: the exercise name opens its history in the logger (Q3-3-5).
    await page.getByRole('button', { name: 'Barbell Bench Press', exact: true }).first().click();
    await openDialog(page, 'Barbell Bench Press history');
    await expect(
      page
        .getByRole('dialog', { name: 'Barbell Bench Press history' })
        .getByRole('heading', { name: 'Personal records' }),
    ).toBeVisible({ timeout: 15_000 });
    await settle(page, { ready: false });
    await shoot(
      page,
      info,
      active('sheet-history', 'Exercise history opened from the logger.', { screenOnly: true }),
    );
    await closeDialog(page);

    await page.getByRole('button', { name: 'Discard workout' }).click();
    await openDialog(page, 'Discard this workout?');
    await shoot(
      page,
      info,
      active('dialog-discard', 'Discard confirmation.', { screenOnly: true }),
    );
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep training' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0, { timeout: 10_000 });

    // Q3F-3a: with planned sets undone, Finish asks first (Q3-3-4).
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await openDialog(page, /^Finish with \d+ sets? undone\?$/);
    await shoot(
      page,
      info,
      active('dialog-finish-guard', 'Finish with sets undone asks first.', { screenOnly: true }),
    );
    await page.getByRole('alertdialog').getByRole('button', { name: 'Finish workout' }).click();
    await openDialog(page, 'Workout complete');
    await shoot(
      page,
      info,
      active('sheet-finish', 'The finish summary sheet.', { screenOnly: true }),
    );

    // The share card itself: desktop Chromium has no Web Share with files, so the app downloads the PNG.
    if (!phone) {
      const download = page.waitForEvent('download');
      // The finished workout's page behind the sheet has its own Share button; use the sheet's.
      await page
        .getByRole('dialog', { name: 'Workout complete' })
        .getByRole('button', { name: 'Share summary card' })
        .click();
      const file = await (await download).path();
      keepImage(
        page,
        info,
        {
          area: 'train',
          slug: 'share-card',
          state: 'image',
          theme: 'dark',
          profile: 'active',
          note: 'The workout share card PNG the app produced (downloaded), at its own size.',
        },
        readFileSync(file),
      );
    }
  });

  test('the plate calculator', async ({ page }, info) => {
    await startSession(page, { profile: 'active', theme: 'dark' });
    await page.goto(ACTIVE);
    await settle(page);
    await page
      .getByRole('button', { name: /^Plates/ })
      .first()
      .click();
    await openDialog(page, 'Plate calculator');
    await shoot(page, info, active('sheet-plates', 'The plate calculator.', { screenOnly: true }));
  });

  test('long workout: 12 exercises with a long name', async ({ page }, info) => {
    await startSession(page, { profile: 'long', theme: 'dark' });
    await page.goto(ACTIVE);
    await settle(page);
    await shoot(
      page,
      info,
      active('long', 'An active workout with 12 exercises and a long routine name.', {
        profile: 'long',
      }),
    );
  });

  test('the workout bar over the Train hub and its last rows', async ({ page }, info) => {
    await startSession(page, { profile: 'active', theme: 'dark' });
    const known = ['Q3-3 workout bar over the Train hub Resume card and last list rows'];
    await page.goto('/train');
    await settle(page);
    await shoot(page, info, {
      area: 'train',
      slug: 'train',
      state: 'workout-bar',
      theme: 'dark',
      profile: 'active',
      screenOnly: true,
      known,
      note: 'The Train hub with an active workout: the Resume card and the workout bar.',
    });
    await scrollToBottom(page);
    await settle(page);
    await shoot(page, info, {
      area: 'train',
      slug: 'train',
      state: 'workout-bar-bottom',
      theme: 'dark',
      profile: 'active',
      screenOnly: true,
      known,
      note: 'Scrolled to the bottom: the workout bar over the last rows.',
    });
    for (const [slug, path] of [
      ['train-history', '/train/history'],
      ['train-exercises', '/train/exercises'],
    ] as const) {
      await page.goto(path);
      await settle(page);
      await scrollToBottom(page);
      await settle(page);
      await shoot(page, info, {
        area: 'train',
        slug,
        state: 'workout-bar-bottom',
        theme: 'dark',
        profile: 'active',
        screenOnly: true,
        note: 'The workout bar over the last rows of the list.',
      });
    }
  });
});

test.describe('@train states: readiness prompt', () => {
  test('the readiness prompt while its chunk is held, then open', async ({ page }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark', settings: READINESS_ON });
    await page.goto('/today');
    await settle(page);
    const gate = await holdRequests(page, chunk('ReadinessPromptSheet'));
    await page.getByRole('button', { name: 'Start Upper A' }).first().click();
    await gate.requested;
    await settle(page, { ready: false, loading: true });
    await shoot(page, info, {
      area: 'train',
      slug: 'today-readiness',
      state: 'loading-chunk',
      theme: 'dark',
      profile: 'seeded',
      screenOnly: true,
      known: ['Q3-3 K62 readiness prompt sheet while its chunk is held'],
      note: 'Start Upper A was tapped; the readiness prompt chunk is held.',
    });
    gate.release();
    await openDialog(page, 'How ready do you feel?');
    await shoot(page, info, {
      area: 'train',
      slug: 'today-readiness',
      state: 'sheet',
      theme: 'dark',
      profile: 'seeded',
      screenOnly: true,
      note: 'The readiness prompt sheet.',
    });
  });
});

test.describe('@train states: muscle map loading', () => {
  test('the routine editor while the muscle map chunk is held', async ({ page }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    const gate = await holdRequests(page, chunk('MuscleMapCanvas'));
    await page.goto(`/train/routines/${IDS.routines[0]}`);
    await gate.requested;
    await settle(page, { loading: true });
    await shoot(page, info, {
      area: 'train',
      slug: 'train-routines-id',
      state: 'loading-chunk',
      theme: 'dark',
      profile: 'seeded',
      note: 'The muscle map chunk is held: its placeholder.',
    });
    gate.release();
    await settle(page);
  });
});

test.describe('@train states: muscle map error', () => {
  test.use({ allowedConsoleErrors: chunkFailureErrors('MuscleMapCanvas') });

  test('the routine editor when the muscle map chunk fails', async ({ page }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await failRequests(page, chunk('MuscleMapCanvas'));
    await page.goto(`/train/routines/${IDS.routines[0]}`);
    await expect(page.getByRole('button', { name: /Try again/i }).first()).toBeVisible({
      timeout: 30_000,
    });
    await settle(page, { loading: true });
    await shoot(page, info, {
      area: 'train',
      slug: 'train-routines-id',
      state: 'error-chunk',
      theme: 'dark',
      profile: 'seeded',
      note: 'The muscle map chunk failed: the inline message with Try again.',
    });
  });
});
