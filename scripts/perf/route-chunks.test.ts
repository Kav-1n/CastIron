// Tests of the K100 Today-cards static chunk graph guard in scripts/perf/route-chunks.ts.
// Run with `node --test scripts/perf/route-chunks.test.ts`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LEAF_CHUNK_GROUPS,
  MAX_INITIAL_JS_CHUNKS,
  MAX_TODAY_CARDS_CHAIN_DEPTH,
  MAX_TODAY_CARDS_LAZY_CHUNKS,
  REQUIRED_E2E_ASSETS,
  ROUTE_CLOSURE_SPECS,
  SHELL_WIDGET_SPECS,
  analyzeRouteClosures,
  analyzeShellWidgetClosures,
  analyzeTodayCardChunkGraph,
  buildDynamicImportGraph,
  buildStaticImportGraph,
  checkChunkGroupPatterns,
  checkLeafGroupIsolation,
  checkNoticeHintsIsolation,
  checkRequiredE2eAssets,
  checkRouteClosures,
  checkShellWidgetClosures,
  checkTodayCardChunkGraph,
  expandRegexAlternatives,
  findDynamicImports,
} from './route-chunks.ts';

const INITIAL = new Set([
  'theme-init.js',
  'assets/index-1.js',
  'assets/shell-shared-1.js',
  'assets/db-open-1.js',
  'assets/app-shell-1.js',
]);

void describe('buildStaticImportGraph', () => {
  void it('resolves relative static imports and ignores external or unknown paths', () => {
    const graph = buildStaticImportGraph([
      {
        file: 'assets/today-cards-a.js',
        code:
          'import{a}from"./today-shared-b.js";import"./shell-shared-1.js";' +
          'import{x}from"./missing-z.js";export{a};',
      },
      {
        file: 'assets/today-shared-b.js',
        code: 'import{z}from"./schema-zod-c.js";export const a=z;',
      },
      { file: 'assets/schema-zod-c.js', code: 'export const z=1;' },
      { file: 'assets/shell-shared-1.js', code: 'export const s=1;' },
    ]);

    assert.deepEqual(graph.get('assets/today-cards-a.js'), [
      'assets/today-shared-b.js',
      'assets/shell-shared-1.js',
    ]);
    assert.deepEqual(graph.get('assets/today-shared-b.js'), ['assets/schema-zod-c.js']);
    assert.deepEqual(graph.get('assets/schema-zod-c.js'), []);
  });
});

void describe('analyzeTodayCardChunkGraph & checkTodayCardChunkGraph', () => {
  void it('passes on an isolated, acyclic, shallow Today-cards graph', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/index-1.js', ['assets/shell-shared-1.js']],
      ['assets/shell-shared-1.js', []],
      ['assets/db-open-1.js', ['assets/shell-shared-1.js']],
      ['assets/app-shell-1.js', ['assets/shell-shared-1.js']],
      ['assets/AccountPage-1.js', ['assets/today-shared-1.js']],
      [
        'assets/today-cards-1.js',
        ['assets/shell-shared-1.js', 'assets/today-shared-1.js', 'assets/schema-zod-1.js'],
      ],
      ['assets/today-shared-1.js', ['assets/shell-shared-1.js', 'assets/schema-zod-1.js']],
      ['assets/schema-zod-1.js', ['assets/shell-shared-1.js']],
    ]);

    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    assert.equal(graph.todayCardsChunk, 'assets/today-cards-1.js');
    assert.equal(graph.inInitialRoute, false);
    assert.deepEqual(graph.staticImporters, []);
    assert.deepEqual(graph.cycles, []);
    assert.equal(graph.deepestChainDepth, 3);
    assert.deepEqual(graph.deepestChain, [
      'assets/today-cards-1.js',
      'assets/today-shared-1.js',
      'assets/schema-zod-1.js',
    ]);
    assert.deepEqual(graph.lazyChunks, [
      'assets/schema-zod-1.js',
      'assets/today-cards-1.js',
      'assets/today-shared-1.js',
    ]);

    assert.deepEqual(checkTodayCardChunkGraph(graph, INITIAL.size), []);
  });

  void it('fails when the dedicated today-cards chunk is missing', () => {
    const edges = new Map<string, readonly string[]>([['assets/index-1.js', []]]);
    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    const failures = checkTodayCardChunkGraph(graph, INITIAL.size);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /Missing dedicated `assets\/today-cards-\*\.js` chunk/);
  });

  void it('fails when another route chunk statically imports today-cards', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/AccountPage-1.js', ['assets/today-cards-1.js']],
      ['assets/today-cards-1.js', ['assets/today-shared-1.js']],
      ['assets/today-shared-1.js', []],
    ]);
    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    assert.deepEqual(graph.staticImporters, ['assets/AccountPage-1.js']);
    const failures = checkTodayCardChunkGraph(graph, INITIAL.size);
    assert.equal(failures.length, 1);
    assert.match(
      failures[0] ?? '',
      /statically imported by other chunk\(s\): assets\/AccountPage-1\.js/,
    );
  });

  void it('fails when today-cards leaks into the initial route', () => {
    const initialWithToday = new Set([...INITIAL, 'assets/today-cards-1.js']);
    const edges = new Map<string, readonly string[]>([['assets/today-cards-1.js', []]]);
    const graph = analyzeTodayCardChunkGraph(edges, initialWithToday);
    assert.equal(graph.inInitialRoute, true);
    const failures = checkTodayCardChunkGraph(graph, initialWithToday.size);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /leaked into the initial route/);
  });

  void it('fails when the lazy static chain depth exceeds MAX_TODAY_CARDS_CHAIN_DEPTH', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/today-cards-1.js', ['assets/hop-2.js']],
      ['assets/hop-2.js', ['assets/hop-3.js']],
      ['assets/hop-3.js', ['assets/hop-4.js']],
      ['assets/hop-4.js', ['assets/hop-5.js']],
      ['assets/hop-5.js', []],
    ]);
    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    assert.equal(graph.deepestChainDepth, MAX_TODAY_CARDS_CHAIN_DEPTH + 1);
    const failures = checkTodayCardChunkGraph(graph, INITIAL.size);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /lazy static chain depth is 5 \(budget: 4/);
  });

  void it('fails when reachable lazy chunks exceed MAX_TODAY_CARDS_LAZY_CHUNKS', () => {
    const fanOut = Array.from(
      { length: MAX_TODAY_CARDS_LAZY_CHUNKS },
      (_, i) => `assets/leaf-${String(i)}.js`,
    );
    const edges = new Map<string, readonly string[]>([
      ['assets/today-cards-1.js', fanOut],
      ...fanOut.map((f): [string, readonly string[]] => [f, []]),
    ]);
    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    assert.equal(graph.lazyChunks.length, MAX_TODAY_CARDS_LAZY_CHUNKS + 1);
    const failures = checkTodayCardChunkGraph(graph, INITIAL.size);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /reaches 7 lazy JS chunks \(budget: 6/);
  });

  void it('fails when a static import cycle exists in the Today-cards subgraph', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/today-cards-1.js', ['assets/today-shared-1.js']],
      ['assets/today-shared-1.js', ['assets/schema-zod-1.js']],
      ['assets/schema-zod-1.js', ['assets/today-shared-1.js']],
    ]);
    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    assert.deepEqual(graph.cycles, [
      ['assets/today-shared-1.js', 'assets/schema-zod-1.js', 'assets/today-shared-1.js'],
    ]);
    const failures = checkTodayCardChunkGraph(graph, INITIAL.size);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /static import graph has cycle\(s\)/);
  });

  void it('fails when initial JS chunk count exceeds MAX_INITIAL_JS_CHUNKS', () => {
    const edges = new Map<string, readonly string[]>([['assets/today-cards-1.js', []]]);
    const graph = analyzeTodayCardChunkGraph(edges, INITIAL);
    const failures = checkTodayCardChunkGraph(graph, MAX_INITIAL_JS_CHUNKS + 1);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /Initial JS chunk count is 13 \(budget: 12/);
  });

  void it('enforces direct dynamic import from initial chunks and rejects lazy-barrel hops (m4)', () => {
    const dynSpecs = findDynamicImports(
      'const a=()=>import(`./today-cards-1.js`);const b=()=>import("./lazyPages-1.js");',
    );
    assert.deepEqual(dynSpecs, ['./today-cards-1.js', './lazyPages-1.js']);

    const staticEdges = new Map<string, readonly string[]>([
      ['assets/app-shell-1.js', []],
      ['assets/lazyPages-1.js', []],
      ['assets/noticeHints-1.js', []],
      ['assets/today-cards-1.js', []],
    ]);

    // Good: app-shell (initial) directly dynamically imports today-cards; noticeHints prewarms it.
    const okDynamic = buildDynamicImportGraph([
      { file: 'assets/app-shell-1.js', code: 'import(`./today-cards-1.js`);' },
      { file: 'assets/lazyPages-1.js', code: 'export const x=1;' },
      { file: 'assets/noticeHints-1.js', code: 'import(`./today-cards-1.js`);' },
      { file: 'assets/today-cards-1.js', code: 'export const c=1;' },
    ]);
    const okGraph = analyzeTodayCardChunkGraph(staticEdges, INITIAL, okDynamic);
    assert.deepEqual(okGraph.initialDynamicImporters, ['assets/app-shell-1.js']);
    assert.deepEqual(okGraph.lazyDynamicImporters, []);
    assert.deepEqual(checkTodayCardChunkGraph(okGraph, INITIAL.size), []);

    // Break b3: lazyPages (non-initial barrel) dynamically imports today-cards.
    const hopDynamic = buildDynamicImportGraph([
      {
        file: 'assets/app-shell-1.js',
        code: 'import(`./today-cards-1.js`);import(`./lazyPages-1.js`);',
      },
      {
        file: 'assets/lazyPages-1.js',
        code: 'export const loadTodayCard=()=>import(`./today-cards-1.js`);',
      },
      { file: 'assets/noticeHints-1.js', code: '' },
      { file: 'assets/today-cards-1.js', code: 'export const c=1;' },
    ]);
    const hopGraph = analyzeTodayCardChunkGraph(staticEdges, INITIAL, hopDynamic);
    assert.deepEqual(hopGraph.lazyDynamicImporters, ['assets/lazyPages-1.js']);
    const hopFailures = checkTodayCardChunkGraph(hopGraph, INITIAL.size);
    assert.equal(hopFailures.length, 1);
    assert.match(
      hopFailures[0] ?? '',
      /dynamically imported via lazy hop chunk\(s\): assets\/lazyPages-1\.js/,
    );

    // No direct initial dynamic importer at all (dynamic depth > 1).
    const hiddenDynamic = buildDynamicImportGraph([
      { file: 'assets/app-shell-1.js', code: 'import(`./lazyPages-1.js`);' },
      { file: 'assets/lazyPages-1.js', code: 'import(`./today-cards-1.js`);' },
      { file: 'assets/noticeHints-1.js', code: '' },
      { file: 'assets/today-cards-1.js', code: 'export const c=1;' },
    ]);
    const hiddenGraph = analyzeTodayCardChunkGraph(staticEdges, INITIAL, hiddenDynamic);
    const hiddenFailures = checkTodayCardChunkGraph(hiddenGraph, INITIAL.size);
    assert.ok(
      hiddenFailures.some((f) => /not a direct dynamic import of any initial chunk/.test(f)),
    );
    assert.ok(
      hiddenFailures.some((f) => /via lazy hop chunk\(s\): assets\/lazyPages-1\.js/.test(f)),
    );
  });
});

void describe('checkRequiredE2eAssets', () => {
  void it('passes when every E2E-referenced asset is present and fails when one is missing', () => {
    const full = [
      'assets/ActiveWorkoutSlot-a.js',
      'assets/ActiveWorkoutBar-a.js',
      'assets/SyncBadge-a.js',
      'assets/SidebarSyncBadge-a.js',
      'assets/TodaySyncBadge-a.js',
      'assets/engine-a.js',
      'assets/NutritionCard-a.js',
      'assets/CheckInDueCard-a.js',
      'assets/ProfileFields-a.js',
      'assets/ProgramOnboardingStep-a.js',
      'assets/WellbeingSettings-a.js',
      'assets/MoreHub-a.js',
      'assets/MuscleMapCanvas-a.js',
      'assets/ReadinessPromptSheet-a.js',
      'assets/DiaryPage-a.js',
      'assets/noticeHints-a.js',
      'assets/figtree-latin-wght-normal-a.woff2',
      'assets/catalog-a.js',
    ];
    assert.deepEqual(checkRequiredE2eAssets(full, REQUIRED_E2E_ASSETS), []);

    const withoutSlot = full.filter((f) => !f.includes('ActiveWorkoutSlot'));
    const failures = checkRequiredE2eAssets(withoutSlot, REQUIRED_E2E_ASSETS);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /Missing E2E-referenced asset ActiveWorkoutSlot/);
  });
});

void describe('analyzeShellWidgetClosures & checkShellWidgetClosures', () => {
  void it('passes when all shell widgets stay light and free of today-shared/schema-zod', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/ActiveWorkoutSlot-1.js', ['assets/db-open-1.js']],
      ['assets/SyncBadge-1.js', ['assets/refresh-cw-1.js', 'assets/shell-shared-1.js']],
      ['assets/SidebarSyncBadge-1.js', ['assets/SyncBadge-1.js', 'assets/status-1.js']],
      ['assets/TodaySyncBadge-1.js', ['assets/SyncBadge-1.js', 'assets/status-1.js']],
      ['assets/refresh-cw-1.js', []],
      ['assets/status-1.js', ['assets/shell-shared-1.js']],
    ]);
    const gzip = new Map<string, number>([
      ['assets/ActiveWorkoutSlot-1.js', 800],
      ['assets/SyncBadge-1.js', 2_200],
      ['assets/SidebarSyncBadge-1.js', 200],
      ['assets/TodaySyncBadge-1.js', 220],
      ['assets/refresh-cw-1.js', 350],
      ['assets/status-1.js', 210],
    ]);
    const reports = analyzeShellWidgetClosures(edges, INITIAL, gzip, SHELL_WIDGET_SPECS);
    assert.deepEqual(checkShellWidgetClosures(reports), []);
  });

  void it('fails when a shell widget is missing, pulls today-shared/schema-zod, or exceeds cap', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/SyncBadge-1.js', ['assets/today-shared-1.js']],
      ['assets/today-shared-1.js', ['assets/schema-zod-1.js']],
      ['assets/schema-zod-1.js', []],
      ['assets/SidebarSyncBadge-1.js', ['assets/SyncBadge-1.js']],
      ['assets/TodaySyncBadge-1.js', ['assets/SyncBadge-1.js']],
    ]);
    const gzip = new Map<string, number>([
      ['assets/SyncBadge-1.js', 2_000],
      ['assets/today-shared-1.js', 78_000],
      ['assets/schema-zod-1.js', 37_000],
      ['assets/SidebarSyncBadge-1.js', 200],
      ['assets/TodaySyncBadge-1.js', 220],
    ]);
    const reports = analyzeShellWidgetClosures(edges, INITIAL, gzip, SHELL_WIDGET_SPECS);
    const failures = checkShellWidgetClosures(reports);
    assert.ok(failures.some((f) => /ActiveWorkoutSlot has no dedicated chunk/.test(f)));
    assert.ok(failures.some((f) => /SyncBadge.*pulls forbidden chunk\(s\)/.test(f)));
    assert.ok(failures.some((f) => /SyncBadge extra closure is/.test(f)));
  });
});

void describe('checkNoticeHintsIsolation', () => {
  void it('fails if noticeHints statically imports any lazy chunk', () => {
    const okEdges = new Map<string, readonly string[]>([
      ['assets/noticeHints-1.js', ['assets/shell-shared-1.js']],
    ]);
    assert.deepEqual(checkNoticeHintsIsolation(okEdges, INITIAL), []);

    const badEdges = new Map<string, readonly string[]>([
      ['assets/noticeHints-1.js', ['assets/today-shared-1.js']],
    ]);
    const failures = checkNoticeHintsIsolation(badEdges, INITIAL);
    assert.equal(failures.length, 1);
    assert.match(failures[0] ?? '', /noticeHints-1\.js has lazy static import/);
  });
});

void describe('analyzeRouteClosures & checkRouteClosures (PERF-CHUNKS)', () => {
  void it('passes when light routes and engine respect forbidden-chunk rules and byte caps', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/ui-surfaces-1.js', ['assets/shell-shared-1.js']],
      ['assets/ui-controls-1.js', ['assets/shell-shared-1.js']],
      ['assets/schema-zod-1.js', ['assets/db-open-1.js']],
      ['assets/SplitPane-1.js', []],
      ['assets/MoreHub-1.js', ['assets/ui-surfaces-1.js', 'assets/shell-shared-1.js']],
      ['assets/SettingsHost-1.js', ['assets/ui-surfaces-1.js', 'assets/SplitPane-1.js']],
      ['assets/AboutPage-1.js', ['assets/ui-surfaces-1.js']],
      [
        'assets/GeneralSettingsSection-1.js',
        ['assets/ui-surfaces-1.js', 'assets/ui-controls-1.js', 'assets/schema-zod-1.js'],
      ],
      [
        'assets/PrivacySettingsSection-1.js',
        ['assets/ui-surfaces-1.js', 'assets/ui-controls-1.js', 'assets/schema-zod-1.js'],
      ],
      [
        'assets/StorageSettingsSection-1.js',
        ['assets/ui-surfaces-1.js', 'assets/ui-controls-1.js', 'assets/schema-zod-1.js'],
      ],
      [
        'assets/LicensesPage-1.js',
        ['assets/ui-surfaces-1.js', 'assets/ui-controls-1.js', 'assets/schema-zod-1.js'],
      ],
      [
        'assets/DiagnosticsPage-1.js',
        ['assets/ui-surfaces-1.js', 'assets/ui-controls-1.js', 'assets/schema-zod-1.js'],
      ],
      ['assets/engine-1.js', ['assets/schema-zod-1.js']],
    ]);
    const gzip = new Map<string, number>([
      ['assets/ui-surfaces-1.js', 2_800],
      ['assets/ui-controls-1.js', 16_000],
      ['assets/schema-zod-1.js', 43_000],
      ['assets/SplitPane-1.js', 700],
      ['assets/MoreHub-1.js', 2_000],
      ['assets/SettingsHost-1.js', 1_200],
      ['assets/AboutPage-1.js', 2_000],
      ['assets/GeneralSettingsSection-1.js', 2_500],
      ['assets/PrivacySettingsSection-1.js', 2_000],
      ['assets/StorageSettingsSection-1.js', 2_000],
      ['assets/LicensesPage-1.js', 2_500],
      ['assets/DiagnosticsPage-1.js', 12_000],
      ['assets/engine-1.js', 10_000],
    ]);
    const reports = analyzeRouteClosures(edges, INITIAL, gzip, ROUTE_CLOSURE_SPECS);
    assert.deepEqual(checkRouteClosures(reports), []);
  });

  void it('fails when a route pulls forbidden chunks, exceeds its cap, or is missing', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/today-shared-1.js', ['assets/schema-zod-1.js']],
      ['assets/schema-zod-1.js', []],
      ['assets/ui-surfaces-1.js', []],
      ['assets/MoreHub-1.js', ['assets/today-shared-1.js']],
      ['assets/GeneralSettingsSection-1.js', ['assets/today-shared-1.js']],
      ['assets/engine-1.js', ['assets/ui-surfaces-1.js', 'assets/schema-zod-1.js']],
    ]);
    const gzip = new Map<string, number>([
      ['assets/today-shared-1.js', 76_000],
      ['assets/schema-zod-1.js', 37_000],
      ['assets/ui-surfaces-1.js', 2_800],
      ['assets/MoreHub-1.js', 2_000],
      ['assets/GeneralSettingsSection-1.js', 2_500],
      ['assets/engine-1.js', 10_000],
    ]);
    const reports = analyzeRouteClosures(edges, INITIAL, gzip, ROUTE_CLOSURE_SPECS);
    const failures = checkRouteClosures(reports);
    assert.ok(failures.some((f) => /Route MoreHub.*pulls forbidden chunk\(s\)/.test(f)));
    assert.ok(failures.some((f) => /Route MoreHub lazy closure is/.test(f)));
    assert.ok(failures.some((f) => /Guarded route chunk SettingsHost is missing/.test(f)));
    assert.ok(
      failures.some((f) => /Route GeneralSettingsSection.*pulls forbidden chunk\(s\)/.test(f)),
    );
    assert.ok(failures.some((f) => /Route engine.*pulls forbidden chunk\(s\)/.test(f)));
  });
});

void describe('checkLeafGroupIsolation (PERF-CHUNKS)', () => {
  void it('passes when leaf groups are lazy and have zero lazy static dependencies', () => {
    const edges = new Map<string, readonly string[]>([
      ['assets/ui-surfaces-1.js', ['assets/shell-shared-1.js']],
      ['assets/ui-controls-1.js', ['assets/shell-shared-1.js']],
      ['assets/schema-zod-1.js', ['assets/db-open-1.js']],
    ]);
    assert.deepEqual(checkLeafGroupIsolation(edges, INITIAL, LEAF_CHUNK_GROUPS), []);
  });

  void it('fails when a leaf group is missing, initial, or statically imports a lazy chunk', () => {
    const initialWithLeaf = new Set([...INITIAL, 'assets/ui-surfaces-1.js']);
    const edges = new Map<string, readonly string[]>([
      ['assets/ui-surfaces-1.js', []],
      ['assets/schema-zod-1.js', ['assets/today-shared-1.js']],
      ['assets/today-shared-1.js', []],
    ]);
    const failures = checkLeafGroupIsolation(edges, initialWithLeaf, LEAF_CHUNK_GROUPS);
    assert.ok(failures.some((f) => /ui-surfaces-1\.js leaked into the initial route/.test(f)));
    assert.ok(failures.some((f) => /Missing leaf chunk assets\/ui-controls-\*\.js/.test(f)));
    assert.ok(
      failures.some((f) =>
        /Leaf chunk assets\/schema-zod-1\.js has lazy static import\(s\): assets\/today-shared-1\.js/.test(
          f,
        ),
      ),
    );
  });
});

void describe('expandRegexAlternatives & checkChunkGroupPatterns (PERF-CHUNKS)', () => {
  void it('expands nested non-capturing alternations while keeping lookaheads and quantifiers', () => {
    assert.deepEqual(expandRegexAlternatives('apps/web/src/ui/(?:Card|Banner)\\.tsx$'), [
      'apps/web/src/ui/Card\\.tsx$',
      'apps/web/src/ui/Banner\\.tsx$',
    ]);
    assert.deepEqual(
      expandRegexAlternatives('apps/web/src/db/(?:hooks|read/(?:catalog|records))\\.ts$'),
      [
        'apps/web/src/db/hooks\\.ts$',
        'apps/web/src/db/read/catalog\\.ts$',
        'apps/web/src/db/read/records\\.ts$',
      ],
    );
    assert.deepEqual(
      expandRegexAlternatives('packages/core/src/schema/(?!base\\.ts$|values\\.ts$)'),
      ['packages/core/src/schema/(?!base\\.ts$|values\\.ts$)'],
    );
    assert.deepEqual(expandRegexAlternatives('apps/web/src/features/a\\.[tj]sx?$'), [
      'apps/web/src/features/a\\.[tj]sx?$',
    ]);
  });

  void it('passes when every expanded alternative matches a module in its target chunk', () => {
    const report = {
      chunks: {
        'assets/ui-surfaces-a.js': {
          'apps/web/src/ui/Card.tsx': 5000,
          'apps/web/src/ui/Banner.tsx': 4000,
        },
        'assets/schema-zod-b.js': {
          'packages/core/src/schema/registry.ts': 1700,
        },
      },
      groups: [
        { name: 'ui-surfaces', patterns: ['apps/web/src/ui/(?:Card|Banner)\\.tsx$'] },
        {
          name: 'schema-zod',
          patterns: ['packages/core/src/schema/(?!base\\.ts$|defaults\\.ts$)'],
        },
      ],
    };
    assert.deepEqual(checkChunkGroupPatterns(report), []);
  });

  void it('fails on missing report/groups, missing chunk, dead alternative, or shadowed module', () => {
    assert.equal(checkChunkGroupPatterns(null).length, 1);
    assert.equal(checkChunkGroupPatterns({ chunks: {} }).length, 1);

    const report = {
      chunks: {
        'assets/ui-surfaces-a.js': {
          'apps/web/src/ui/Card.tsx': 5000,
        },
        'assets/app-shell-b.js': {
          'apps/web/src/ui/Banner.tsx': 4000,
        },
      },
      groups: [
        {
          name: 'ui-surfaces',
          patterns: ['apps/web/src/ui/(?:Card|Banner|DeletedWidget)\\.tsx$'],
        },
        {
          name: 'missing-group',
          patterns: ['apps/web/src/missing\\.ts$'],
        },
      ],
    };
    const failures = checkChunkGroupPatterns(report);
    assert.equal(failures.length, 3);
    assert.ok(
      failures.some((f) => /Banner\\\.tsx\$" matched no module in assets\/ui-surfaces/.test(f)),
    );
    assert.ok(
      failures.some((f) => /DeletedWidget\\\.tsx\$" matched no module in the build/.test(f)),
    );
    assert.ok(failures.some((f) => /Chunk group "missing-group" emitted no/.test(f)));
  });
});
