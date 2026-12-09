import type { Page } from '@playwright/test';
import { test } from '../../support/test';
import { setTheme, settle, shoot, startSession, THEMES, type Area } from './capture';

/**
 * Route captures (Q3 deliverable 1, item 2): every route of `docs/design/ia.md` §2, loaded (the `seeded` profile)
 * and empty (a first run), in light and dark, on the project's size (iPhone 390x844, desktop 1440x900).
 * One test per route and profile; it seeds once and captures both themes.
 */
export interface RouteCapture {
  /** File-name slug (`food-day-add-quick`). */
  readonly slug: string;
  /** Path to open. */
  readonly path: string;
  /** Profiles to capture; both by default. */
  readonly profiles?: readonly ('seeded' | 'empty')[];
  /** What to wait for before the shot (default `h1`; see `settle`). */
  readonly ready?: string | false;
  readonly note?: string;
  readonly known?: readonly string[];
  /** Runs after the page settles and before the shot (open a tab, scroll). */
  readonly before?: (page: Page) => Promise<void>;
}

export function captureRoutes(area: Area, routes: readonly RouteCapture[]): void {
  test.describe(`@${area} routes`, () => {
    for (const route of routes) {
      for (const profile of route.profiles ?? (['seeded', 'empty'] as const)) {
        test(`${route.slug} ${profile}`, async ({ page }, info) => {
          await startSession(page, { profile, theme: 'light' });
          for (const theme of THEMES) {
            await setTheme(page, theme);
            await page.goto(route.path);
            await settle(page, route.ready === undefined ? {} : { ready: route.ready });
            if (route.before !== undefined) {
              await route.before(page);
              await settle(page, route.ready === undefined ? {} : { ready: route.ready });
            }
            await shoot(page, info, {
              area,
              slug: route.slug,
              state: profile === 'seeded' ? 'loaded' : 'empty',
              theme,
              profile,
              ...(route.note === undefined ? {} : { note: route.note }),
              ...(route.known === undefined ? {} : { known: route.known }),
            });
          }
        });
      }
    }
  });
}
