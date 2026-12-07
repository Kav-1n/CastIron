import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The UPC shard release the service worker caches (`upc-<release>`), read from the generated data manifest. The root
 * build runs `data:ensure` first, so a missing manifest fails the build. vite-plugin-pwa 2.0.0 passes the top-level
 * `define` to its injectManifest service-worker build (the one option the two builds share); the app bundle gets it
 * too, unused.
 */
function upcRelease(): string {
  const path = fileURLToPath(new URL('./public/data/manifest.json', import.meta.url));
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`Cannot read ${path}; run "npm run data:ensure" before building.`);
  }
  const release = (manifest as { upc?: { release?: unknown } }).upc?.release;
  if (typeof release !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(release)) {
    throw new Error(`public/data/manifest.json has no valid upc.release.`);
  }
  return release;
}

/** Where {@link chunkModules} writes its report, relative to `dist/`. `scripts/check-bundle.ts` reads it. */
const CHUNK_MODULES_FILE = '.vite/chunk-modules.json';
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Writes `dist/.vite/chunk-modules.json`: for every JS chunk (by file name), the modules Rolldown put in it and the
 * rendered length of each (before minification). `npm run check:bundle` uses it to fail when Zod or a table schema
 * reaches the initial route, and to list what the initial route costs (B4c). Module ids are relative to the repo
 * root with `/` separators (virtual modules keep their id), so the file names no local path. Rolldown 1.3.4's
 * `OutputChunk` has `moduleIds` and `modules[id].renderedLength`.
 */
function chunkModules(): Plugin {
  return {
    name: 'castiron:chunk-modules',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks: Record<string, Record<string, number>> = {};
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        const modules: Record<string, number> = {};
        for (const id of output.moduleIds) {
          const name = id.startsWith('\0') ? id : relative(REPO_ROOT, id).replace(/\\/g, '/');
          modules[name] = output.modules[id]?.renderedLength ?? 0;
        }
        chunks[output.fileName] = modules;
      }
      this.emitFile({
        type: 'asset',
        fileName: CHUNK_MODULES_FILE,
        source: `${JSON.stringify({ chunks }, null, 1)}\n`,
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  // Only the production build compiles the service worker; the dev server never reads the value.
  define: {
    __UPC_RELEASE__: JSON.stringify(command === 'build' ? upcRelease() : 'dev'),
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    chunkModules(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Prompt mode: the page decides when to apply an update (see src/app/pwa.ts).
      registerType: 'prompt',
      // The app registers the service worker itself (workbox-window); no inline script (CSP).
      injectRegister: false,
      manifestFilename: 'manifest.webmanifest',
      // The glob below already precaches the icons and the plugin adds the manifest itself; letting the plugin add the
      // icons too, or globbing the manifest, listed those four files twice in `sw.js`.
      includeManifestIcons: false,
      manifest: {
        name: 'Castiron',
        short_name: 'Castiron',
        description: 'Private, offline-first strength training and nutrition tracking.',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        background_color: '#16191d',
        theme_color: '#16191d',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        // The precache holds the app shell plus the data manifest and hashed bundles (ARCHITECTURE §12, ADR-0006);
        // sw.ts caches UPC shards on demand per release. `_headers` has no extension and is never matched.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}', 'data/*.json'],
        globIgnores: ['data/upc/**'],
        // The raw foods bundle exceeds Workbox's 2 MiB default.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://localhost:8787' },
  },
  build: {
    // Safari 18.4+ and current evergreen browsers (ADR-0001).
    target: ['safari18.4', 'chrome130', 'firefox130', 'edge130'],
    sourcemap: false,
  },
}));
