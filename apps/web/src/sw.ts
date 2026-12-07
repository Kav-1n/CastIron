/// <reference lib="webworker" />
import { clientsClaim, type WorkboxPlugin } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import {
  isUpcShardRequest,
  NAVIGATION_DENYLIST,
  staleUpcCaches,
  UPC_CACHE_MAX_ENTRIES,
  upcCacheName,
} from './db/dataRoutes.ts';

declare const self: ServiceWorkerGlobalScope;
/** The UPC shard release of this build, from `public/data/manifest.json` (vite.config.ts `define`). */
declare const __UPC_RELEASE__: string;

const UPC_RELEASE = __UPC_RELEASE__;

// Injected by vite-plugin-pwa (injectManifest): the hashed app shell plus the data manifest and the hashed foods,
// exercises, words and blocklist bundles (`data/*.json`), so each data release activates with its app release.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// UPC shards of this build's release, fetched on demand by barcode lookups and kept per release (ARCHITECTURE §12).
// Workbox's expiration plugin keeps its entry timestamps in its own `workbox-expiration` IndexedDB database; the
// worker never opens the app's database.
registerRoute(
  ({ url }) => isUpcShardRequest(url, self.location.origin, UPC_RELEASE),
  new CacheFirst({
    cacheName: upcCacheName(UPC_RELEASE),
    // Workbox 7.4's plugin classes declare optional callbacks that `exactOptionalPropertyTypes` rejects against its
    // own `WorkboxPlugin` interface; the object is a valid plugin at runtime.
    plugins: [
      new ExpirationPlugin({ maxEntries: UPC_CACHE_MAX_ENTRIES }) as unknown as WorkboxPlugin,
    ],
  }),
);

// SPA navigation fallback: any navigation is answered with the precached shell, except `/api/` and `/data/`.
// `/api/*` and cross-origin requests (Open Food Facts) match no route, so they always go to the network uncached.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [...NAVIGATION_DENYLIST],
  }),
);

// A new release's worker drops the UPC shard caches of older releases.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(staleUpcCaches(names, UPC_RELEASE).map((name) => caches.delete(name))),
      ),
  );
});

// Prompt-mode updates: a new worker waits until the page asks it to take over (src/app/pwa.ts).
self.addEventListener('message', (event) => {
  const data: unknown = event.data;
  if (typeof data === 'object' && data !== null && 'type' in data && data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// The first install controls open pages immediately; later updates still wait for the prompt.
clientsClaim();
