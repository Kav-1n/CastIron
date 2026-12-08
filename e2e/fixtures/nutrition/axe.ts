import type { Page } from '@playwright/test';
import { expectNoAxeViolations, type AxeCheckOptions } from '../../support/test';

/**
 * Runs the shared axe check with no rules disabled. Kept as the nutrition specs' one entry point for axe.
 *
 * Historical note: K33 (React Aria's live-announcer `role="img"` leak on unmounting pending buttons) is fixed
 * in `ui/Button`, so submit buttons that unmount on save no longer need the `isDisabled` workaround.
 */
export async function expectAxeClean(page: Page, options: AxeCheckOptions = {}): Promise<void> {
  await expectNoAxeViolations(page, options);
}
