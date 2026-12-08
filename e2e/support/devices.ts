import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
  TestInfo,
} from '@playwright/test';
import { clientIpHeaders } from './client-ip';
import {
  expect,
  unexpectedErrors,
  watchConsoleErrors,
  WEBKIT_CANCELLED_DATA_FETCH,
  type ConsoleWatch,
} from './test';

/**
 * Playwright's `browser.newContext()` does not inherit `project.use` or `test.use(...)` options automatically
 * (verified against `@playwright/test` 1.65.2: `viewport`, `deviceScaleFactor`, `isMobile`, `hasTouch`, `userAgent`,
 * `locale`, `timezoneId`, `serviceWorkers`, `baseURL`, `colorScheme`, `reducedMotion`, `permissions`, `acceptDownloads`,
 * and `extraHTTPHeaders` come from the test's resolved option fixtures). Passing them explicitly ensures a second
 * device context matches the active project's device profile and test configuration.
 */
export interface ProjectContextDefaults {
  readonly baseURL?: string | undefined;
  readonly viewport?: { width: number; height: number } | null | undefined;
  readonly deviceScaleFactor?: number | undefined;
  readonly isMobile?: boolean | undefined;
  readonly hasTouch?: boolean | undefined;
  readonly userAgent?: string | undefined;
  readonly locale?: string | undefined;
  readonly timezoneId?: string | undefined;
  readonly serviceWorkers?: 'allow' | 'block' | undefined;
  readonly colorScheme?: BrowserContextOptions['colorScheme'];
  readonly reducedMotion?: BrowserContextOptions['reducedMotion'];
  readonly permissions?: readonly string[] | undefined;
  readonly acceptDownloads?: boolean | undefined;
  readonly extraHTTPHeaders?: Readonly<Record<string, string>> | undefined;
}

export interface DeviceOptions {
  /** Slot passed to `clientIpHeaders(testInfo)(slot)` so each device has its own auth rate-limit bucket. */
  readonly slot?: number;
  readonly extraHTTPHeaders?: Readonly<Record<string, string>>;
  readonly offline?: boolean;
  readonly serviceWorkers?: 'allow' | 'block';
  readonly viewport?: { width: number; height: number } | null;
  readonly timezoneId?: string;
  readonly locale?: string;
  readonly permissions?: readonly string[];
  readonly allowedConsoleErrors?: readonly RegExp[];
}

export interface DeviceSession {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly watch: ConsoleWatch;
  readonly slot: number;
  /** Verifies zero unexpected errors/CSP violations for a scoped block allowing `patterns` only during `fn`. */
  withAllowedErrors: (patterns: readonly RegExp[], fn: () => Promise<void>) => Promise<void>;
  /** Asserts no CSP violations and no unexpected console/page errors on this device context (idempotent after close). */
  verify: () => Promise<void>;
  /** Verifies errors/CSP and closes the device context. */
  close: () => Promise<void>;
}

/** Applies a dedicated RFC 5737 `X-Forwarded-For` client IP header to `context` using B4b's `clientIpHeaders`. */
export async function applyClientIp(
  context: BrowserContext,
  testInfo: TestInfo,
  slot = 0,
): Promise<Record<string, string>> {
  const headers = clientIpHeaders(testInfo)(slot);
  await context.setExtraHTTPHeaders(headers);
  return headers;
}

/**
 * Creates a second isolated `BrowserContext` + `Page` with the project's device options, a dedicated `X-Forwarded-For`
 * IP slot, the CSP violation init script, and `watchConsoleErrors`.
 */
export async function createDevice(
  browser: Browser,
  browserName: string,
  testInfo: TestInfo,
  defaults: ProjectContextDefaults,
  options: DeviceOptions = {},
): Promise<DeviceSession> {
  const slot = options.slot ?? 1;
  const ipHeaders = clientIpHeaders(testInfo)(slot);
  const mergedHeaders: Record<string, string> = {
    ...(defaults.extraHTTPHeaders ?? {}),
    ...(options.extraHTTPHeaders ?? {}),
    ...ipHeaders,
  };

  const ctxOptions: BrowserContextOptions = {
    ...(defaults.baseURL !== undefined ? { baseURL: defaults.baseURL } : {}),
    ...(options.viewport !== undefined
      ? { viewport: options.viewport }
      : defaults.viewport !== undefined
        ? { viewport: defaults.viewport }
        : {}),
    ...(defaults.deviceScaleFactor !== undefined
      ? { deviceScaleFactor: defaults.deviceScaleFactor }
      : {}),
    ...(defaults.isMobile !== undefined ? { isMobile: defaults.isMobile } : {}),
    ...(defaults.hasTouch !== undefined ? { hasTouch: defaults.hasTouch } : {}),
    ...(defaults.userAgent !== undefined ? { userAgent: defaults.userAgent } : {}),
    ...(options.locale !== undefined
      ? { locale: options.locale }
      : defaults.locale !== undefined
        ? { locale: defaults.locale }
        : {}),
    ...(options.timezoneId !== undefined
      ? { timezoneId: options.timezoneId }
      : defaults.timezoneId !== undefined
        ? { timezoneId: defaults.timezoneId }
        : {}),
    ...(options.serviceWorkers !== undefined
      ? { serviceWorkers: options.serviceWorkers }
      : defaults.serviceWorkers !== undefined
        ? { serviceWorkers: defaults.serviceWorkers }
        : {}),
    ...(defaults.colorScheme !== undefined ? { colorScheme: defaults.colorScheme } : {}),
    ...(defaults.reducedMotion !== undefined ? { reducedMotion: defaults.reducedMotion } : {}),
    ...(options.permissions !== undefined
      ? { permissions: [...options.permissions] }
      : defaults.permissions !== undefined
        ? { permissions: [...defaults.permissions] }
        : {}),
    ...(defaults.acceptDownloads !== undefined
      ? { acceptDownloads: defaults.acceptDownloads }
      : {}),
    ...(options.offline !== undefined ? { offline: options.offline } : {}),
    extraHTTPHeaders: mergedHeaders,
  };

  const context = await browser.newContext(ctxOptions);
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations?.push(
        `${event.violatedDirective} blocked ${event.blockedURI || 'inline'} (${event.sourceFile}:${String(event.lineNumber)})`,
      );
    });
  });

  const watch = watchConsoleErrors(context);
  const page = await context.newPage();

  const allowedBase = options.allowedConsoleErrors ?? [];
  const allowed =
    browserName === 'webkit' ? [...allowedBase, WEBKIT_CANCELLED_DATA_FETCH] : allowedBase;

  let closed = false;
  let verified = false;

  const withAllowedErrors = async (
    patterns: readonly RegExp[],
    fn: () => Promise<void>,
  ): Promise<void> => {
    expect(
      unexpectedErrors(watch.errors, allowed),
      'Device context unexpected console or page errors before scoped block',
    ).toEqual([]);
    const startIdx = watch.errors.length;
    await fn();
    const scopedErrors = watch.errors.splice(startIdx);
    expect(
      unexpectedErrors(scopedErrors, [...allowed, ...patterns]),
      'Device context unexpected console or page errors inside scoped block',
    ).toEqual([]);
  };

  const verify = async (): Promise<void> => {
    if (verified) return;
    verified = true;
    expect(watch.csp, 'Device context CSP console errors detected').toEqual([]);
    if (!closed) {
      const violations: string[] = [];
      for (const openPage of context.pages()) {
        if (openPage.isClosed()) continue;
        const url = openPage.url();
        if (url.startsWith('http://') || url.startsWith('https://')) {
          const pageViolations = await openPage.evaluate(() => window.__cspViolations ?? []);
          violations.push(...pageViolations);
        }
      }
      expect(violations, 'Device context securitypolicyviolation events detected').toEqual([]);
    }
    expect(
      unexpectedErrors(watch.errors, allowed),
      'Device context unexpected console or page errors',
    ).toEqual([]);
  };

  const close = async (): Promise<void> => {
    if (closed) return;
    await verify();
    closed = true;
    await context.close();
  };

  return { context, page, watch, slot, withAllowedErrors, verify, close };
}
