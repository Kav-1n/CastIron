import type { BrowserContext, Page, Request } from '@playwright/test';
import {
  installOffStubs,
  type OffStub,
  type ProductAnswer,
  type SearchAnswer,
} from '../fixtures/nutrition/off';

export interface NetworkGuard {
  /** Open Food Facts stub controller & hit counters (`products`, `searches`, `unstubbed`, `all()`). */
  readonly off: OffStub;
  /** Any HTTP(S) request whose origin is not the app origin and not one of the two OFF hosts (aborted). */
  readonly unexpectedExternal: string[];
  /** Every non-app origin contacted during the monitored session (from `context.on('request')`). */
  readonly externalOrigins: Set<string>;
  /** Stops listening (rarely needed; context closes at teardown). */
  readonly dispose: () => void;
}

const OFF_HOSTS = new Set(['world.openfoodfacts.org', 'search.openfoodfacts.org']);

/**
 * Installs Open Food Facts endpoint stubs (`world.openfoodfacts.org` product API and `search.openfoodfacts.org`
 * search API) and aborts + records any other request to a non-app origin.
 *
 * Note: Playwright route handlers cannot intercept requests handled inside a Service Worker (`serviceWorkers: 'block'`
 * is required when relying on route interception or stub-hit counting), while `performance.getEntriesByType('resource')`
 * provides a secondary browser-side audit via {@link collectExternalResourceOrigins}.
 */
export async function installNetworkGuard(
  context: BrowserContext,
  options: {
    readonly baseURL: string;
    readonly initialProducts?: Readonly<Record<string, ProductAnswer>>;
    readonly initialSearch?: SearchAnswer;
    /** When true, also aborts OFF requests instead of serving fixtures (e.g. strict zero-traffic check). */
    readonly blockAllExternal?: boolean;
  },
): Promise<NetworkGuard> {
  const appOrigin = new URL(options.baseURL).origin;
  const off = await installOffStubs(context, options.initialProducts ?? {});
  if (options.initialSearch) off.answerSearch(options.initialSearch);

  const unexpectedExternal: string[] = [];
  const externalOrigins = new Set<string>();

  const onRequest = (req: Request) => {
    const raw = req.url();
    if (!raw.startsWith('http://') && !raw.startsWith('https://')) return;
    const url = new URL(raw);
    if (url.origin === appOrigin) return;
    externalOrigins.add(url.origin);
    if (!OFF_HOSTS.has(url.hostname) || options.blockAllExternal) {
      unexpectedExternal.push(raw);
    }
  };
  context.on('request', onRequest);

  await context.route(/^https?:\/\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === appOrigin) {
      await route.fallback();
      return;
    }
    if (!options.blockAllExternal && OFF_HOSTS.has(url.hostname)) {
      await route.fallback();
      return;
    }
    await route.abort('failed');
  });

  return {
    off,
    unexpectedExternal,
    externalOrigins,
    dispose: () => {
      context.off('request', onRequest);
    },
  };
}

/**
 * Inspects `performance.getEntriesByType('resource')` inside `page` and returns every HTTP(S) origin
 * other than `appOrigin` (catches fetches initiated from workers/SWs that route listeners can miss).
 */
export async function collectExternalResourceOrigins(
  page: Page,
  appOrigin: string,
): Promise<string[]> {
  return page.evaluate((origin) => {
    const found = new Set<string>();
    const addEntry = (name: string) => {
      try {
        const url = new URL(name);
        if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin) {
          found.add(url.origin);
        }
      } catch {
        // Ignore non-URL resource names.
      }
    };
    for (const entry of performance.getEntriesByType('resource')) addEntry(entry.name);
    try {
      const stored = JSON.parse(sessionStorage.getItem('q1:resource-origins') ?? '[]') as string[];
      for (const item of stored) addEntry(item);
    } catch {
      // Ignore storage read errors on opaque origins.
    }
    return [...found].sort();
  }, appOrigin);
}

/**
 * Installs a `PerformanceObserver` init script that accumulates resource origins into `sessionStorage`
 * across full-page `page.goto()` navigations so {@link collectExternalResourceOrigins} covers the full journey.
 */
export async function installResourceOriginTracker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const KEY = 'q1:resource-origins';
    const record = (name: string) => {
      try {
        const url = new URL(name);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
        const current = new Set<string>(
          JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as string[],
        );
        if (!current.has(url.origin)) {
          current.add(url.origin);
          sessionStorage.setItem(KEY, JSON.stringify([...current]));
        }
      } catch {
        // Ignore non-URL or storage errors on opaque origins.
      }
    };
    if (typeof PerformanceObserver === 'function') {
      try {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) record(entry.name);
        });
        observer.observe({ type: 'resource', buffered: true });
      } catch {
        // Unsupported entryType in older WebKit builds; fallback relies on direct getEntriesByType calls.
      }
    }
  });
}
