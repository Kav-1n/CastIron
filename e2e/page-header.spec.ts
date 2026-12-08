import { expect, test } from './support/test';
import { seedRecords } from './support/seed';

interface HeaderCase {
  readonly label: string;
  readonly path: string;
  readonly zoom: '100%' | '150%' | '200%';
  readonly expectSingleLine?: boolean;
  readonly maxLines?: number;
  readonly expectActions?: boolean;
  readonly expectActionsOnRow2?: boolean;
  readonly expectBackAboveTitle?: boolean;
}

const CASES: readonly HeaderCase[] = [
  {
    label: 'Account (100%)',
    path: '/account',
    zoom: '100%',
    expectSingleLine: true,
    expectActions: true,
    expectActionsOnRow2: true,
  },
  {
    label: 'Account (200%)',
    path: '/account',
    zoom: '200%',
    maxLines: 2,
    expectActions: true,
    expectActionsOnRow2: true,
  },
  {
    label: 'Body (100%)',
    path: '/body',
    zoom: '100%',
    expectSingleLine: true,
    expectActions: true,
    expectActionsOnRow2: true,
  },
  {
    label: 'Food diary (150%)',
    path: '/food',
    zoom: '150%',
    expectSingleLine: true,
    expectActions: true,
  },
  {
    label: 'Strength score (150%)',
    path: '/progress/strength',
    zoom: '150%',
    expectSingleLine: true,
    expectBackAboveTitle: true,
  },
  {
    label: 'Volume & freshness (150%)',
    path: '/progress/volume',
    zoom: '150%',
    expectBackAboveTitle: true,
  },
];

interface HeaderSnapshot {
  readonly overflow: number;
  readonly ratio: number;
  readonly lineCount: number;
  readonly brokenWords: readonly string[];
  readonly backLink: {
    readonly width: number;
    readonly height: number;
    readonly bottom: number;
    readonly h1Top: number;
  } | null;
  readonly actions: {
    readonly onRow2: boolean;
    readonly overlapsTitle: boolean;
    readonly topGapPx: number;
    readonly leftDiffPx: number;
    readonly targets: readonly {
      readonly label: string;
      readonly width: number;
      readonly height: number;
    }[];
  } | null;
}

async function measureHeader(page: import('@playwright/test').Page): Promise<HeaderSnapshot> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = Math.max(0, doc.scrollWidth - doc.clientWidth);
    const header = document.querySelector<HTMLElement>('main header');
    const topRow = header?.firstElementChild as HTMLElement | null;
    const titleGroup = (topRow?.children[0] as HTMLElement | undefined) ?? null;
    const actionsBox = (topRow?.children[1] as HTMLElement | undefined) ?? null;
    const h1 = titleGroup?.querySelector<HTMLElement>('h1') ?? null;

    let ratio = 99;
    let lineCount = 0;
    const brokenWords: string[] = [];

    if (h1) {
      const hr = h1.getBoundingClientRect();
      const lineHeight = Number.parseFloat(getComputedStyle(h1).lineHeight);
      ratio = lineHeight > 0 ? Math.round((hr.height / lineHeight) * 100) / 100 : 99;

      const lineTops: number[] = [];
      const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.textContent ?? '';
        if (!text.trim()) continue;
        const parent = node.parentElement;
        if (parent) {
          const cs = getComputedStyle(parent);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const pr = parent.getBoundingClientRect();
          if (pr.width <= 1 && pr.height <= 1) continue; // skip sr-only
        }

        const fullRange = document.createRange();
        fullRange.selectNodeContents(node);
        for (const r of fullRange.getClientRects()) {
          if (r.width <= 0.5 || r.height <= 0.5) continue;
          if (!lineTops.some((t) => Math.abs(t - r.top) < 4)) {
            lineTops.push(r.top);
          }
        }

        // Check every non-whitespace word for mid-word line breaks.
        for (const match of text.matchAll(/\S+/g)) {
          const start = match.index;
          const word = match[0];
          const wordRange = document.createRange();
          wordRange.setStart(node, start);
          wordRange.setEnd(node, start + word.length);
          const wordTops: number[] = [];
          for (const r of wordRange.getClientRects()) {
            if (r.width <= 0.5 || r.height <= 0.5) continue;
            if (!wordTops.some((t) => Math.abs(t - r.top) < 4)) {
              wordTops.push(r.top);
            }
          }
          if (wordTops.length > 1) {
            brokenWords.push(word);
          }
        }
      }
      lineCount = lineTops.length;
    }

    const backEl = titleGroup?.querySelector<HTMLAnchorElement>('a') ?? null;
    const backRect = backEl ? backEl.getBoundingClientRect() : null;
    const h1Rect = h1 ? h1.getBoundingClientRect() : null;
    const backLink =
      backRect && backRect.width > 0 && backRect.height > 0 && h1Rect
        ? {
            width: Math.round(backRect.width * 10) / 10,
            height: Math.round(backRect.height * 10) / 10,
            bottom: Math.round(backRect.bottom * 10) / 10,
            h1Top: Math.round(h1Rect.top * 10) / 10,
          }
        : null;

    let actions: HeaderSnapshot['actions'] = null;
    if (actionsBox && titleGroup) {
      const ar = actionsBox.getBoundingClientRect();
      const tr = titleGroup.getBoundingClientRect();
      if (ar.width > 0 && ar.height > 0) {
        // Row 1 places actions to the right of titleGroup; row 2 places actions below titleGroup.
        const besideOnRow1 = ar.left >= tr.right - 0.5;
        const belowOnRow2 = ar.top >= tr.bottom - 0.5;
        const onRow2 = !besideOnRow1;
        const overlapsTitle = !besideOnRow1 && !belowOnRow2;
        const targets = [...actionsBox.querySelectorAll<HTMLElement>('a, button')]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              label:
                (el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 32) || el.tagName,
              width: Math.round(r.width * 10) / 10,
              height: Math.round(r.height * 10) / 10,
            };
          })
          .filter((t) => t.width > 0 && t.height > 0);
        actions = {
          onRow2,
          overlapsTitle,
          topGapPx: Math.round((ar.top - tr.bottom) * 10) / 10,
          leftDiffPx: Math.round(Math.abs(ar.left - tr.left) * 10) / 10,
          targets,
        };
      }
    }

    return { overflow, ratio, lineCount, brokenWords, backLink, actions };
  });
}

test.describe('PageHeader title wrapping (K60)', () => {
  test('keeps titles intact, aligns wrapped actions, and preserves 44 px targets across pages at 320 px', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await seedRecords(page, {});
    await page.setViewportSize({ width: 320, height: 700 });

    for (const c of CASES) {
      await page.goto(c.path);
      const heading = page.locator('main header h1').first();
      await expect(heading, `${c.label}: heading visible`).toBeVisible({ timeout: 15_000 });

      await page.evaluate((zoom) => {
        document.documentElement.style.fontSize = zoom === '100%' ? '' : zoom;
      }, c.zoom);

      // Wait two animation frames so WebKit settles reflow after root font-size changes.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );

      const snap = await measureHeader(page);
      const tag = `${c.label} (${c.path} @ 320/${c.zoom})`;

      expect.soft(snap.overflow, `${tag}: horizontal overflow`).toBe(0);
      expect.soft(snap.brokenWords, `${tag}: no mid-word breaks`).toEqual([]);

      if (c.expectSingleLine) {
        expect
          .soft(snap.ratio, `${tag}: title height/lineHeight < 1.6 (single line)`)
          .toBeLessThan(1.6);
      }
      if (c.maxLines !== undefined) {
        expect
          .soft(snap.lineCount, `${tag}: title line count <= ${String(c.maxLines)}`)
          .toBeLessThanOrEqual(c.maxLines);
      }

      if (snap.backLink) {
        expect
          .soft(snap.backLink.width, `${tag}: back link width >= 44`)
          .toBeGreaterThanOrEqual(44);
        expect
          .soft(snap.backLink.height, `${tag}: back link height >= 44`)
          .toBeGreaterThanOrEqual(44);
        if (c.expectBackAboveTitle) {
          expect
            .soft(
              snap.backLink.bottom,
              `${tag}: labelled back link bottom (${String(snap.backLink.bottom)}) <= h1 top (${String(snap.backLink.h1Top)})`,
            )
            .toBeLessThanOrEqual(snap.backLink.h1Top + 0.5);
        }
      } else if (c.expectBackAboveTitle) {
        expect.soft(snap.backLink, `${tag}: expected visible back link`).not.toBeNull();
      }

      if (c.expectActions) {
        expect.soft(snap.actions, `${tag}: expected header actions box`).not.toBeNull();
      }
      if (snap.actions) {
        expect
          .soft(snap.actions.overlapsTitle, `${tag}: actions must not overlap title group`)
          .toBe(false);
        if (c.expectActionsOnRow2) {
          expect.soft(snap.actions.onRow2, `${tag}: actions wrap onto row 2`).toBe(true);
        }
        if (snap.actions.onRow2) {
          expect
            .soft(snap.actions.topGapPx, `${tag}: row-2 actions top >= title group bottom`)
            .toBeGreaterThanOrEqual(-0.5);
          expect
            .soft(
              snap.actions.leftDiffPx,
              `${tag}: row-2 actions left aligns with title group within 1 px`,
            )
            .toBeLessThanOrEqual(1);
        }
        expect
          .soft(snap.actions.targets.length, `${tag}: at least one interactive action target`)
          .toBeGreaterThan(0);
        for (const t of snap.actions.targets) {
          expect
            .soft(t.width, `${tag}: action "${t.label}" width >= 44`)
            .toBeGreaterThanOrEqual(44);
          expect
            .soft(t.height, `${tag}: action "${t.label}" height >= 44`)
            .toBeGreaterThanOrEqual(44);
        }
      }

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
  });
});
