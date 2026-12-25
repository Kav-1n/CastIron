import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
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

/**
 * Where {@link chunkModules} writes its report: Vite's cache folder (`apps/web/node_modules/.vite/`), which git ignores
 * and nothing serves. Inside `dist/` the Node server and Cloudflare would publish it. `scripts/check-bundle.ts` reads
 * it from the same path.
 */
const CHUNK_MODULES_FILE = fileURLToPath(
  new URL('./node_modules/.vite/chunk-modules.json', import.meta.url),
);
const THEME_INIT_FILE = fileURLToPath(new URL('./public/theme-init.js', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

function appVersion(): string {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as {
    version?: unknown;
  };
  if (typeof pkg.version !== 'string' || pkg.version.length === 0) {
    throw new Error('Root package.json has no valid version.');
  }
  return pkg.version;
}

function buildHash(): string {
  try {
    const out = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{7,12}$/i.test(out) ? out : 'dev';
  } catch {
    return 'dev';
  }
}

export interface CodeSplittingGroupSpec {
  readonly name: string;
  readonly patterns: readonly string[];
}

/**
 * Acyclic Rolldown `codeSplitting.groups` (K32, K100, PERF-CHUNKS).
 *
 * Layering (strictly top-to-bottom, zero cycles, `includeDependenciesRecursively: false`):
 * - Initial route: `app-shell` -> `db-open` -> `shell-shared` (no Zod or table schemas).
 * - Lazy leaves (0 lazy deps): `ui-surfaces` (Card/Banner + 3 icons, ~2.8 KB gz), `ui-controls`
 *   (Progress/RadioGroup/ToggleButton + shared React Aria primitives, ~24 KB gz), and `schema-zod`
 *   (Zod, table schemas, core units/sync, DB CRUD/hooks, `lib/format` + `lib/install`, ~45 KB gz).
 * - Lazy Today/feature domain: `today-cards` -> `today-shared` -> (`ui-surfaces`, `ui-controls`,
 *   `schema-zod`). Light routes (`/more`, `/settings` mobile, `/about`) stop at `ui-surfaces`;
 *   settings sections, `/about/licenses`, `/data`, and background `sync/engine` never pull
 *   `today-shared`.
 *
 * Emitted into `chunk-modules.json` so `scripts/perf/route-chunks.ts` verifies that every regex
 * alternative still matches at least one module in its target chunk (catches silent renames).
 */
export const CODE_SPLITTING_GROUPS: readonly CodeSplittingGroupSpec[] = [
  {
    // K32 + K100: keep already-initial leaf shell/ui/lib/router/icon modules in one `shell-shared`
    // chunk so cold loads do not pay dozens of HTTP/1.1 round trips for sub-kilobyte shared initial
    // chunks. `includeDependenciesRecursively: false` keeps Zod and table schemas out of initial.
    name: 'shell-shared',
    patterns: [
      'node_modules/@tanstack/(?:react-router|router-core|react-store|store|history)/',
      'node_modules/use-sync-external-store/',
      'node_modules/lucide-react/dist/esm/icons/(?:activity|book-open|circle-check|' +
        'circle-question-mark|download|dumbbell|glass-water|info|keyboard|' +
        'loader-circle|menu|plus|scale|scan-barcode|settings|stethoscope|sun|target|' +
        'trending-up|triangle-exclamation-point|user|utensils|x|zap)\\.mjs$',
      'packages/core/src/schema/(?:defaults|values)\\.ts$',
      'apps/web/src/ui/(?:BrandMark|Button|controlClasses|Feedback|' +
        'focusRestore|PageHeader|PhoneAddSlot|Toast)\\.[tj]sx?$',
      'apps/web/src/lib/(?:broadcast|caughtErrors|dates|idle|installPrompt|log|' +
        'quietLazy|storage|theme|updateStatus|useCurrentDay|useIsDesktop)\\.ts$',
      'apps/web/src/sync/shared\\.ts$',
      'apps/web/src/features/(?:today/todayCardsStorage|progress/copy\\.nav|' +
        'training/(?:chunkCopy|logger/commands)|nutrition/returnTo|body/search|' +
        'targets/checkin/handlers)\\.ts$',
    ],
  },
  {
    // K100: group Dexie DB opener + initial-route DB helpers into one initial chunk (strictly above
    // `shell-shared`, so `shell-shared` stays acyclic).
    name: 'db-open',
    patterns: [
      'node_modules/dexie/',
      'node_modules/dexie-react-hooks/',
      'packages/core/src/schema/tableNames\\.ts$',
      'packages/core/src/sync/hlc\\.ts$',
      'apps/web/src/db/(?:open|schema|meta|bootSnapshot|catalogStatus|diagnostics|' +
        'read/settings)\\.ts$',
      'apps/web/src/features/training/quickActionLabel\\.ts$',
    ],
  },
  {
    // K100: group already-initial shell, nav, route-table, and lazy-host wrappers into one initial
    // chunk so cold FCP avoids dozens of tiny HTTP/1.1 requests.
    name: 'app-shell',
    patterns: [
      'node_modules/workbox-window/',
      'apps/web/src/app/(?:ErrorBoundary|Shell|PhoneAddMenu|commands|contributions|' +
        'morePaths|navStack|preloadToday|pwa|registry|routeTitles)\\.[tj]sx?$',
      'apps/web/src/features/(?:account|body|nutrition|onboarding|progress|settings|' +
        'targets|today|training)/index\\.[tj]sx?$',
      'apps/web/src/features/(?:account|settings)/routes\\.ts$',
      'apps/web/src/features/settings/diagnosticsSearch\\.ts$',
      'apps/web/src/features/(?:body|progress)/routes\\.tsx$',
      'apps/web/src/features/(?:account|settings)/hosts\\.tsx$',
      'apps/web/src/features/(?:body|progress)/TodayCardEntry\\.tsx$',
      'apps/web/src/features/training/(?:routes|hosts|components/ChunkCardBoundary)\\.tsx$',
      'apps/web/src/features/nutrition/(?:commands\\.ts|lazy\\.tsx|routes\\.tsx|' +
        'ask-ai/routes\\.tsx|library/(?:routes\\.tsx|contributions\\.ts)|' +
        'scan/(?:contributions|eagerCopy)\\.ts)$',
      'apps/web/src/features/targets/(?:lazyParts\\.tsx|' +
        'checkin/(?:lazyParts\\.tsx|commands\\.ts|routes\\.tsx))$',
      'apps/web/src/features/onboarding/steps\\.ts$',
    ],
  },
  {
    // K100: group Today-only card modules into one lazy chunk loaded exclusively by `/today` (never
    // statically imported by other routes). Keep `noticeHints.ts` out so it stays a zero-lazy-dep
    // boot chunk, and keep `NutritionCard`, `CheckInDueCard`, and `TodaySyncBadge` as their own
    // chunks so per-card chunk-failure boundaries and desktop skip rules remain intact.
    name: 'today-cards',
    patterns: [
      'apps/web/src/features/nutrition/today/WaterCard\\.tsx$',
      'apps/web/src/features/training/today/TrainingTodayCard\\.tsx$',
      'apps/web/src/features/body/TodayWeightCard\\.tsx$',
      'apps/web/src/features/progress/(?:TodayCard\\.tsx|today/weekTrainingBars\\.ts)$',
      'apps/web/src/features/targets/TodayCards\\.tsx$',
      'apps/web/src/features/settings/today/InstallTodayCard\\.tsx$',
    ],
  },
  {
    // PERF-CHUNKS: tiny leaf surface primitives shared by `/more`, `/settings`, `/about`, Today
    // cards, and feature pages (0 lazy deps, ~2.8 KB gzip). Keeps light hub/settings/about routes
    // off `today-shared`, `ui-controls`, and `schema-zod`.
    name: 'ui-surfaces',
    patterns: [
      'apps/web/src/ui/(?:Card|Banner)\\.tsx$',
      'node_modules/lucide-react/dist/esm/icons/(?:chevron-right|lock|' +
        'shield-exclamation-point)\\.mjs$',
    ],
  },
  {
    // PERF-CHUNKS: shared lazy React Aria form/radio/meter/toggle primitives (0 lazy deps). Keeps
    // settings sections, `/about/licenses`, dialogs, and form inputs off `today-shared` domain code
    // while folding stray `Form` and `ShadowTreeWalker` micro-chunks so `/today` stays at 5 lazy
    // chunks and depth 3.
    name: 'ui-controls',
    patterns: [
      'apps/web/src/ui/(?:Progress|RadioGroup|ToggleButton)\\.tsx$',
      'node_modules/lucide-react/dist/esm/icons/(?:circle-exclamation-point|external-link)\\.mjs$',
      'node_modules/@internationalized/number/dist/private/NumberFormatter\\.mjs$',
      'node_modules/react-aria/dist/private/(?:button/useToggleButton|button/useToggleButtonGroup|' +
        'focus/FocusScope|form/|i18n/(?:I18nProvider|useDefaultLocale|useNumberFormatter|utils)|' +
        'label/|meter/|progress/|radio/|toolbar/|utils/(?:shadowdom/ShadowTreeWalker|' +
        'getScrollParents|isScrollable|scrollIntoView|useFormReset|useLabels|useSlot)|' +
        'visually-hidden/)',
      'node_modules/react-aria-components/dist/private/(?:FieldError|Form|Label|Meter|RadioGroup|' +
        'SelectionIndicator|SharedElementTransition|Text|ToggleButton|ToggleButtonGroup)\\.mjs$',
      'node_modules/react-stately/dist/private/(?:form/|radio/|toggle/|' +
        'utils/(?:number|useControlledState))',
    ],
  },
  {
    // K100 + PERF-CHUNKS: shared domain helpers, derived stores, and Today-card feature utilities.
    // Strictly above `ui-surfaces`, `ui-controls`, and `schema-zod`; never imported by `/more`,
    // `/settings`, `/about`, `/about/licenses`, `/data`, or `sync/engine`. Keep shell widgets
    // (`ActiveWorkoutSlot`, `SyncBadge`, `sync/status`, and SyncBadge icons) out so every route's
    // shell stays light.
    name: 'today-shared',
    patterns: [
      'apps/web/src/ui/MiniBarChart\\.tsx$',
      'apps/web/src/db/(?:derived|targets|derived/.*)\\.ts$',
      'apps/web/src/features/account/(?:data|kitCheck|today/KitCheckTodayCard)\\.[tj]sx?$',
      'apps/web/src/features/nutrition/(?:components/(?:MacroSummary|NoBreakUnits)|' +
        'diary/WaterPanel|data|format|numbers)\\.[tj]sx?$',
      'apps/web/src/features/training/(?:copy|data|sizeGuards|strength|' +
        'programs/schedule|progression/(?:copy|readinessCopy)|' +
        'routines/(?:data|sizeGuard))\\.[tj]sx?$',
      'apps/web/src/features/body/(?:Sparkline|chrome|data|entry|locale|text|' +
        'trendCompute)\\.[tj]sx?$',
      'apps/web/src/features/progress/(?:chrome|copy|dates|derived|' +
        'strength/(?:strengthHistory|strengthView)|' +
        'volume/(?:buckets|volumeView|weeklyVolumeCompute))\\.[tj]sx?$',
      'apps/web/src/features/targets/(?:checkInInput|nav|' +
        'wellbeing/(?:LowIntakeCard|lowIntake|resources|floor)|' +
        'checkin/(?:due|schedule|tdee-cache))\\.[tj]sx?$',
      'packages/core/src/(?:nutrition/(?:checkin|completeness|energy|exercise-energy|' +
        'goals|macros|tdee|totals)|body/.*|text/decimal|training/.*)\\.ts$',
      'node_modules/lucide-react/dist/esm/icons/(?:play|skip-forward|table)\\.mjs$',
    ],
  },
  {
    // K100 + PERF-CHUNKS: acyclic leaf for Zod, table schemas, core units/sync, DB CRUD/hooks, and
    // formatting/install helpers (0 lazy deps, strictly below `today-shared`, excluded from initial
    // route by `scripts/check-bundle.ts`). Keeps settings sections, `/data`, and `sync/engine` off
    // `today-shared` without adding a static hop to `/today`.
    name: 'schema-zod',
    patterns: [
      'node_modules/zod/',
      'packages/core/src/units/',
      'packages/core/src/schema/(?!base\\.ts$|defaults\\.ts$|tableNames\\.ts$|values\\.ts$)',
      'packages/core/src/sync/(?:canonical|merge|stamp|upcast)\\.ts$',
      'apps/web/src/db/(?:catalogExerciseList|hooks|photos|versionedRead|write|read/(?:catalog|records))\\.ts$',
      'apps/web/src/lib/(?:format|install)\\.ts$',
    ],
  },
];

/**
 * Writes `apps/web/node_modules/.vite/chunk-modules.json`: for every JS chunk (by file name, relative to `dist/`), the
 * modules Rolldown put in it and the rendered length of each (before minification), plus `groups` from
 * {@link CODE_SPLITTING_GROUPS}. `npm run check:bundle` uses it to fail when Zod or a table schema reaches the initial
 * route, and `npm run perf:chunks` checks that every chunk-group regex alternative still matches a module in its target
 * chunk. Module ids are relative to the repo root with `/` separators (virtual modules keep their id), so the file
 * names no local path. Rolldown 1.3.4's `OutputChunk` has `moduleIds` and `modules[id].renderedLength`. The report is
 * collected in `generateBundle` and written in `writeBundle`, so a build that writes nothing writes no report either.
 */
function chunkModules(): Plugin {
  let report: string | undefined;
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
      // Static pre-paint boot script loaded directly from `public/theme-init.js` via `<script src="/theme-init.js">`.
      // Recorded explicitly (no wildcard) so `scripts/check-bundle.ts` accounts for it while still failing on any
      // unexpected non-chunk script referenced by `index.html`.
      let themeInitBytes: number;
      try {
        themeInitBytes = readFileSync(THEME_INIT_FILE).byteLength;
      } catch {
        throw new Error(
          `Missing static boot script ${THEME_INIT_FILE}; expected apps/web/public/theme-init.js.`,
        );
      }
      chunks['theme-init.js'] = { 'apps/web/public/theme-init.js': themeInitBytes };
      report = `${JSON.stringify({ chunks, groups: CODE_SPLITTING_GROUPS }, null, 1)}\n`;
    },
    writeBundle() {
      if (report === undefined) return;
      mkdirSync(dirname(CHUNK_MODULES_FILE), { recursive: true });
      writeFileSync(CHUNK_MODULES_FILE, report);
    },
  };
}

/**
 * Fills the `__SYNC_DEPS_<name>__` placeholders of `sync/`'s lazy loaders (`importDepsFirst`, `sync/shared.ts`) with
 * `sync/<name>.ts`'s chunk and the files it imports statically, directly or not: levels separated by `,` (a level
 * imports only earlier ones), files by a space. Chunks of the initial route are already loaded and left out. The names still carry
 * Rolldown's hash placeholders here, which it replaces afterwards, so the loader's own hash covers them.
 */
function syncChunkDeps(): Plugin {
  return {
    name: 'castiron:sync-chunk-deps',
    apply: 'build',
    renderChunk(code, _chunk, _options, meta) {
      if (!code.includes('__SYNC_DEPS_')) return null;
      const chunks = Object.values(meta.chunks);
      const initial = new Set<string>();
      const addInitial = (file: string): void => {
        if (initial.has(file)) return;
        initial.add(file);
        meta.chunks[file]?.imports.forEach(addInitial);
      };
      for (const c of chunks) if (c.isEntry) addInitial(c.fileName);
      const levels = new Map<string, number>();
      const levelOf = (file: string): number => {
        let level = levels.get(file);
        if (level === undefined) {
          const imports = meta.chunks[file]?.imports.filter((f) => !initial.has(f)) ?? [];
          level = Math.max(0, ...imports.map((f) => levelOf(f) + 1));
          levels.set(file, level);
        }
        return level;
      };
      return {
        code: code.replace(/__SYNC_DEPS_([A-Za-z0-9-]+)__/g, (_match, name: string) => {
          const target = chunks.find((c) =>
            c.moduleIds.some((id) => id.replace(/\\/g, '/').endsWith(`/src/sync/${name}.ts`)),
          );
          if (target === undefined) throw new Error(`No chunk holds sync/${name}.ts.`);
          const found = new Set<string>();
          const visit = (file: string): void => {
            if (initial.has(file) || found.has(file)) return;
            found.add(file);
            meta.chunks[file]?.imports.forEach(visit);
          };
          visit(target.fileName);
          const byLevel: string[][] = [];
          for (const file of found) (byLevel[levelOf(file)] ??= []).push(`/${file}`);
          return byLevel.map((files) => files.join(' ')).join(',');
        }),
        map: null,
      };
    },
  };
}

export default defineConfig(({ command }) => ({
  // Only the production build compiles the service worker; the dev server never reads the value.
  define: {
    __UPC_RELEASE__: JSON.stringify(command === 'build' ? upcRelease() : 'dev'),
    __APP_VERSION__: JSON.stringify(appVersion()),
    __BUILD_HASH__: JSON.stringify(command === 'build' ? buildHash() : 'dev'),
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    syncChunkDeps(),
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
        background_color: '#0e1116',
        theme_color: '#0e1116',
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
    // Keep index.html's <link rel="modulepreload"> tags (hostType 'html') so the initial route loads in parallel and
    // check-bundle sees every initial chunk, while dropping lazy-import JS preload lists (hostType 'js': ~5.5 KB gzip
    // repeated across initial chunks and ~1 KB per new lazy route) and the modulepreload polyfill (every build.target
    // browser supports rel="modulepreload" natively). Vite's vite:build-import-analysis re-appends lazy CSS deps on
    // purpose even when resolveDependencies returns [], so lazy chunks never FOUC (guarded by scripts/check-bundle.ts).
    // Before the service worker precaches every JS chunk, cold-cache first-visit navigation adds ~50 ms at 40 ms RTT
    // and +80 to +170 ms on the harsh 70 ms RTT profile (one time); cached visits with a warm SW precache add 0 ms.
    // `resolveDependencies` is @experimental in Vite 8.4.1; if a Vite upgrade changes it or the `__vite__mapDeps` list
    // format, `scripts/check-bundle.ts` fails loudly on both JS preload regressions and unrecognised list formats.
    modulePreload: {
      polyfill: false,
      resolveDependencies: (_filename, deps, { hostType }) => (hostType === 'js' ? [] : deps),
    },
    rolldownOptions: {
      output: {
        // K32: group the leaf shell/ui/lib/router modules that Rolldown otherwise splits into ~27
        // small shared initial-route chunks into one `shell-shared` chunk so gzip shares one
        // dictionary (-6.56 KB initial gzip, -2.61 KB lazy gzip, 0 circular imports).
        // `includeDependenciesRecursively: false` is required so feature barrel re-exports never
        // pull Zod or table schemas into the initial route (see docs/notes/BND-preload.md §3).
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: CODE_SPLITTING_GROUPS.map(({ name, patterns }) => ({
            name,
            test: new RegExp(patterns.join('|')),
          })),
        },
      },
    },
  },
}));
