import type { Page, TestInfo } from '@playwright/test';
import {
  defaultTargets,
  installClock,
  makeCompletedWorkout,
  returningSettings,
  shiftDay,
} from './support/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * Q3F-3d fix round: the Train hub's geometry and the custom exercise editor's actions next to the workout bar.
 *
 * - Q3-3-26 / M-1: every quick tile keeps its label and its meta (`142 available`, `12 workouts`) on one line from
 *   320 to 1920 px at 100% text. The shell stops at 1440 px (`--shell-max-w`), so a wider window must not bring back
 *   four 140 px tiles. With 200% text at 320 and 390 the lines may wrap, but nothing clips, overlaps or breaks inside
 *   a word.
 * - m-1: on a phone with a workout running, Create exercise is never pinned under the floating workout bar (the
 *   editor's footer is not sticky then). At full scroll it clears the bar once the shell reserves the bar's height
 *   (Q3F-1's `--floating-room`); before that merge the full-scroll check is only recorded.
 * - Q3-3-6: from 1024 px the bar floats bottom-right, so the hub keeps room for it under its last Recent row.
 */

const CLOCK_ISO = '2026-12-06T18:30:00.000Z';
const TODAY = '2026-12-06';
const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const ACTIVE_ID = '00000000-0000-4000-8000-00000000d301';
const ACTIVE_SLOT = '00000000-0000-4000-8000-00000000d302';
const BAR = 'Active workout and rest timer';

async function seedHub(page: Page, options: { readonly active: boolean }): Promise<void> {
  await installClock(page, CLOCK_ISO);
  const completed = Array.from({ length: 12 }, (_, index) =>
    makeCompletedWorkout({
      day: shiftDay(TODAY, -(index * 3 + 1)),
      name: index % 2 === 0 ? 'Upper A' : 'Lower A',
      exerciseId: BENCH,
      weightKg: 60 + index * 2.5,
      reps: 5,
    }),
  );
  const startedAt = Date.parse(CLOCK_ISO) - 20 * 60_000;
  const active = options.active
    ? [
        {
          id: ACTIVE_ID,
          day: TODAY,
          startedAt,
          endedAt: null,
          status: 'active',
          name: 'Upper B',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: ACTIVE_SLOT,
              exerciseId: BENCH,
              supersetGroup: null,
              restSec: 120,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ]
    : [];
  await seedRecords(page, {
    settings: [returningSettings()],
    targets: [defaultTargets()],
    workouts: [...completed.map((c) => c.workout), ...active],
    sets: completed.flatMap((c) => c.sets),
  });
}

async function setTextScale(page: Page, scale: number): Promise<void> {
  await page.evaluate((value) => {
    document.documentElement.style.fontSize = value === 1 ? '' : `${String(value * 100)}%`;
  }, scale);
}

interface TileReport {
  readonly label: string;
  readonly labelLines: number;
  readonly metaLines: number;
  /** Words drawn over more than one line (a break inside a word). */
  readonly splitWords: readonly string[];
  /** The tile or its text is wider than its box, or the tile pokes out of the grid. */
  readonly clipped: boolean;
  /** The label's box runs into the meta's box. */
  readonly overlaps: boolean;
}

/** Measures every quick tile: the lines its label and meta take, broken words, clipping and overlap. */
async function measureTiles(page: Page): Promise<{
  readonly tiles: readonly TileReport[];
  readonly pageOverflow: number;
}> {
  return page.evaluate(() => {
    const lineCount = (rects: DOMRectList | DOMRect[]): number => {
      const tops: number[] = [];
      for (const rect of Array.from(rects)) {
        if (rect.width < 1) continue;
        if (!tops.some((top) => Math.abs(top - rect.top) < 3)) tops.push(rect.top);
      }
      return tops.length;
    };
    const textLines = (el: Element): number => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return lineCount(range.getClientRects());
    };
    const splitWords = (el: Element): string[] => {
      const out: string[] = [];
      const node = el.firstChild;
      if (!(node instanceof Text)) return out;
      const text = node.data;
      const re = /\S+/g;
      for (let match = re.exec(text); match !== null; match = re.exec(text)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        if (lineCount(range.getClientRects()) > 1) out.push(match[0]);
      }
      return out;
    };
    const section = document.querySelector('section[aria-label="Training library and history"]');
    if (!section) throw new Error('No quick tiles');
    const grid = section.getBoundingClientRect();
    const tiles = Array.from(section.querySelectorAll('a')).map((tile) => {
      const [label, meta] = Array.from(tile.querySelectorAll(':scope > span:last-child > span'));
      if (!label || !meta) throw new Error('A tile without its label and meta');
      const box = tile.getBoundingClientRect();
      const textBox = label.parentElement;
      const clipped =
        tile.scrollWidth > tile.clientWidth + 1 ||
        (textBox !== null && textBox.scrollWidth > textBox.clientWidth + 1) ||
        label.scrollWidth > label.clientWidth + 1 ||
        meta.scrollWidth > meta.clientWidth + 1 ||
        box.left < grid.left - 1 ||
        box.right > grid.right + 1;
      return {
        label: label.textContent,
        labelLines: textLines(label),
        metaLines: textLines(meta),
        splitWords: [...splitWords(label), ...splitWords(meta)],
        clipped,
        overlaps: label.getBoundingClientRect().bottom > meta.getBoundingClientRect().top + 1,
      };
    });
    return {
      tiles,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
}

async function openHub(page: Page): Promise<void> {
  await page.goto('/train');
  await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
  // The exercise count comes from the catalog; wait until it is loaded so the longest meta is on screen.
  await expect(
    page
      .getByRole('region', { name: 'Training library and history' })
      .getByText(/^[1-9][\d,]* available$/),
  ).toBeVisible({ timeout: 30_000 });
}

function isPhoneProject(info: TestInfo): boolean {
  return info.project.name.startsWith('iphone');
}

test.describe('Train hub layout (Q3F-3d fix round)', () => {
  test('[Q3-3-26] quick tiles keep label and meta on one line at 100% text, 320 to 1920 px', async ({
    page,
  }, info) => {
    // The iPhone project is a phone; the window sizes above it belong to the desktop project.
    const widths = isPhoneProject(info) ? [320, 390] : [320, 390, 640, 768, 1024, 1440, 1920];
    await seedHub(page, { active: false });
    await page.setViewportSize({ width: widths[0] ?? 390, height: 900 });
    await openHub(page);
    const report: string[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(
          async () => {
            const { tiles, pageOverflow } = await measureTiles(page);
            return {
              pageOverflow: pageOverflow > 0 ? pageOverflow : 0,
              wrapped: tiles
                .filter((t) => t.labelLines !== 1 || t.metaLines !== 1 || t.clipped)
                .map((t) => `${t.label} (${String(t.labelLines)}+${String(t.metaLines)} lines)`),
            };
          },
          `tiles at ${String(width)} px`,
        )
        .toEqual({ pageOverflow: 0, wrapped: [] });
      report.push(String(width));
    }
    info.annotations.push({ type: 'widths', description: report.join(', ') });
  });

  test('[Q3-3-26] quick tiles at 200% text wrap without clipping, overlap or broken words (320, 390)', async ({
    page,
  }) => {
    await seedHub(page, { active: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await openHub(page);
    await setTextScale(page, 2);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(
          async () => {
            const { tiles, pageOverflow } = await measureTiles(page);
            return {
              pageOverflow: pageOverflow > 0 ? pageOverflow : 0,
              problems: tiles
                .filter((t) => t.clipped || t.overlaps || t.splitWords.length > 0)
                .map((t) => `${t.label}: ${JSON.stringify(t)}`),
            };
          },
          `200% text at ${String(width)} px`,
        )
        .toEqual({ pageOverflow: 0, problems: [] });
    }
  });

  test('[Q3-3-6] from 1024 px the last Recent row ends above the floating workout bar', async ({
    page,
  }, info) => {
    test.skip(isPhoneProject(info), 'the bar floats bottom-right only from 1024 px');
    await seedHub(page, { active: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHub(page);
    const bar = page.getByRole('region', { name: BAR });
    await expect(bar).toBeVisible();
    const lastRow = page
      .getByRole('region', { name: /Recent workouts/ })
      .getByRole('listitem')
      .last();
    await expect(lastRow).toBeVisible();
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect
      .poll(async () => {
        const row = await lastRow.boundingBox();
        const barBox = await bar.boundingBox();
        if (!row || !barBox) return Number.NaN;
        return barBox.y - (row.y + row.height);
      })
      .toBeGreaterThanOrEqual(0);
  });
});

/** Pixels of the button's on-screen part that the bar covers (0 when apart). */
async function coveredBy(
  page: Page,
  button: ReturnType<Page['getByRole']>,
  bar: ReturnType<Page['getByRole']>,
): Promise<number> {
  const box = await button.boundingBox();
  const barBox = await bar.boundingBox();
  if (!box || !barBox) return Number.NaN;
  const viewportHeight = page.viewportSize()?.height ?? 844;
  const top = Math.max(box.y, barBox.y, 0);
  const bottom = Math.min(box.y + box.height, barBox.y + barBox.height, viewportHeight);
  const left = Math.max(box.x, barBox.x);
  const right = Math.min(box.x + box.width, barBox.x + barBox.width);
  return bottom > top && right > left ? Math.round(bottom - top) : 0;
}

test.describe('Custom exercise editor next to the workout bar (Q3F-3d fix round, m-1)', () => {
  test('[Q3-3-17] at 1440 px the sticky actions stay clear of the bottom-right workout bar', async ({
    page,
  }, info) => {
    test.skip(isPhoneProject(info), 'the desktop layout');
    await seedHub(page, { active: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/train/exercises/new');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const bar = page.getByRole('region', { name: BAR });
    const create = page.getByRole('button', { name: 'Create exercise', exact: true });
    await expect(bar).toBeVisible();
    await expect(create).toBeVisible();
    for (const fromEnd of [Number.POSITIVE_INFINITY, 300, 0]) {
      await page.evaluate((distance) => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.max(0, max - distance));
      }, fromEnd);
      await expect
        .poll(() => coveredBy(page, create, bar), `${String(fromEnd)} px from the end`)
        .toBe(0);
    }
  });

  for (const scale of [1, 2]) {
    test(`[Q3-3-17] at 390 px and ${String(scale * 100)}% text Create exercise is never pinned under the workout bar`, async ({
      page,
    }, info) => {
      await seedHub(page, { active: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/train/exercises/new');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await setTextScale(page, scale);
      const bar = page.getByRole('region', { name: BAR });
      const create = page.getByRole('button', { name: 'Create exercise', exact: true });
      await expect(bar).toBeVisible();
      await expect(create).toBeAttached();

      const covered = () => coveredBy(page, create, bar);

      // At the top and mid-scroll (300 px above the end, where the end of the form is still off screen) the button
      // must not ride along under the bar, as a sticky footer did.
      for (const fromEnd of [Number.POSITIVE_INFINITY, 300]) {
        await page.evaluate((distance) => {
          const max = document.documentElement.scrollHeight - window.innerHeight;
          window.scrollTo(0, Math.max(0, max - distance));
        }, fromEnd);
        await expect
          .poll(
            covered,
            `Create exercise under the bar ${fromEnd === 300 ? 'mid-scroll' : 'at the top'}`,
          )
          .toBe(0);
      }

      // Full scroll: clear of the bar once the shell reserves the floating area (Q3F-1's `--floating-room`).
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      const shellRoom = await page.evaluate(
        () =>
          document.getElementById('main-content')?.style.getPropertyValue('--floating-room') ?? '',
      );
      if (shellRoom === '') {
        info.annotations.push({
          type: 'full scroll',
          description: `the shell reserves no floating room here; Create exercise is covered by ${String(await covered())} px`,
        });
      } else {
        await expect.poll(covered, 'Create exercise under the bar at full scroll').toBe(0);
      }
    });
  }
});
