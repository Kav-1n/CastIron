import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../support/test';
import { settle, startSession, type Theme } from './support/capture';
import { IDS, TODAY, type ProfileName } from './support/profile';

/**
 * @readme: the README screenshot set (Q3 deliverable 1, item 6): at most 12 first-screen JPEGs, each at most 200 KB,
 * mixing iPhone and desktop and both themes, written to `docs/design/screenshots/<screen>-<size>.jpg`. Runs only with
 * `Q3_README=1`; otherwise every test skips, so the capture run never rewrites tracked files. Alt text for each image
 * is in `docs/qa/Q3-capture.md`.
 */

const OUT = join(process.cwd(), 'docs', 'design', 'screenshots');
const MAX_BYTES = 200 * 1024;

interface ReadmeShot {
  readonly screen: string;
  readonly path: string;
  readonly theme: Theme;
  readonly project: 'iphone-webkit' | 'desktop-chromium';
  readonly profile?: Exclude<ProfileName, 'empty'>;
}

const SET: readonly ReadmeShot[] = [
  { screen: 'today', path: '/today', theme: 'dark', project: 'iphone-webkit' },
  { screen: 'food-diary', path: `/food/${TODAY}`, theme: 'light', project: 'iphone-webkit' },
  {
    screen: 'workout-logger',
    path: `/train/workout/${IDS.activeWorkout}`,
    theme: 'dark',
    project: 'iphone-webkit',
    profile: 'active',
  },
  { screen: 'strength', path: '/progress/strength', theme: 'light', project: 'iphone-webkit' },
  { screen: 'body', path: '/body', theme: 'dark', project: 'iphone-webkit' },
  {
    screen: 'food-search',
    path: `/food/${TODAY}/add?tab=recent`,
    theme: 'light',
    project: 'iphone-webkit',
  },
  { screen: 'today', path: '/today', theme: 'light', project: 'desktop-chromium' },
  { screen: 'food-diary', path: `/food/${TODAY}`, theme: 'dark', project: 'desktop-chromium' },
  {
    screen: 'workout-logger',
    path: `/train/workout/${IDS.activeWorkout}`,
    theme: 'light',
    project: 'desktop-chromium',
    profile: 'active',
  },
  { screen: 'progress', path: '/progress', theme: 'dark', project: 'desktop-chromium' },
  {
    screen: 'routine-editor',
    path: `/train/routines/${IDS.routines[0]}`,
    theme: 'light',
    project: 'desktop-chromium',
  },
  { screen: 'check-in', path: '/check-in', theme: 'dark', project: 'desktop-chromium' },
];

test.describe('@readme screenshot set', () => {
  for (const shot of SET) {
    const size = shot.project === 'iphone-webkit' ? 'iphone' : 'desktop';
    test(`${shot.screen}-${size}`, async ({ page }, info) => {
      test.skip(
        process.env.Q3_README !== '1',
        'Set Q3_README=1 to refresh docs/design/screenshots.',
      );
      test.skip(info.project.name !== shot.project, `Captured on ${shot.project}.`);
      await startSession(page, { profile: shot.profile ?? 'seeded', theme: shot.theme });
      await page.goto(shot.path);
      await settle(page);
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      let image: Buffer | null = null;
      // Device pixels first (the iPhone at 2x); CSS pixels only if no quality fits the 200 KB budget.
      const attempts = [
        ...[80, 70, 60].map((quality) => ({ quality, scale: 'device' as const })),
        ...[80, 70].map((quality) => ({ quality, scale: 'css' as const })),
      ];
      for (const attempt of attempts) {
        image = await page.screenshot({ type: 'jpeg', animations: 'disabled', ...attempt });
        if (image.byteLength <= MAX_BYTES) break;
      }
      expect(image).not.toBeNull();
      expect(image?.byteLength ?? Infinity).toBeLessThanOrEqual(MAX_BYTES);
      mkdirSync(OUT, { recursive: true });
      if (image !== null) writeFileSync(join(OUT, `${shot.screen}-${size}.jpg`), image);
    });
  }
});
