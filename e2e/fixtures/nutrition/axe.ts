import type { Page } from '@playwright/test';
import { expectNoAxeViolations, type AxeCheckOptions } from '../../support/test';

/**
 * Runs the shared axe check once React Aria's live announcer holds no dangling message.
 *
 * A ui `Button` with `isPending` announces through React Aria's LiveAnnouncer: a `role="img"` node whose
 * `aria-labelledby` points at the pressed button, removed about 7 s later. When the button unmounts first (Review
 * turns into the review list, a sheet closes after Log), that node briefly labels nothing and axe reports
 * role-img-alt on a library node that screen readers have already read. Wait until every announcer node's label
 * resolves again (usually at once), then check the page with no rules disabled.
 */
export async function expectAxeClean(page: Page, options: AxeCheckOptions = {}): Promise<void> {
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('[data-live-announcer] [role="img"]')].every((node) =>
        (node.getAttribute('aria-labelledby') ?? '')
          .split(/\s+/)
          .some(
            (id) => id !== '' && (document.getElementById(id)?.textContent ?? '').trim() !== '',
          ),
      ),
    undefined,
    { timeout: 10_000 },
  );
  await expectNoAxeViolations(page, options);
}
