import { localDay } from './fixtures/nutrition/records';
import { expect, test } from './support/test';

/**
 * K65: a query typed while the food database is still loading is answered again when the database is ready, without
 * the user touching the box. The catalog's bundle fetch is held back until the empty answer has been shown, then
 * released.
 */

// page.route can't see requests a service worker makes; keep the worker out so the bundle fetch is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();
const NO_MATCHES = { name: "No local matches for 'olive oil'" };
const FOODS_BUNDLE = '**/data/foods-generic.*.json';

test('[K65] a query typed while the food database loads shows its results once it is ready', async ({
  page,
}) => {
  test.setTimeout(90_000);

  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested: () => void = () => undefined;
  const bundleRequested = new Promise<void>((resolve) => {
    requested = resolve;
  });
  await page.route(FOODS_BUNDLE, async (route) => {
    requested();
    await gate;
    await route.continue();
  });

  await page.goto(`/food/${today}/add`);
  const search = page.getByRole('searchbox', { name: 'Search foods' });
  await expect(search).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Food database is loading')).toBeVisible();
  await search.fill('olive oil');

  // The loader has asked for the bundle and is held there; the query got its (empty) answer meanwhile.
  await bundleRequested;
  await expect(page.getByRole('heading', NO_MATCHES)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Food database is loading')).toBeVisible();

  release();

  // Nothing is typed from here on: the page asks again by itself.
  await expect(page.getByText('Food database is loading')).toBeHidden({ timeout: 60_000 });
  await expect(
    page.getByRole('list', { name: 'Search results' }).getByRole('button').first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', NO_MATCHES)).toBeHidden();
  await expect(search).toHaveValue('olive oil');
});
