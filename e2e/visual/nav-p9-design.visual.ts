import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/test';
import { setTextScale, settle, startSession, type Theme } from './support/capture';
import { TODAY } from './support/profile';

/**
 * NAV-A Part 1 (throwaway, on Kav1n/nav-p9-design only): the P9 "+" design sheet. For each phone tab root, at 390x844
 * and 320x568, light and dark, 100% and 200% text, it saves the header with the menu closed and open into
 * `.shots/NAV-P9-design/` and records fit measurements in `.shots/NAV-P9-design/metrics.json`.
 *   nice -n 10 timeout 3600 npx playwright test -c e2e/visual/playwright.visual.config.ts \
 *     e2e/visual/nav-p9-design.visual.ts --project=iphone-webkit --workers=1
 */

const ROOT = join(process.cwd(), '.shots', 'NAV-P9-design');

const TABS = [
  { id: 'today', path: '/today', open: 'button[data-phone-add]' },
  { id: 'food', path: `/food/${TODAY}`, open: 'role=button[name="Add food"]' },
  { id: 'train', path: '/train', open: 'button[data-phone-add]' },
  { id: 'progress', path: '/progress', open: 'button[data-phone-add]' },
  { id: 'more', path: '/more', open: 'button[data-phone-add]' },
] as const;

const SIZES = [
  { id: '390', width: 390, height: 844 },
  { id: '320', width: 320, height: 568 },
] as const;

const THEMES: readonly Theme[] = ['light', 'dark'];

interface Metric {
  readonly name: string;
  readonly hScroll: boolean;
  readonly hScrollBy: readonly string[];
  readonly headerOverflow: readonly string[];
  readonly smallTargets: readonly string[];
  readonly overlaps: readonly string[];
  readonly titleClipped: boolean;
  readonly headerRows: number;
  readonly headerHeight: number;
  readonly sheet?: {
    readonly hScroll: boolean;
    readonly width: number;
    readonly overflow: readonly string[];
  };
}

const metrics: Metric[] = [];

async function measure(page: Page, name: string, withSheet: boolean): Promise<Metric> {
  return page.evaluate(
    ({ name, withSheet }) => {
      const vw = window.innerWidth;
      const header = document.querySelector('main header');
      const hBox = header?.getBoundingClientRect();
      const controls = header
        ? [...header.querySelectorAll<HTMLElement>('a, button, [data-header-status] > *')].filter(
            (el) => el.getClientRects().length > 0,
          )
        : [];
      const label = (el: Element) =>
        (el.getAttribute('aria-label') ?? el.textContent ?? el.localName).trim().slice(0, 40);
      const headerOverflow: string[] = [];
      const smallTargets: string[] = [];
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        if (r.left < -0.5 || r.right > vw + 0.5)
          headerOverflow.push(`${label(el)} ${Math.round(r.left)}-${Math.round(r.right)}`);
        if (
          (el.localName === 'a' || el.localName === 'button') &&
          (r.width < 43.5 || r.height < 43.5)
        )
          smallTargets.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      const h1 = header?.querySelector('h1');
      const interactive = controls.filter(
        (el) => el.localName === 'a' || el.localName === 'button',
      );
      const overlaps: string[] = [];
      const boxes = [...(h1 ? [h1] : []), ...interactive].map((el) => ({
        el,
        r: el.getBoundingClientRect(),
      }));
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (x > 1 && y > 1) overlaps.push(`${label(a.el)} / ${label(b.el)}`);
        }
      const titleClipped = h1 ? h1.scrollWidth > h1.clientWidth + 1 : true;
      const tops = new Set(
        interactive
          .concat(h1 ? [h1] : [])
          .map((el) => Math.round(el.getBoundingClientRect().top / 8)),
      );
      let sheet: Metric['sheet'];
      if (withSheet) {
        const s = document.querySelector<HTMLElement>('[data-ui="sheet"]');
        if (s) {
          const sr = s.getBoundingClientRect();
          const body = s.querySelector<HTMLElement>('.overflow-y-auto');
          const br = (body ?? s).getBoundingClientRect();
          const overflow = [...(body ?? s).querySelectorAll<HTMLElement>('*')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && (r.left < br.left - 0.5 || r.right > br.right + 0.5);
            })
            .map((el) => `${el.localName} ${label(el)}`);
          sheet = {
            hScroll: body ? body.scrollWidth > body.clientWidth + 1 : false,
            width: Math.round(sr.width),
            overflow,
          };
        }
      }
      return {
        name,
        hScroll: document.documentElement.scrollWidth > vw + 1,
        hScrollBy: [...document.querySelectorAll<HTMLElement>('main *')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const parent = el.parentElement?.getBoundingClientRect();
            return r.right > vw + 0.5 && (!parent || parent.right <= vw + 0.5);
          })
          .slice(0, 3)
          .map(
            (el) =>
              `${el.localName}${el.closest('header') ? ' (header)' : ''} ${label(el).slice(0, 24)}`,
          ),
        headerOverflow,
        smallTargets,
        overlaps,
        titleClipped,
        headerRows: tops.size,
        headerHeight: Math.round(hBox?.height ?? 0),
        ...(sheet ? { sheet } : {}),
      };
    },
    { name, withSheet },
  );
}

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(ROOT, { recursive: true });
  await page.screenshot({ path: join(ROOT, `${name}.png`), animations: 'disabled' });
}

for (const tab of TABS) {
  for (const size of SIZES) {
    for (const theme of THEMES) {
      test(`@p9 ${tab.id} ${size.id} ${theme}`, async ({ page }, info) => {
        test.skip(info.project.name !== 'iphone-webkit', 'phone design sheet');
        await page.setViewportSize({ width: size.width, height: size.height });
        await startSession(page, { profile: 'seeded', theme });
        await page.goto(tab.path);
        await settle(page);
        for (const scale of [1, 2] as const) {
          const base = `${tab.id}-${size.id}-${theme}-${String(scale * 100)}`;
          if (scale === 2 && tab.id === 'food') {
            await page.goto(tab.path);
            await settle(page);
          }
          await setTextScale(page, scale);
          await page.evaluate(() => window.scrollTo(0, 0));
          await settle(page);
          await shot(page, `${base}-closed`);
          metrics.push(await measure(page, `${base}-closed`, false));
          await page.locator(tab.open).first().click();
          if (tab.id === 'food') {
            await page.waitForURL(/\/add/);
            await settle(page);
            await setTextScale(page, scale);
            await settle(page);
            await shot(page, `${base}-open`);
            metrics.push(await measure(page, `${base}-open`, false));
          } else {
            await expect(page.locator('[data-ui="sheet"]')).toBeVisible();
            await settle(page, { ready: '[data-ui="sheet"] [role="group"]' });
            await shot(page, `${base}-open`);
            metrics.push(await measure(page, `${base}-open`, true));
            await page.keyboard.press('Escape');
            await expect(page.locator('[data-ui="sheet"]')).toBeHidden();
            await expect(page.locator(tab.open).first()).toBeFocused();
          }
        }
        writeFileSync(
          join(ROOT, 'metrics', `${tab.id}-${size.id}-${theme}.json`),
          JSON.stringify(
            metrics.filter((m) => m.name.startsWith(`${tab.id}-${size.id}-${theme}-`)),
            null,
            2,
          ),
        );
      });
    }
  }
}

test.beforeAll(() => {
  mkdirSync(join(ROOT, 'metrics'), { recursive: true });
});
