import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  BENCH_PROGRESSION,
  EX,
  NAME,
  sessions,
  settingsRow,
  weighIn,
} from './fixtures/progress/records';
import { VIEWPORTS, waitForCatalogReady } from './fixtures/progress/page';

/**
 * B7b: the exercise history screen. [PR-2] the "Full history" link in the exercise's History & PRs card opens
 * `/progress/exercise/$id`; the metric and range switches change the chart and are kept in the URL; a session row
 * opens its workout in `/train/workout/$id`.
 */

const BENCH_PATH = `/progress/exercise/${encodeURIComponent(EX.bench)}`;

for (const viewport of VIEWPORTS) {
  test.describe(`Exercise history at ${viewport.name}px (PR-2)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('[PR-2] Full history link, records, metric and range switches, and the workout link', async ({
      page,
    }) => {
      test.slow();
      const bench = sessions(BENCH_PROGRESSION);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        bodyMetrics: [weighIn(-30, 80)],
        workouts: bench.workouts,
        sets: bench.sets,
      });

      await page.goto(`/train/exercises/${encodeURIComponent(EX.bench)}`);
      await waitForCatalogReady(page);
      const link = page.getByRole('link', { name: 'Full history' });
      await expect(link).toBeVisible({ timeout: 20_000 });
      await link.click();
      await expect(page).toHaveURL(
        new RegExp(`${BENCH_PATH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
      );
      await expect(page.getByRole('heading', { level: 1, name: NAME.bench })).toBeVisible();

      // Personal records and the best-load-per-rep-count disclosure.
      await expect(page.getByTestId('exercise-records')).toContainText('Best e1RM');
      await expect(page.getByTestId('exercise-records')).toContainText('Heaviest set');
      await expect(page.getByTestId('rep-maxes')).toBeVisible();

      // The metric switch drives the chart title and the URL.
      await expect(page.getByRole('heading', { name: 'e1RM over time' })).toBeVisible();
      await page.getByRole('radio', { name: 'Top set' }).click();
      await expect(page.getByRole('heading', { name: 'Top set over time' })).toBeVisible();
      await expect(page).toHaveURL(/metric=topSet/);
      await page.getByRole('radio', { name: 'Volume' }).click();
      await expect(page.getByRole('heading', { name: 'Volume over time' })).toBeVisible();

      // The range switch is kept in the URL, and a reload keeps both.
      await page.getByRole('radio', { name: '3M' }).click();
      await expect(page).toHaveURL(/range=3m/);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Volume over time' })).toBeVisible();
      await expect(page.getByRole('radio', { name: '3M' })).toBeChecked();

      // Five sessions, newest first, and each opens its workout.
      const table = page.getByRole('grid', { name: 'Sessions' });
      await expect(table.getByRole('row')).toHaveCount(6);
      await page.getByRole('link', { name: 'Open workout Bench E' }).click();
      await expect(page).toHaveURL(new RegExp(`/train/workout/${bench.ids[4] ?? ''}$`));
    });

    test('[PR-2] the chart has a summary and a keyboard-reachable data table, and passes axe', async ({
      page,
    }) => {
      test.slow();
      const bench = sessions(BENCH_PROGRESSION);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        bodyMetrics: [weighIn(-30, 80)],
        workouts: bench.workouts,
        sets: bench.sets,
      });
      await page.goto(BENCH_PATH);
      await waitForCatalogReady(page);
      await expect(page.getByRole('heading', { level: 1, name: NAME.bench })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(/across 5 sessions/)).toBeVisible();
      const toggle = page.getByRole('button', { name: /show data table/i }).first();
      await toggle.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('grid', { name: /e1RM over time data table/i })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
}

/**
 * Ink runs in the x-axis label band of the chart canvas: two labels that touch merge into one run wider than any
 * label, so no run may be wider than the widest label.
 */
async function expectLabelsApart(page: Page, labels: readonly string[]) {
  await expect(page.locator('[data-ui="chart-canvas"] .uplot canvas').first()).toBeVisible();
  const result = await page.evaluate((texts) => {
    const root = document.querySelector('[data-ui="chart-canvas"] .uplot');
    const canvas = root?.querySelector('canvas');
    const over = root?.querySelector('.u-over');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !over || !ctx) return null;
    const dpr = canvas.width / canvas.getBoundingClientRect().width;
    const canvasRect = canvas.getBoundingClientRect();
    const plotBottom = (over.getBoundingClientRect().bottom - canvasRect.top) * dpr;
    const top = Math.ceil(plotBottom + 12 * dpr);
    const { data } = ctx.getImageData(0, top, canvas.width, canvas.height - top);
    const rows = canvas.height - top;
    const ink: boolean[] = [];
    for (let x = 0; x < canvas.width; x++) {
      let any = false;
      for (let y = 0; y < rows && !any; y++) any = (data[(y * canvas.width + x) * 4 + 3] ?? 0) > 40;
      ink.push(any);
    }
    // Runs of inked columns, joined across gaps narrower than 6 CSS px (the spaces inside one label).
    const runs: number[] = [];
    let start = -1;
    let lastInk = -1;
    for (let x = 0; x < ink.length; x++) {
      if (!ink[x]) continue;
      if (start === -1) start = x;
      else if (x - lastInk > 6 * dpr) {
        runs.push((lastInk - start + 1) / dpr);
        start = x;
      }
      lastInk = x;
    }
    if (start !== -1) runs.push((lastInk - start + 1) / dpr);
    const measure = document.createElement('canvas').getContext('2d');
    if (!measure) return null;
    measure.font =
      '12px system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';
    const widest = Math.max(...texts.map((t) => measure.measureText(t).width));
    return { runs, widest };
  }, labels);
  expect(result, 'the chart canvas was not found').not.toBeNull();
  if (result === null) return;
  const detail = JSON.stringify(result);
  expect(result.runs.length, detail).toBeGreaterThan(1);
  expect(Math.max(...result.runs), detail).toBeLessThanOrEqual(result.widest + 3);
}

test('[Q3-3-12] at 390 px the chart dates are short and the x-axis labels never run together', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'reads the uPlot canvas pixels on desktop-chromium');
  test.slow();
  const bench = sessions(BENCH_PROGRESSION);
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male' })],
    bodyMetrics: [weighIn(-30, 80)],
    workouts: bench.workouts,
    sets: bench.sets,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BENCH_PATH);
  await waitForCatalogReady(page);
  await expect(page.getByText(/across 5 sessions/)).toBeVisible({ timeout: 20_000 });

  // The chart's labels, read from its data table: "Nov 3" (content.md §2), never "Nov 3, 2026" within this year.
  const toggle = page.getByRole('button', { name: /show data table/i }).first();
  await toggle.click();
  const grid = page.getByRole('grid', { name: /e1RM over time data table/i });
  await expect(grid).toBeVisible();
  const labels = (await grid.getByRole('rowheader').allTextContents()).map((t) => t.trim());
  expect(labels).toHaveLength(5);
  const thisYear = String(new Date().getFullYear());
  for (const label of labels) expect(label).not.toContain(`, ${thisYear}`);
  // The Sessions table below uses the same short dates.
  await expect(page.getByRole('grid', { name: 'Sessions' })).not.toContainText(`, ${thisYear}`);
  await page
    .getByRole('button', { name: /hide data table/i })
    .first()
    .click();
  await expectLabelsApart(page, labels);
});

test('[Q3-3-12] at 390 px, dates that carry a past year never run together on the x-axis', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'reads the uPlot canvas pixels on desktop-chromium');
  test.slow();
  // Twelve weekly sessions ending on Dec 31 of last year: every label carries its year ("Dec 31, 2025"), the widest
  // label the chart draws, so ticks closer than about 80 px make neighbouring labels touch. Five short labels (the
  // test above) never touch at 390 px, with or without the axis spacing.
  const now = new Date();
  const toLastDec31 = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(now.getFullYear() - 1, 11, 31).getTime()) /
      86_400_000,
  );
  const bench = sessions(
    Array.from({ length: 12 }, (_, i) => ({
      ago: toLastDec31 + 7 * (11 - i),
      exerciseId: EX.bench,
      weightKg: 80 + 2.5 * i,
      reps: 5,
      name: `Bench ${String(i + 1)}`,
    })),
  );
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male' })],
    bodyMetrics: [weighIn(-(toLastDec31 + 90), 80)],
    workouts: bench.workouts,
    sets: bench.sets,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BENCH_PATH}?range=all`);
  await waitForCatalogReady(page);
  await expect(page.getByText(/across 12 sessions/)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole('button', { name: /show data table/i })
    .first()
    .click();
  const grid = page.getByRole('grid', { name: /e1RM over time data table/i });
  await expect(grid).toBeVisible();
  const labels = (await grid.getByRole('rowheader').allTextContents()).map((t) => t.trim());
  expect(labels).toHaveLength(12);
  const lastYear = String(now.getFullYear() - 1);
  for (const label of labels) expect(label).toContain(`, ${lastYear}`);
  await page
    .getByRole('button', { name: /hide data table/i })
    .first()
    .click();
  await expectLabelsApart(page, labels);
});

test('[Q3F-3c r5] at 320 px, past-year x-axis labels keep at least twice the intra-label space between ticks', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'reads the uPlot canvas pixels on desktop-chromium');
  test.slow();
  const now = new Date();
  const toLastDec31 = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(now.getFullYear() - 1, 11, 31).getTime()) /
      86_400_000,
  );
  const bench = sessions(
    Array.from({ length: 12 }, (_, i) => ({
      ago: toLastDec31 + 7 * (11 - i),
      exerciseId: EX.bench,
      weightKg: 80 + 2.5 * i,
      reps: 5,
      name: `Bench ${String(i + 1)}`,
    })),
  );
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male' })],
    bodyMetrics: [weighIn(-(toLastDec31 + 90), 80)],
    workouts: bench.workouts,
    sets: bench.sets,
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`${BENCH_PATH}?range=all`);
  await waitForCatalogReady(page);
  await expect(page.getByText(/across 12 sessions/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-ui="chart-canvas"] .uplot canvas').first()).toBeVisible();

  const spacing = await page.evaluate(() => {
    const root = document.querySelector('[data-ui="chart-canvas"] .uplot');
    const canvas = root?.querySelector('canvas');
    const over = root?.querySelector('.u-over');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !over || !ctx) return null;
    const dpr = canvas.width / canvas.getBoundingClientRect().width;
    const canvasRect = canvas.getBoundingClientRect();
    const plotBottom = (over.getBoundingClientRect().bottom - canvasRect.top) * dpr;
    const top = Math.ceil(plotBottom + 12 * dpr);
    const { data } = ctx.getImageData(0, top, canvas.width, canvas.height - top);
    const rows = canvas.height - top;
    const ink: boolean[] = [];
    for (let x = 0; x < canvas.width; x += 1) {
      let any = false;
      for (let y = 0; y < rows && !any; y += 1) {
        any = (data[(y * canvas.width + x) * 4 + 3] ?? 0) > 40;
      }
      ink.push(any);
    }
    const segments: { start: number; end: number }[] = [];
    let segStart = -1;
    let lastInk = -1;
    for (let x = 0; x < ink.length; x += 1) {
      if (!ink[x]) continue;
      if (segStart === -1) segStart = x;
      else if (x - lastInk > 2.5 * dpr) {
        segments.push({ start: segStart / dpr, end: lastInk / dpr });
        segStart = x;
      }
      lastInk = x;
    }
    if (segStart !== -1) segments.push({ start: segStart / dpr, end: lastInk / dpr });
    const gaps: number[] = [];
    for (let i = 1; i < segments.length; i += 1) {
      const cur = segments[i];
      const prev = segments[i - 1];
      if (cur && prev) gaps.push(Math.round((cur.start - prev.end) * 10) / 10);
    }
    const intraGaps = gaps.filter((g) => g <= 7);
    const interGaps = gaps.filter((g) => g > 7);
    const maxIntra = intraGaps.length > 0 ? Math.max(...intraGaps) : 0;
    const minInter = interGaps.length > 0 ? Math.min(...interGaps) : 0;
    return {
      canvasWidth: Math.round(canvasRect.width),
      gaps,
      maxIntra,
      minInter,
      ticks: interGaps.length + 1,
    };
  });

  expect(spacing, 'chart canvas was not found').not.toBeNull();
  if (!spacing) return;
  const detail = JSON.stringify(spacing);
  expect(spacing.ticks, detail).toBe(2);
  expect(spacing.maxIntra, detail).toBeGreaterThan(0);
  expect(spacing.minInter, detail).toBeGreaterThanOrEqual(spacing.maxIntra * 2);
});

test('[PR-2] an exercise with no sessions and an unknown id show a plain state, not a crash', async ({
  page,
}) => {
  test.slow();
  await seedRecords(page, { settings: [settingsRow({ sex: 'male' })] });
  await page.goto(`/progress/exercise/${encodeURIComponent(EX.squat)}`);
  await waitForCatalogReady(page);
  await expect(page.getByText('No completed sessions yet')).toBeVisible({ timeout: 20_000 });

  await page.goto(`/progress/exercise/custom:${'z'.repeat(500)}`);
  await expect(page.getByRole('main')).toBeVisible();
  await page.goto('/progress/exercise/not-a-real-id');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Exercise not found' })).toBeVisible({
    timeout: 20_000,
  });
  await page.goto(`${BENCH_PATH}?metric=bogus&range=${'x'.repeat(3000)}`);
  await expect(page.getByRole('heading', { level: 1, name: NAME.bench })).toBeVisible({
    timeout: 20_000,
  });
});
