import {
  createDevice,
  type DeviceOptions,
  type DeviceSession,
  type ProjectContextDefaults,
} from './devices';
import { assertNoCspViolations, expect, expectNoAxeViolations, test as baseTest } from './test';

export interface JourneyFixtures {
  /**
   * Opens an additional isolated browser device context inheriting the project's device profile,
   * wired with a distinct `X-Forwarded-For` IP slot, `watchConsoleErrors`, and automatic CSP/console
   * verification at test teardown.
   */
  newDevice: (options?: DeviceOptions) => Promise<DeviceSession>;
}

/**
 * Shared Playwright test fixture for Q1 cross-feature journeys (`e2e/journeys/**`).
 * Extends `e2e/support/test.ts` (preserving its `cspGuard` and console-error assertions) without
 * modifying `support/test.ts`.
 */
export const test = baseTest.extend<JourneyFixtures>({
  newDevice: async (
    {
      browser,
      browserName,
      baseURL,
      viewport,
      deviceScaleFactor,
      isMobile,
      hasTouch,
      userAgent,
      locale,
      timezoneId,
      serviceWorkers,
      colorScheme,
      reducedMotion,
      permissions,
      acceptDownloads,
      extraHTTPHeaders,
    },
    use,
    testInfo,
  ) => {
    const defaults: ProjectContextDefaults = {
      baseURL,
      viewport,
      deviceScaleFactor,
      isMobile,
      hasTouch,
      userAgent,
      locale,
      timezoneId,
      serviceWorkers,
      colorScheme,
      reducedMotion,
      permissions,
      acceptDownloads,
      extraHTTPHeaders,
    };
    const sessions: DeviceSession[] = [];
    let nextSlot = 1;

    await use(async (options: DeviceOptions = {}) => {
      const slot = options.slot ?? nextSlot++;
      const session = await createDevice(browser, browserName, testInfo, defaults, {
        ...options,
        slot,
      });
      sessions.push(session);
      return session;
    });

    for (const session of sessions) {
      await session.close();
    }
  },
});

export { assertNoCspViolations, expect, expectNoAxeViolations };
