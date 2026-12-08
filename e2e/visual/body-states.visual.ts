import { expect, test } from '../support/test';
import {
  chunk,
  chunkFailureErrors,
  failRequests,
  settle,
  shoot,
  startSession,
} from './support/capture';
import { TODAY } from './support/profile';
import { captureSmall } from './support/small';

/**
 * @body (Q3-4) states, dark: Numbers-light across the screens that show numbers, 320 px and 200% text, and the
 * onboarding steps whose chunk fails (they fall back to the route error screen).
 */

captureSmall('body', [
  { slug: 'body', path: '/body', known: ['Q3-4 /body "Measurements" title at 320 with 200% text'] },
  { slug: 'targets', path: '/targets' },
  { slug: 'check-in', path: '/check-in' },
  { slug: 'welcome', path: '/welcome' },
  { slug: 'onboarding-profile', path: '/onboarding/profile' },
  { slug: 'onboarding-program', path: '/onboarding/program' },
]);

/** Screens with numbers (weight, calories, scores), captured with Numbers-light on. */
const NUMBERS_LIGHT = [
  ['today', '/today', 'shell'],
  ['more', '/more', 'shell'],
  ['food-day', `/food/${TODAY}`, 'food'],
  ['train', '/train', 'train'],
  ['progress', '/progress', 'train'],
  ['progress-nutrition', '/progress/nutrition', 'train'],
  ['body', '/body', 'body'],
  ['check-in', '/check-in', 'body'],
  ['targets', '/targets', 'body'],
] as const;

test.describe('@body states: Numbers-light', () => {
  test('numbers-light across the screens with numbers', async ({ page }, info) => {
    await startSession(page, {
      profile: 'seeded',
      theme: 'dark',
      settings: { wellbeing: { numbersLight: true } },
    });
    for (const [slug, path, area] of NUMBERS_LIGHT) {
      await page.goto(path);
      await settle(page);
      await shoot(page, info, {
        area,
        slug,
        state: 'numbers-light',
        theme: 'dark',
        profile: 'seeded',
        note: 'Numbers-light on (Settings > Wellbeing): weight and calorie figures are softened or hidden.',
      });
    }
  });
});

test.describe('@body states: onboarding step chunk fails', () => {
  test.use({ allowedConsoleErrors: chunkFailureErrors('ProfileFields', 'ProgramOnboardingStep') });

  for (const [step, name] of [
    ['profile', 'ProfileFields'],
    ['program', 'ProgramOnboardingStep'],
  ] as const) {
    test(`onboarding ${step} when ${name} fails`, async ({ page }, info) => {
      await startSession(page, { profile: 'empty', theme: 'dark' });
      await failRequests(page, chunk(name));
      await page.goto(`/onboarding/${step}`);
      await expect(page.getByRole('button', { name: /Try again/i }).first()).toBeVisible({
        timeout: 30_000,
      });
      await settle(page, { ready: false, loading: true });
      await shoot(page, info, {
        area: 'body',
        slug: `onboarding-${step}`,
        state: 'error-chunk',
        theme: 'dark',
        profile: 'empty',
        known: [`Q3-4 onboarding ${name} chunk failure falls back to the route error screen`],
        note: `The ${name} chunk failed to load.`,
      });
    });
  }
});
