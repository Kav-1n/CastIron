import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../support/test';
import { settle, shoot, SHOTS_ROOT, startSession, type Area } from './support/capture';
import { IDS } from './support/profile';
import type { FlowRecord } from './support/teardown';

/**
 * @flows: the four speed targets of `docs/design/README.md` §3 plus logging a food from search. Each test counts the
 * taps it makes and the wall time from the first tap to the saved result (the toast, the checked set, the open
 * logger), writes `.shots/Q3/flows/<flow>-<project>.json` (gathered into the top manifest and index by the
 * teardown) and captures the saved result. Typing counts as one interaction with the tap that submits it, as §3
 * counts it. Times are taken in the test process, so they include Playwright's own round trips (tens of ms per step):
 * read them as upper bounds, not as the app's interaction latency (Q4 measures that).
 */

interface Recorder {
  readonly tap: (target: Locator, step: string) => Promise<void>;
  readonly type: (target: Locator, text: string, step: string) => Promise<void>;
  readonly done: (budget: string) => FlowRecord;
}

function recorder(flow: string, info: TestInfo): Recorder {
  let start: number | null = null;
  let taps = 0;
  const steps: string[] = [];
  return {
    tap: async (target, step) => {
      start ??= Date.now();
      taps += 1;
      steps.push(`tap: ${step}`);
      await target.click();
    },
    type: async (target, text, step) => {
      start ??= Date.now();
      steps.push(`type: ${step}`);
      await target.fill(text);
    },
    done: (budget) => {
      const record: FlowRecord = {
        flow,
        project: info.project.name,
        taps,
        budget,
        ms: start === null ? 0 : Date.now() - start,
        steps,
      };
      const dir = join(SHOTS_ROOT, 'flows');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `${flow}-${info.project.name}.json`),
        `${JSON.stringify(record, null, 2)}\n`,
      );
      return record;
    },
  };
}

async function result(
  page: Page,
  info: TestInfo,
  area: Area,
  slug: string,
  note: string,
  profile: 'seeded' | 'active' = 'seeded',
): Promise<void> {
  await settle(page, { ready: false });
  await shoot(page, info, {
    area,
    slug,
    state: 'flow-saved',
    theme: 'dark',
    profile,
    screenOnly: true,
    note,
  });
}

function notifications(page: Page): Locator {
  return page.getByRole('region', { name: 'Notifications' });
}

async function openToday(page: Page): Promise<void> {
  await startSession(page, { profile: 'seeded', theme: 'dark' });
  await page.goto('/today');
  await settle(page);
}

function quickAction(page: Page, name: string): Locator {
  return page
    .getByRole('group', { name: 'Quick actions' })
    .getByRole('button', { name, exact: true });
}

test.describe('@flows taps and time', () => {
  test('log a planned set', async ({ page }, info) => {
    await startSession(page, { profile: 'active', theme: 'dark' });
    await page.goto(`/train/workout/${IDS.activeWorkout}`);
    await settle(page);
    const flow = recorder('log-planned-set', info);
    const box = page
      .getByRole('checkbox', { name: /^Complete Set 1, Barbell Bent-Over Row/ })
      .first();
    await flow.tap(box, 'the set row check (Set 1, Barbell Bent-Over Row)');
    await expect(
      page.getByRole('checkbox', { name: /^Mark Set 1 incomplete, Barbell Bent-Over Row/ }).first(),
    ).toBeChecked({ timeout: 10_000 });
    flow.done('1 tap');
    await result(
      page,
      info,
      'train',
      'flow-log-planned-set',
      'A planned set logged with one tap.',
      'active',
    );
  });

  test('log a recent food from Today', async ({ page }, info) => {
    await openToday(page);
    const flow = recorder('log-recent-food', info);
    await flow.tap(quickAction(page, 'Log food'), 'Log food (Today quick action)');
    const log = page.getByRole('button', { name: /^Log .+ to / }).first();
    await expect(log).toBeVisible({ timeout: 15_000 });
    await flow.tap(log, 'the + quick-log button on the first recent food');
    await expect(
      notifications(page)
        .getByText(/^Added /)
        .first(),
    ).toBeVisible({ timeout: 10_000 });
    flow.done('≤ 3 taps');
    await result(page, info, 'food', 'flow-log-recent-food', 'A recent food logged from Today.');
  });

  test('quick add', async ({ page }, info) => {
    await openToday(page);
    const flow = recorder('quick-add', info);
    await flow.tap(quickAction(page, 'Quick add'), 'Quick add (Today quick action)');
    const form = page.getByRole('form', { name: 'Quick add' });
    await expect(form).toBeVisible({ timeout: 15_000 });
    await flow.type(form.getByRole('textbox', { name: /^Calories/ }), '350', 'energy 350 kcal');
    await flow.tap(form.getByRole('button', { name: /^Add to / }), 'Add');
    await expect(
      notifications(page)
        .getByText(/^Added /)
        .first(),
    ).toBeVisible({ timeout: 10_000 });
    flow.done('≤ 2 interactions');
    await result(page, info, 'food', 'flow-quick-add', 'Quick add saved.');
  });

  test("start today's programmed workout from Today", async ({ page }, info) => {
    await openToday(page);
    const flow = recorder('start-workout', info);
    await flow.tap(
      page.getByRole('button', { name: 'Start Upper A' }).first(),
      'Start Upper A (Today card)',
    );
    await expect(page).toHaveURL(/\/train\/workout\/[\w-]+$/, { timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    flow.done('≤ 2 taps');
    await result(page, info, 'train', 'flow-start-workout', "Today's programmed workout started.");
  });

  test('log a food from search', async ({ page }, info) => {
    await openToday(page);
    const flow = recorder('log-food-from-search', info);
    await flow.tap(quickAction(page, 'Log food'), 'Log food (Today quick action)');
    await flow.tap(page.getByRole('tab', { name: 'Search' }), 'the Search tab');
    await flow.type(
      page.getByRole('searchbox', { name: 'Search foods' }),
      'chicken breast',
      'chicken breast',
    );
    const log = page
      .getByRole('list', { name: 'Search results' })
      .getByRole('button', { name: /^Log .+ to / })
      .first();
    await expect(log).toBeVisible({ timeout: 30_000 });
    await flow.tap(log, 'the + quick-log button on the first result');
    await expect(
      notifications(page)
        .getByText(/^Added /)
        .first(),
    ).toBeVisible({ timeout: 10_000 });
    flow.done('no budget (reference)');
    await result(page, info, 'food', 'flow-log-food-from-search', 'A food logged from search.');
  });
});
