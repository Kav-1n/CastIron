import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { settingsRow, uuid } from './fixtures/progress/records';

interface RectBox {
  readonly left: number;
  readonly right: number;
  readonly width: number;
  readonly height: number;
}

/**
 * UI-muscles responsive geometry, 200% text reflow (WCAG 1.4.4), and CLS = 0 checks.
 */

test.describe('MuscleMap responsive sizing & 200% text reflow (WCAG 1.4.4)', () => {
  test('[TR-1] 200% text on exercise detail at 320x568 causes no map overflow and keeps both figures visible', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/train/exercises/fx:Pullups');
    const map = page.locator('[data-ui="muscle-map"]');
    await map.locator('svg').first().waitFor({ state: 'visible', timeout: 20_000 });

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(150);

    const metrics = await page.evaluate(() => {
      const box = (el: Element): RectBox => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width, height: r.height };
      };
      const doc = document.documentElement;
      const svgs = Array.from(
        document.querySelectorAll<SVGSVGElement>('[data-ui="muscle-map"] svg'),
      ).map(box);
      const captions = Array.from(
        document.querySelectorAll<HTMLElement>('[data-ui="muscle-map"] figcaption'),
      ).map((c) => ({
        text: c.textContent.trim(),
        rect: box(c),
      }));
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        svgs,
        captions,
      };
    });

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.svgs).toHaveLength(2);
    const [front, back] = metrics.svgs as [RectBox, RectBox];
    expect(front.left).toBeGreaterThanOrEqual(0);
    expect(back.left).toBeGreaterThanOrEqual(front.right - 1);
    expect(back.right).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(front.width).toBeGreaterThan(40);
    expect(back.width).toBeGreaterThan(40);

    expect(metrics.captions).toHaveLength(2);
    for (const cap of metrics.captions) {
      expect(cap.rect.left).toBeGreaterThanOrEqual(0);
      expect(cap.rect.right).toBeLessThanOrEqual(metrics.clientWidth + 1);
    }
    expect(metrics.captions.map((c) => c.text)).toEqual(['Front', 'Back']);
  });

  test('[TR-9] 200% text in finish summary sheet at 320x568 causes no map overflow inside sheet body', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const workoutId = uuid();
    const slotKey = uuid();
    const now = Date.now();
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dayText = `${String(today.getFullYear())}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

    await seedRecords(page, {
      settings: [settingsRow({ sex: 'male' })],
      workouts: [
        {
          id: workoutId,
          day: dayText,
          startedAt: now - 1_200_000,
          endedAt: null,
          status: 'active',
          name: 'Pull Session',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: slotKey,
              exerciseId: 'fx:Pullups',
              supersetGroup: null,
              restSec: 90,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: uuid(),
          workoutId,
          exerciseKey: slotKey,
          exerciseId: 'fx:Pullups',
          order: 1000,
          kind: 'working',
          weight: { value: 0, unit: 'kg' },
          reps: 8,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: now - 60_000,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${workoutId}`);
    await page.getByRole('button', { name: /^Finish$/i }).click();

    const dialog = page.getByRole('dialog');
    const sheetMap = dialog.locator('[data-ui="muscle-map"]');
    await sheetMap.locator('svg').first().waitFor({ state: 'visible', timeout: 20_000 });

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(150);

    const metrics = await page.evaluate(() => {
      const box = (el: Element): RectBox => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width, height: r.height };
      };
      const dlg = document.querySelector<HTMLElement>('[role="dialog"]');
      const mapEl = dlg?.querySelector<HTMLElement>('[data-ui="muscle-map"]');
      let bodyEl: HTMLElement | null = mapEl?.parentElement ?? null;
      while (bodyEl && bodyEl !== dlg) {
        const ov = getComputedStyle(bodyEl).overflowY;
        if (ov === 'auto' || ov === 'scroll') break;
        bodyEl = bodyEl.parentElement;
      }
      const container = bodyEl ?? dlg;
      const svgs = Array.from(
        dlg?.querySelectorAll<SVGSVGElement>('[data-ui="muscle-map"] svg') ?? [],
      ).map(box);
      const captions = Array.from(
        dlg?.querySelectorAll<HTMLElement>('[data-ui="muscle-map"] figcaption') ?? [],
      ).map((c) => ({
        text: c.textContent.trim(),
        rect: box(c),
      }));
      const containerRect = container ? box(container) : null;
      const mapRect = mapEl ? box(mapEl) : null;
      const scrollWidthWithMap = container?.scrollWidth ?? 0;
      const containerClientWidth = container?.clientWidth ?? 0;
      let scrollWidthWithoutMap = scrollWidthWithMap;
      if (mapEl && container) {
        const prev = mapEl.style.display;
        mapEl.style.display = 'none';
        scrollWidthWithoutMap = container.scrollWidth;
        mapEl.style.display = prev;
      }
      return {
        scrollWidthWithMap,
        scrollWidthWithoutMap,
        containerClientWidth,
        containerRect,
        mapRect,
        svgs,
        captions,
      };
    });

    // Map adds 0 px of horizontal overflow to the sheet body (any residual scrollWidth is pre-existing outside the map).
    expect(metrics.scrollWidthWithMap).toBeLessThanOrEqual(metrics.scrollWidthWithoutMap);
    expect(metrics.containerRect).not.toBeNull();
    expect(metrics.mapRect).not.toBeNull();
    if (metrics.containerRect && metrics.mapRect) {
      expect(metrics.mapRect.left).toBeGreaterThanOrEqual(metrics.containerRect.left - 1);
      expect(metrics.mapRect.right).toBeLessThanOrEqual(metrics.containerRect.right + 1);
    }
    expect(metrics.svgs).toHaveLength(2);
    const [front, back] = metrics.svgs as [RectBox, RectBox];
    expect(front.left).toBeGreaterThanOrEqual(0);
    expect(back.left).toBeGreaterThanOrEqual(front.right - 1);
    expect(back.right).toBeLessThanOrEqual(321);
    expect(metrics.captions.map((c) => c.text)).toEqual(['Front', 'Back']);
    for (const cap of metrics.captions) {
      expect(cap.rect.left).toBeGreaterThanOrEqual(0);
      expect(cap.rect.right).toBeLessThanOrEqual(321);
    }
  });

  test('[TR-1] desktop figures reach >= 300 px tall at 1440x900 with zero CLS while lazy chunk loads and pass axe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('**/assets/MuscleMapCanvas-*.js', async (route) => {
      await new Promise((r) => setTimeout(r, 350));
      await route.continue();
    });
    await page.addInitScript(() => {
      (window as unknown as { __cls?: number }).__cls = 0;
      if ('PerformanceObserver' in window) {
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as {
              value?: number;
              hadRecentInput?: boolean;
            }[]) {
              if (!entry.hadRecentInput && typeof entry.value === 'number') {
                (window as unknown as { __cls: number }).__cls += entry.value;
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        } catch {
          // layout-shift observer not supported in WebKit
        }
      }
    });

    await page.goto('/train/exercises/fx:Pullups');
    await page
      .locator('[data-ui="muscle-map"] svg')
      .first()
      .waitFor({ state: 'visible', timeout: 20_000 });
    await page.waitForTimeout(200);

    const { svgs, cls } = await page.evaluate(() => {
      const box = (el: Element): RectBox => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width, height: r.height };
      };
      return {
        svgs: Array.from(
          document.querySelectorAll<SVGSVGElement>('[data-ui="muscle-map"] svg'),
        ).map(box),
        cls: (window as unknown as { __cls?: number }).__cls ?? 0,
      };
    });

    expect(svgs).toHaveLength(2);
    const [front, back] = svgs as [RectBox, RectBox];
    expect(front.height).toBeGreaterThanOrEqual(300);
    expect(back.height).toBeGreaterThanOrEqual(300);
    expect(back.left).toBeGreaterThan(front.right);
    expect(cls).toBe(0);

    await expectNoAxeViolations(page);
  });
});
