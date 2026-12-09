import { installOffStubs, OFF_FOUND_CODE, OFF_NOT_FOUND_CODE } from '../fixtures/nutrition/off';
import { expect, test } from '../support/test';
import { chunk, holdRequests, settle, shoot, startSession, type ShotInfo } from './support/capture';
import { TODAY } from './support/profile';
import { captureSmall } from './support/small';

/**
 * @food (Q3-2) states, dark: 320 px and 200% text (the sticky diary header), long content, the diary while it loads
 * (K61, K66), search results and no results (online and offline), the entry sheet, the scanner's manual entry, the Open Food Facts consent card, not found and a failed lookup.
 */

const DAY = `/food/${TODAY}`;

captureSmall('food', [
  { slug: 'food-day', path: DAY },
  {
    slug: 'food-day-scrolled',
    path: DAY,
    before: async (page) => {
      await page.evaluate(() => {
        window.scrollTo(0, 420);
      });
    },
    screenOnly: true,
    note: 'Scrolled 420 px: the sticky diary header over the entries.',
    known: ['Q3-2 /food sticky header at 390 with 200% text'],
  },
  { slug: 'food-day-add-search', path: `${DAY}/add?tab=search` },
  { slug: 'food-day-add-quick', path: `${DAY}/add?tab=quick` },
  { slug: 'food-library-foods', path: '/food/library/foods' },
  { slug: 'food-library-recipes-new', path: '/food/library/recipes/new' },
]);

function info(state: string, note: string, extra: Partial<ShotInfo> = {}): ShotInfo {
  return {
    area: 'food',
    slug: 'food-day',
    state,
    theme: 'dark',
    profile: 'seeded',
    note,
    ...extra,
  };
}

test.describe('@food states', () => {
  test('long content: 25 entries with long names', async ({ page }, testInfo) => {
    await startSession(page, { profile: 'long', theme: 'dark' });
    await page.goto(DAY);
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('long', 'Today with 25 extra entries with long names.', { profile: 'long' }),
    );
    await page.goto(`${DAY}/add?tab=recent`);
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('long', 'Recent foods with long names.', {
        slug: 'food-day-add-recent',
        profile: 'long',
      }),
    );
  });

  test('the diary while it loads (skeletons)', async ({ page }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    // The diary's day and week skeletons show while their queries run (K61, K66). Holding the diary chunk shows the
    // route's own pending state first; releasing it and catching the first frame with a skeleton shows the diary's.
    const gate = await holdRequests(page, chunk('DiaryPage'));
    await page.goto(DAY);
    await gate.requested;
    await settle(page, { ready: false, loading: true });
    await shoot(
      page,
      testInfo,
      info('loading-chunk', 'The diary chunk is held: the route pending state.', {
        screenOnly: true,
      }),
    );
    gate.release();
    const skeleton = page.locator('[role="status"][aria-label^="Loading this day"]').first();
    const caught = await skeleton
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (caught) {
      await shoot(
        page,
        testInfo,
        info(
          'loading',
          "The diary's own loading skeletons (Loading this day's totals / Loading this day).",
          {
            screenOnly: true,
            known:
              testInfo.project.name === 'desktop-chromium'
                ? ['Q3-2 K66 desktop diary during its loading skeleton']
                : ['Q3-2 K61 water panel while the diary loads'],
          },
        ),
      );
    } else {
      testInfo.annotations.push({
        type: 'q3-uncaptured',
        description: 'diary skeleton resolved before the first frame could be captured',
      });
    }
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('loaded-after-skeleton', 'The same diary once loaded, to compare.', {
        screenOnly: true,
      }),
    );
  });

  test('search results, no results, and an entry sheet', async ({ page }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await page.goto(`${DAY}/add?tab=search`);
    await settle(page);
    const search = page.getByRole('searchbox').or(page.getByRole('combobox')).first();
    await search.fill('chicken');
    await expect(page.getByText(/Chicken, broilers/).first()).toBeVisible({ timeout: 20_000 });
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('results', 'Search results for "chicken".', { slug: 'food-day-add-search' }),
    );
    await search.fill('zorblatquux');
    await expect(page.getByText(/No local matches/i).first()).toBeVisible({ timeout: 20_000 });
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('no-results', 'No local matches.', { slug: 'food-day-add-search' }),
    );

    await page.context().setOffline(true);
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('no-results-offline', 'No local matches while offline (Open Food Facts disabled).', {
        slug: 'food-day-add-search',
      }),
    );
    await page.context().setOffline(false);

    await page.goto(DAY);
    await settle(page);
    await page
      .getByRole('button', { name: /Bananas, ripe|Oats|Cereals, oats|Yogurt/ })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await settle(page, { ready: false });
    await shoot(page, testInfo, info('sheet-entry', 'The entry edit sheet.', { screenOnly: true }));
  });
});

test.describe('@food states: the scanner and Open Food Facts', () => {
  // Open Food Facts is stubbed to fail or to not know a code on purpose; the browser logs the failed or non-2xx fetch
  // with the stubbed openfoodfacts.org URL, so the allowance matches only that host (as nutrition-scan.spec does).
  test.use({ allowedConsoleErrors: [/openfoodfacts\.org/] });

  test('manual entry, the consent card, not found and a failed lookup', async ({
    page,
    context,
  }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await installOffStubs(context, { [OFF_FOUND_CODE]: 'serverError' });
    const scan = (state: string, note: string) =>
      shoot(page, testInfo, info(state, note, { slug: 'food-day-scan', screenOnly: true }));
    const field = page.getByRole('textbox', { name: 'Barcode number' });
    const lookUp = async (code: string) => {
      await field.fill(code);
      await field.press('Enter');
    };

    await page.goto(`${DAY}/scan`);
    await expect(field).toBeVisible({ timeout: 20_000 });
    await settle(page, { ready: false });
    await scan(
      'manual',
      'No camera in the capture browser: the scanner opens with the barcode field.',
    );

    await lookUp(OFF_NOT_FOUND_CODE);
    const consent = page.getByTestId('off-consent');
    await expect(consent).toBeVisible({ timeout: 20_000 });
    await settle(page, { ready: false });
    await scan(
      'consent',
      'A code that is not in the bundled data: the Open Food Facts consent card.',
    );
    await consent.getByRole('button', { name: 'Look up once' }).click();
    const card = page.getByTestId('scan-card');
    await expect(card.getByRole('heading', { name: /wasn't found/ })).toBeVisible({
      timeout: 20_000,
    });
    await settle(page, { ready: false });
    await scan('not-found', 'Open Food Facts does not know the code.');

    // A result card replaces the scanner; Scan again brings the barcode field back.
    await card.getByRole('button', { name: 'Scan again' }).click();
    await lookUp(OFF_FOUND_CODE);
    await page.getByTestId('off-consent').getByRole('button', { name: 'Look up once' }).click();
    await expect(card).toContainText("Couldn't reach Open Food Facts", { timeout: 20_000 });
    await settle(page, { ready: false });
    await scan('error', 'Open Food Facts answers 503 (stubbed): the calm failure with Try again.');
  });
});

test.describe('@food states: Multi-Add', () => {
  test('Multi-Add: the list, then its review', async ({ page }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await page.goto(`${DAY}/add?tab=quick`);
    await settle(page);
    await page.getByRole('radio', { name: 'Multi-Add' }).click();
    const foods = page.getByRole('textbox', { name: 'Foods' });
    await expect(foods).toBeVisible({ timeout: 10_000 });
    await foods.fill('2 eggs\n1 banana\n150 g rice\n200 ml milk');
    await settle(page);
    const multi = (state: string, note: string) =>
      shoot(page, testInfo, info(state, note, { slug: 'food-day-add-quick', screenOnly: true }));
    await multi('multi-add', 'Multi-Add with four lines typed.');
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Foods to review' })).toBeVisible({
      timeout: 20_000,
    });
    await settle(page);
    await multi('multi-add-review', 'Multi-Add review: each line matched to a food.');
  });
});
