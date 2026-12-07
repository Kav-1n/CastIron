import type { Page } from '@playwright/test';
import { expectNoAxeViolations, type AxeCheckOptions } from '../../support/test';

/**
 * Runs the shared axe check with no rules disabled. Kept as the nutrition specs' one entry point for axe.
 *
 * Submit buttons that unmount when their save succeeds use `isDisabled`, not `isPending`, while they save (K33): a
 * pending ui `Button` leaves a React Aria live-announcer `role="img"` that labels nothing once the button is gone.
 */
export async function expectAxeClean(page: Page, options: AxeCheckOptions = {}): Promise<void> {
  await expectNoAxeViolations(page, options);
}
