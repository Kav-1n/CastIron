import type { Page } from '@playwright/test';
import { expect } from '../../support/test';
import { CATALOG_POLL_SCRIPT } from './records';

export async function waitForCatalogReady(page: Page): Promise<void> {
  await expect
    .poll(async () => page.evaluate(CATALOG_POLL_SCRIPT), {
      timeout: 45_000,
      intervals: [200, 500, 1_000],
    })
    .toBe(true);
}

export const VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
] as const;

/** The five Progress routes (the exercise route needs an id, so it uses a seeded one). */
export const PROGRESS_ROUTES = [
  '/progress',
  '/progress/strength',
  '/progress/exercise/fx:Barbell_Bench_Press_-_Medium_Grip',
  '/progress/volume',
  '/progress/nutrition',
] as const;

/** True when the page scrolls horizontally (a reflow failure at 320 px). */
export async function scrollsHorizontally(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
}
