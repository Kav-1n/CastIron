import type { Locator, Page } from '@playwright/test';

/**
 * A visible toast's message. The shell also mirrors each toast into an sr-only live region, so an unscoped
 * `getByText` matches twice; scope to the Notifications region instead.
 */
export function toast(page: Page, text: string | RegExp): Locator {
  return page.getByRole('region', { name: 'Notifications' }).getByText(text);
}
