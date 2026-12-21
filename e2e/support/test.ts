import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

// WCAG 2.0–2.2 A/AA tags plus axe `best-practice` rules. Scans taken while a modal overlay is open
// must disable `landmark-one-main` and `page-has-heading-one` (see the call sites in shell.spec.ts).
const WCAG_AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

const CSP_CONSOLE_PATTERN = /content security policy|securitypolicyviolation/i;

/**
 * A built-in allowance, WebKit only (KNOWN_ISSUES K24). When a navigation cancels a same-origin fetch of a
 * `/data/` JSON file (the catalog's idle load, `db/catalog.ts`), WebKit logs "Fetch API cannot load <url> due to access
 * control checks." as a JavaScript error, and Playwright reports it as a page error even though the app handled the
 * rejection. Playwright splits that text at its first colon, so the URL reads `http: /localhost:…`. A CSP report never
 * matches: those are collected separately and are never allowable.
 */
export const WEBKIT_CANCELLED_DATA_FETCH =
  /^(?:pageerror|console\.error): Fetch API cannot load https?:\s?\/{1,2}(?:localhost|127\.0\.0\.1):\d+\/data\/[\w.-]+\.json due to access control checks\./;

/**
 * The same WebKit artefact for the catalog worker's script (K24, extended for PERF-K99). The catalog load starts its
 * module worker at idle after the first render; when the page calls `new Worker()` just after a navigation away has
 * started, WebKit can log "Cannot load <url> due to access control checks." as a JavaScript error with that call
 * stack, and Playwright reports it as a page error, though the client's `error` listener handles the failure and calls
 * `preventDefault()` (batch 18 CI: `smoke.spec.ts:129` on iphone-webkit, the error 37 ms after the second `goto`;
 * FD-4 in `nutrition-library-layout.spec.ts` on desktop-webkit, 29 ms after a `goto`; thrown at `catalogWorker-*.js`).
 * Seen only in that page-error form, so only that form, and only a same-origin `/assets/catalog.worker-<hash>.js`.
 * A worker script that really fails logs something else (a 404 logs "Failed to load resource", a throwing script
 * nothing), so this does not hide one.
 */
export const WEBKIT_CANCELLED_CATALOG_WORKER =
  /^pageerror: Cannot load https?:\s?\/{1,2}(?:localhost|127\.0\.0\.1):\d+\/assets\/catalog\.worker-[\w-]+\.js due to access control checks\.$/;

export interface ConsoleWatch {
  readonly csp: string[];
  readonly errors: string[];
}

/**
 * Attaches context-wide listeners for `console` errors and uncaught `weberror` exceptions across
 * every page opened in `context` (including pages created via `context.newPage()`).
 */
export function watchConsoleErrors(context: BrowserContext): ConsoleWatch {
  const csp: string[] = [];
  const errors: string[] = [];

  context.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (CSP_CONSOLE_PATTERN.test(text)) {
      csp.push(`console.error: ${text}`);
      return;
    }
    const loc = message.location();
    errors.push(`console.error: ${text} (${loc.url}:${String(loc.line)})`);
  });

  context.on('weberror', (webError) => {
    const err = webError.error();
    errors.push(`pageerror: ${err.name}: ${err.message}`);
  });

  return { csp, errors };
}

/**
 * Returns errors that do not match any pattern in `allowed`.
 * Uses `String.prototype.search` so regexes with the `g` flag cannot miss repeated messages via `lastIndex`.
 */
export function unexpectedErrors(errors: readonly string[], allowed: readonly RegExp[]): string[] {
  return errors.filter((entry) => !allowed.some((pattern) => entry.search(pattern) !== -1));
}

/**
 * Shared Playwright test fixture for Castiron E2E specs.
 *
 * Automatically fails a test at teardown if any of the following occur:
 * - a `securitypolicyviolation` DOM event or a console error mentioning Content Security Policy
 *   (CSP reports are never allowable, not even by a match-all pattern);
 * - any `console.error` (including browser "Failed to load resource" lines; `console.warn` and
 *   other console levels do not fail a test);
 * - any uncaught exception or unhandled rejection (`weberror`).
 *
 * To allow an expected error, declare a narrow pattern with a reason comment via
 * `test.use({ allowedConsoleErrors: [/…/] })` at file level or inside a `test.describe(() => { … })`
 * block for a single test. The default allowance list stays empty (`[]`); in WebKit the guard also
 * allows {@link WEBKIT_CANCELLED_DATA_FETCH} and {@link WEBKIT_CANCELLED_CATALOG_WORKER}.
 *
 * Listeners and the `securitypolicyviolation` init script attach to the test's `BrowserContext`,
 * so pages opened with `context.newPage()` are covered automatically (`__cspViolations` is checked
 * across every open page in `context.pages()` at teardown, and console/page errors are tracked for
 * the lifetime of the context). Additional contexts created via `browser.newContext()` are not
 * covered by this fixture; call `watchConsoleErrors(otherContext)` and assert `watch.csp` and
 * `unexpectedErrors(watch.errors, allowed)` on them explicitly (e.g. in multi-device sync helpers).
 */
export const test = base.extend<{
  cspGuard: undefined;
  allowedConsoleErrors: readonly RegExp[];
}>({
  allowedConsoleErrors: [[], { option: true }],
  cspGuard: [
    async ({ context, allowedConsoleErrors, browserName }, use) => {
      await context.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          window.__cspViolations?.push(
            `${event.violatedDirective} blocked ${event.blockedURI || 'inline'} (${event.sourceFile}:${String(event.lineNumber)})`,
          );
        });
      });

      const watch = watchConsoleErrors(context);

      await use(undefined);

      expect(watch.csp, 'CSP console errors detected').toEqual([]);
      const violations: string[] = [];
      for (const openPage of context.pages()) {
        if (openPage.isClosed()) continue;
        const url = openPage.url();
        if (url.startsWith('http://') || url.startsWith('https://')) {
          const pageViolations = await openPage.evaluate(() => window.__cspViolations ?? []);
          violations.push(...pageViolations);
        }
      }
      expect(violations, 'securitypolicyviolation events detected').toEqual([]);
      const allowed =
        browserName === 'webkit'
          ? [...allowedConsoleErrors, WEBKIT_CANCELLED_DATA_FETCH, WEBKIT_CANCELLED_CATALOG_WORKER]
          : allowedConsoleErrors;
      expect(
        unexpectedErrors(watch.errors, allowed),
        'Unexpected console errors or page errors',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Verifies no CSP violations were recorded on the page so far. */
export async function assertNoCspViolations(page: Page): Promise<void> {
  const violations = await page.evaluate(() => window.__cspViolations ?? []);
  expect(violations, 'securitypolicyviolation events detected').toEqual([]);
}

export interface AxeCheckOptions {
  /** Optional axe rule ids to disable (must be justified with a comment at the call site). */
  readonly disableRules?: readonly string[];
}

/** Longest total wait for running animations and transitions before axe analyses the page (K58). */
export const AXE_SETTLE_MAX_MS = 2000;

/**
 * Waits for running finite animations and transitions to finish, so axe reads final colours and not the first frame of
 * a colour transition (K58: a button that had just turned from disabled to enabled still had its disabled colours,
 * 2.86:1, 75 ms into its transition). Infinite animations (spinners, skeleton pulses) are skipped, since they never
 * finish and do not change a colour for good. Returns the animations that were still running after `maxMs`.
 */
export async function settleAnimations(
  page: Page,
  maxMs: number = AXE_SETTLE_MAX_MS,
): Promise<string[]> {
  return page.evaluate(async (budgetMs) => {
    const deadline = performance.now() + budgetMs;
    const finiteRunning = (): Animation[] =>
      // `getAnimations()` flushes pending style changes first, so a transition that has just been triggered counts.
      document.getAnimations().filter((animation) => {
        if (animation.playState !== 'running' && !animation.pending) return false;
        const endTime = animation.effect?.getComputedTiming().endTime;
        return typeof endTime === 'number' && Number.isFinite(endTime);
      });
    const describe = (animation: Animation): string => {
      const name =
        animation instanceof CSSTransition
          ? `transition ${animation.transitionProperty}`
          : animation instanceof CSSAnimation
            ? `animation ${animation.animationName}`
            : 'animation';
      const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
      const label =
        target instanceof Element ? `${target.localName}${target.id ? `#${target.id}` : ''}` : '';
      return `${name} ${label}`.trim();
    };
    let pending = finiteRunning();
    while (pending.length > 0) {
      const remaining = deadline - performance.now();
      if (remaining <= 0) break;
      let timer = 0;
      const timeout = new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, remaining);
      });
      // A cancelled animation rejects `finished`; that still ends the wait for it.
      await Promise.race([
        Promise.all(pending.map((animation) => animation.finished.catch(() => undefined))),
        timeout,
      ]);
      window.clearTimeout(timer);
      // Finishing one animation can start the next one (a chain), so look again until nothing finite runs.
      pending = finiteRunning();
    }
    return pending.map(describe);
  }, maxMs);
}

/**
 * Checks CSP first (so axe instrumentation cannot mask or create a violation), waits for running finite animations and
 * transitions to finish (at most `AXE_SETTLE_MAX_MS`; K58), then runs `@axe-core/playwright` with WCAG 2.0–2.2 A/AA
 * tags and fails on EVERY impact level (`minor`, `moderate`, `serious`, and `critical`).
 */
export async function expectNoAxeViolations(
  page: Page,
  options: AxeCheckOptions = {},
): Promise<void> {
  await assertNoCspViolations(page);

  const stillRunning = await settleAnimations(page);
  if (stillRunning.length > 0) {
    test.info().annotations.push({
      type: 'axe-settle-timeout',
      description: `${String(stillRunning.length)} finite animation(s) still running after ${String(AXE_SETTLE_MAX_MS)} ms, axe ran anyway: ${stillRunning.slice(0, 5).join('; ')}`,
    });
  }

  let builder = new AxeBuilder({ page }).withTags(WCAG_AXE_TAGS);
  if (options.disableRules && options.disableRules.length > 0) {
    builder = builder.disableRules([...options.disableRules]);
  }

  const results = await builder.analyze();
  expect(
    results.violations.map(
      (violation) => `${violation.impact ?? 'unknown'}:${violation.id}: ${violation.help}`,
    ),
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}
