import type { Page } from '@playwright/test';
import { createAccountViaUi, uniqueCredentials } from './support/accounts';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * B16-UIKIT2: UI-kit fixes for Tabs (R-m4), Banner (Q3F-1s nit 5), and Dialog safe-area insets (Q3F-1s nit 6).
 */

test.use({ serviceWorkers: 'block' });

const RETURNING = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

function todayIso(): string {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function waitTwoFrames(page: Page): Promise<void> {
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
}

test.describe('B16-UIKIT2: Tabs active-tab scroll after focus settles (R-m4)', () => {
  for (const width of [390, 320] as const) {
    const height = width === 390 ? 844 : 568;
    test(`Ways to add food tabs clear the fade at ${String(width)}x${String(height)} 200%`, async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, RETURNING);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/food/${todayIso()}/add?tab=search`);

      const tabList = page.getByRole('tablist', { name: 'Ways to add food' });
      await expect(tabList).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await waitTwoFrames(page);

      // Click Quick first from Search (the R-m4 path where QuickAddForm's autofocus ran after the initial scroll),
      // then walk every tab in the list.
      for (const name of ['Quick', 'Search', 'Recent', 'Frequent', 'Mine', 'Quick'] as const) {
        await tabList.getByRole('tab', { name }).click();
        await waitTwoFrames(page);
        await page.waitForTimeout(100);

        const metrics = await tabList.evaluate((list) => {
          const selected = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
          if (!selected) return null;
          const lr = list.getBoundingClientRect();
          const tr = selected.getBoundingClientRect();
          const rootPx =
            Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          const fadePad = Math.ceil(2 * rootPx) + 4;
          const pad = Math.min(fadePad, Math.max(0, Math.floor((lr.width - tr.width) / 2)));
          const maxScroll = Math.max(0, list.scrollWidth - list.clientWidth);
          return {
            selectedText: selected.textContent.trim(),
            scrollLeft: list.scrollLeft,
            maxScroll,
            overflowLeft: maxScroll > 1 && list.scrollLeft > 1,
            overflowRight: maxScroll > 1 && list.scrollLeft < maxScroll - 1,
            listLeft: lr.left,
            listRight: lr.right,
            tabLeft: tr.left,
            tabRight: tr.right,
            pad,
          };
        });

        expect(metrics, `tab metrics for ${name}`).not.toBeNull();
        if (!metrics) continue;
        const info = `${name} @ ${String(width)}px: ${JSON.stringify(metrics)}`;
        expect(metrics.selectedText, info).toBe(name);
        expect(metrics.tabLeft, info).toBeGreaterThanOrEqual(metrics.listLeft - 1);
        expect(metrics.tabRight, info).toBeLessThanOrEqual(metrics.listRight + 1);
        if (metrics.overflowLeft) {
          expect(metrics.tabLeft, info).toBeGreaterThanOrEqual(metrics.listLeft + metrics.pad - 1);
        }
        if (metrics.overflowRight) {
          expect(metrics.tabRight, info).toBeLessThanOrEqual(metrics.listRight - metrics.pad + 1);
        }
      }
    });
  }
});

test.describe('B16-UIKIT2: Banner narrow wrapping (Q3F-1s nit 5)', () => {
  test('danger banner breaks only at spaces or a visible hyphen at 320x568 200% and stays a row at 390x844', async ({
    page,
  }, testInfo) => {
    test.slow();
    const creds = uniqueCredentials(testInfo, { prefix: 'b16-bnr' });
    await seedRecords(page, RETURNING);
    await createAccountViaUi(page, creds, { testInfo, ipSlot: 0 });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/account/delete');
    const banner = page.locator('[data-ui="banner"]').first();
    await expect(banner).toBeVisible({ timeout: 15_000 });

    // At 390x844 with 100% text the banner keeps its horizontal row layout.
    const rowDir = await banner.evaluate((el) => getComputedStyle(el).flexDirection);
    expect(rowDir).toBe('row');

    // At 320x568 with 200% text, stack the icon and break words only at spaces or a visible hyphen.
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await waitTwoFrames(page);

    const check = await banner.evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const unhyphenatedBreaks: { word: string; lines: string[] }[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const txt = node.textContent ?? '';
        if (!txt.trim()) continue;
        const re = /\S+/g;
        let match: RegExpExecArray | null;
        while ((match = re.exec(txt)) !== null) {
          const word = match[0];
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + word.length);
          const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
          const tops = new Set(rects.map((r) => Math.round(r.top)));
          if (tops.size <= 1) continue;
          const byLine = new Map<number, string>();
          for (let i = 0; i < word.length; i += 1) {
            const cr = document.createRange();
            cr.setStart(node, match.index + i);
            cr.setEnd(node, match.index + i + 1);
            const r = cr.getClientRects()[0];
            if (!r || r.width <= 0) continue;
            const y = Math.round(r.top);
            byLine.set(y, (byLine.get(y) ?? '') + (word[i] ?? ''));
          }
          const lines = Array.from(byLine.values());
          const badBreak = lines.slice(0, -1).some((frag) => !frag.endsWith('-'));
          if (badBreak) unhyphenatedBreaks.push({ word, lines });
        }
      }
      return {
        flexDirection: getComputedStyle(el).flexDirection,
        unhyphenatedBreaks,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(check.flexDirection).toBe('column');
    expect(
      check.unhyphenatedBreaks,
      `unhyphenated word splits: ${JSON.stringify(check.unhyphenatedBreaks)}`,
    ).toEqual([]);
    expect(check.docOverflow).toBeLessThanOrEqual(1);
  });
});

test.describe('B16-UIKIT2: Dialog safe-area insets (Q3F-1s nit 6)', () => {
  async function setSafeInsets(
    page: Page,
    insets: { top: number; right: number; bottom: number; left: number },
  ): Promise<void> {
    await page.evaluate((ins) => {
      const s = document.documentElement.style;
      s.setProperty('--safe-top', `${String(ins.top)}px`);
      s.setProperty('--safe-right', `${String(ins.right)}px`);
      s.setProperty('--safe-bottom', `${String(ins.bottom)}px`);
      s.setProperty('--safe-left', `${String(ins.left)}px`);
    }, insets);
    await waitTwoFrames(page);
  }

  async function measureDialog(page: Page) {
    return page.evaluate(() => {
      const dlg = document.querySelector<HTMLElement>('[data-ui="dialog"]');
      if (!dlg) return null;
      const r = dlg.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    });
  }

  test('AlertDialog and ModalDialog stay inside --safe-* insets and match zero-inset boxes', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING);

    // 1. AlertDialog (/diagnostics -> Clear caches), at 200% text in landscape so height hits the ceiling too.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/diagnostics');
    await expect(page.getByRole('heading', { level: 1, name: /Diagnostics/i })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Clear caches' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();

    await setSafeInsets(page, { top: 0, right: 0, bottom: 0, left: 0 });
    const alertZeroP = await measureDialog(page);
    expect(alertZeroP).not.toBeNull();
    if (alertZeroP) {
      expect(alertZeroP.left).toBeCloseTo(16, 0);
      expect(alertZeroP.right).toBeCloseTo(374, 0);
    }

    await setSafeInsets(page, { top: 59, right: 0, bottom: 34, left: 0 });
    const alertInsetP = await measureDialog(page);
    expect(alertInsetP).not.toBeNull();
    if (alertInsetP && alertZeroP) {
      expect(alertInsetP.top).toBeGreaterThanOrEqual(58.5);
      expect(alertInsetP.bottom).toBeLessThanOrEqual(844 - 34 + 0.5);
      expect(alertInsetP.left).toBeGreaterThanOrEqual(15.5);
      expect(alertInsetP.right).toBeLessThanOrEqual(390 - 16 + 0.5);
      // Shifted down into the safe-area center (top 59 vs bottom 34 -> +12.5 px).
      expect(alertInsetP.top).toBeGreaterThan(alertZeroP.top + 10);
    }

    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await setSafeInsets(page, { top: 0, right: 47, bottom: 21, left: 47 });
    const alertInsetL = await measureDialog(page);
    expect(alertInsetL).not.toBeNull();
    if (alertInsetL) {
      expect(alertInsetL.left).toBeGreaterThanOrEqual(46.5);
      expect(alertInsetL.right).toBeLessThanOrEqual(844 - 47 + 0.5);
      expect(alertInsetL.top).toBeGreaterThanOrEqual(15.5);
      expect(alertInsetL.bottom).toBeLessThanOrEqual(390 - 21 + 0.5);
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();

    // 2. ModalDialog (? -> Keyboard shortcuts), tall enough to hit max-height in both portrait and landscape.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible({
      timeout: 15_000,
    });
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();

    await setSafeInsets(page, { top: 0, right: 0, bottom: 0, left: 0 });
    const modalZeroP = await measureDialog(page);
    expect(modalZeroP).not.toBeNull();
    if (modalZeroP) {
      expect(modalZeroP.left).toBeCloseTo(16, 0);
      expect(modalZeroP.right).toBeCloseTo(374, 0);
      expect(modalZeroP.height).toBeCloseTo(759.6, 0);
      expect(modalZeroP.top).toBeCloseTo(42.2, 0);
    }

    await setSafeInsets(page, { top: 59, right: 0, bottom: 34, left: 0 });
    const modalInsetP = await measureDialog(page);
    expect(modalInsetP).not.toBeNull();
    if (modalInsetP) {
      expect(modalInsetP.top).toBeGreaterThanOrEqual(58.5);
      expect(modalInsetP.bottom).toBeLessThanOrEqual(844 - 34 + 0.5);
      expect(modalInsetP.left).toBeGreaterThanOrEqual(15.5);
      expect(modalInsetP.right).toBeLessThanOrEqual(390 - 16 + 0.5);
    }

    await page.setViewportSize({ width: 844, height: 390 });
    await setSafeInsets(page, { top: 0, right: 0, bottom: 0, left: 0 });
    const modalZeroL = await measureDialog(page);
    expect(modalZeroL).not.toBeNull();
    if (modalZeroL) {
      expect(modalZeroL.height).toBeCloseTo(351, 0);
      expect(modalZeroL.top).toBeCloseTo(19.5, 0);
      expect(modalZeroL.left).toBeCloseTo(162, 0);
      expect(modalZeroL.right).toBeCloseTo(682, 0);
    }

    await setSafeInsets(page, { top: 0, right: 47, bottom: 21, left: 47 });
    const modalInsetL = await measureDialog(page);
    expect(modalInsetL).not.toBeNull();
    if (modalInsetL) {
      expect(modalInsetL.left).toBeGreaterThanOrEqual(46.5);
      expect(modalInsetL.right).toBeLessThanOrEqual(844 - 47 + 0.5);
      expect(modalInsetL.top).toBeGreaterThanOrEqual(15.5);
      expect(modalInsetL.bottom).toBeLessThanOrEqual(390 - 21 + 0.5);
    }
  });
});
