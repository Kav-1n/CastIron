import type { Page } from '@playwright/test';
import { test } from '../../support/test';
import { setTextScale, settle, shoot, startSession, type Area } from './capture';
import type { ProfileName, ProfileOptions } from './profile';

/**
 * Small-screen and large-text captures (Q3 deliverable 1, item 3), iPhone WebKit only, dark: each route at 320x568
 * (`small`), at 320x568 with 200% text (`text200`, WCAG 1.4.4/1.4.10) and at 390x844 with 200% text. The iPhone
 * project runs with `bypassCSP` (see the config), which the 200% captures need anyway: they set the root font size
 * from the test.
 */
export const SMALL_SIZES = [
  { state: 'small', width: 320, height: 568, scale: 1 },
  { state: 'text200', width: 320, height: 568, scale: 2 },
  { state: 'text200', width: 390, height: 844, scale: 2 },
] as const;

export interface SmallCapture {
  readonly slug: string;
  readonly path: string;
  readonly ready?: string | false;
  readonly note?: string;
  readonly known?: readonly string[];
  /** Runs after the text scale is applied and the page settles (scroll to a header, open a tab). */
  readonly before?: (page: Page) => Promise<void>;
  /** Capture the visible screen only (for `before` that scrolls). */
  readonly screenOnly?: boolean;
}

export function captureSmall(
  area: Area,
  routes: readonly SmallCapture[],
  profile: Exclude<ProfileName, 'empty'> = 'seeded',
  options: ProfileOptions = {},
): void {
  test.describe(`@${area} small and 200% text`, () => {
    for (const route of routes) {
      test(`${route.slug} small`, async ({ page }, info) => {
        test.skip(
          info.project.name !== 'iphone-webkit',
          'Phone sizes are captured on the iPhone project.',
        );
        await startSession(page, { profile, theme: 'dark', ...options });
        const ready = route.ready === undefined ? {} : { ready: route.ready };
        for (const size of SMALL_SIZES) {
          await page.setViewportSize({ width: size.width, height: size.height });
          await page.goto(route.path);
          await settle(page, ready);
          await setTextScale(page, size.scale);
          await settle(page, ready);
          if (route.before !== undefined) {
            await route.before(page);
            await settle(page, ready);
          }
          await shoot(page, info, {
            area,
            slug: route.slug,
            state: size.state,
            theme: 'dark',
            profile,
            ...(route.note === undefined ? {} : { note: route.note }),
            ...(route.known === undefined || size.scale === 1 ? {} : { known: route.known }),
            ...(route.screenOnly === true ? { screenOnly: true } : {}),
          });
        }
      });
    }
  });
}
