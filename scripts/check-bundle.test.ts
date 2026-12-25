// Tests of the bundle guard's pure parts (B4c). Run with `node --test scripts/check-bundle.test.ts` (Node's own runner:
// the root Vitest projects don't cover scripts/).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkSyncDepLists,
  FORBIDDEN_INITIAL_MODULES,
  MAX_INITIAL_PRELOAD_GZIP_BYTES,
  checkInitialPreloadLists,
  checkLazyCssPreloads,
  checkShellSharedCycles,
  extractPreloadDeps,
  findHtmlStylesheets,
  findStaticImports,
  forbiddenModules,
  formatInitialJsPreloadFailure,
  formatShellSharedCycleFailure,
  initialModules,
  largestModules,
  parseChunkModulesReport,
  preloadListGzipBytes,
  stripPreloadLists,
} from './check-bundle.ts';

const report = parseChunkModulesReport({
  chunks: {
    'assets/index-a.js': {
      'apps/web/src/main.tsx': 900,
      'packages/core/src/schema/base.ts': 40,
      'packages/core/src/schema/values.ts': 400,
      '\0rolldown/runtime.js': 30,
    },
    'assets/open-b.js': {
      'node_modules/dexie/dist/dexie.js': 200_000,
      'node_modules/zod/v4/core/schemas.js': 50_000,
      'packages/core/src/schema/tables/settings.ts': 7_000,
    },
    'assets/schema-c.js': {
      'node_modules/zod/v4/classic/schemas.js': 25_000,
      'node_modules/@castiron/core/src/schema/tables/targets.ts': 2_000,
    },
  },
});

void describe('parseChunkModulesReport', () => {
  void it('rejects a report without chunks or with bad lengths', () => {
    assert.throws(() => parseChunkModulesReport(null), /no "chunks"/);
    assert.throws(() => parseChunkModulesReport({ chunks: [] }), /no "chunks"/);
    assert.throws(() => parseChunkModulesReport({ chunks: { 'a.js': [] } }), /not a module map/);
    assert.throws(
      () => parseChunkModulesReport({ chunks: { 'a.js': { m: -1 } } }),
      /no valid length/,
    );
  });

  void it('parses optional codeSplitting groups and rejects malformed ones', () => {
    const parsed = parseChunkModulesReport({
      chunks: { 'assets/ui-surfaces-a.js': { 'apps/web/src/ui/Card.tsx': 500 } },
      groups: [{ name: 'ui-surfaces', patterns: ['apps/web/src/ui/Card\\.tsx$'] }],
    });
    assert.deepEqual(parsed.groups, [
      { name: 'ui-surfaces', patterns: ['apps/web/src/ui/Card\\.tsx$'] },
    ]);
    assert.throws(
      () => parseChunkModulesReport({ chunks: {}, groups: 'bad' }),
      /"groups" is not an array/,
    );
    assert.throws(
      () => parseChunkModulesReport({ chunks: {}, groups: [{ name: '', patterns: ['a'] }] }),
      /no valid name/,
    );
    assert.throws(
      () => parseChunkModulesReport({ chunks: {}, groups: [{ name: 'g', patterns: [] }] }),
      /no valid patterns array/,
    );
  });
});

void describe('initialModules', () => {
  void it('lists only the modules of the given chunks', () => {
    const ids = initialModules(report, ['assets/index-a.js']).map((m) => m.id);
    assert.deepEqual(ids, [
      'apps/web/src/main.tsx',
      'packages/core/src/schema/base.ts',
      'packages/core/src/schema/values.ts',
      '\0rolldown/runtime.js',
    ]);
  });

  void it('fails when an initial chunk is missing from the report (stale report)', () => {
    assert.throws(
      () => initialModules(report, ['assets/index-z.js']),
      /not in chunk-modules\.json/,
    );
  });
});

void describe('forbiddenModules', () => {
  void it('names zod and table-schema modules with their chunk, and nothing zod-free', () => {
    const found = forbiddenModules(
      initialModules(report, ['assets/index-a.js', 'assets/open-b.js', 'assets/schema-c.js']),
    ).map(({ module, what }) => `${module.id} ${what} ${module.chunk}`);
    assert.equal(found.length, 4);
    assert.match(
      found[0] ?? '',
      /^node_modules\/zod\/v4\/core\/schemas\.js .* assets\/open-b\.js$/,
    );
    assert.match(found[1] ?? '', /^packages\/core\/src\/schema\/tables\/settings\.ts /);
    assert.match(found[2] ?? '', /^node_modules\/zod\/v4\/classic\/schemas\.js /);
    assert.match(
      found[3] ?? '',
      /^node_modules\/@castiron\/core\/src\/schema\/tables\/targets\.ts /,
    );
  });

  void it('passes an initial route without them', () => {
    assert.deepEqual(forbiddenModules(initialModules(report, ['assets/index-a.js'])), []);
  });

  void it('does not match look-alike paths', () => {
    const ids = [
      'node_modules/zod-to-json/index.js',
      'packages/core/src/schema/tablesx/a.ts',
      'packages/core/src/schema/tableNames.ts',
    ];
    for (const id of ids) {
      assert.equal(
        FORBIDDEN_INITIAL_MODULES.some(({ re }) => re.test(id)),
        false,
        id,
      );
    }
  });
});

void describe('largestModules', () => {
  void it('sorts by rendered length, largest first, and keeps the first count', () => {
    const all = initialModules(report, ['assets/index-a.js', 'assets/open-b.js']);
    assert.deepEqual(
      largestModules(all, 3).map((m) => m.id),
      [
        'node_modules/dexie/dist/dexie.js',
        'node_modules/zod/v4/core/schemas.js',
        'packages/core/src/schema/tables/settings.ts',
      ],
    );
  });
});

void describe('findStaticImports', () => {
  void it('follows static imports and ignores dynamic ones', () => {
    const code =
      'import{a as b}from"./open-b.js";import"./side.js";const s=()=>import("./schema-c.js");';
    const found = findStaticImports(code);
    assert.ok(found.includes('./open-b.js'));
    assert.ok(found.includes('./side.js'));
    assert.ok(!found.includes('./schema-c.js'));
  });
});

void describe('preload-dependency list guard (BND-preload)', () => {
  void it('leaves chunks with emptied [] preload lists unchanged and counts 0 gzip bytes', () => {
    const code =
      'import{t as e}from"./preload-helper-abc.js";const load=()=>e(()=>import("./LazyPage-xyz.js"),[]);export{load};';
    assert.equal(stripPreloadLists(code, 'assets/routes.js'), code);
    assert.equal(preloadListGzipBytes(code, 'assets/routes.js'), 0);
  });

  void it('strips Vite __vite__mapDeps tables and call sites to match the emptied output', () => {
    const header =
      'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/LazyPage-xyz.js","assets/Dialog-123.js","assets/schema-456.js"])))=>i.map(i=>d[i]);\n';
    const withPreload = `${header}import{t as e}from"./preload-helper-abc.js";const a=()=>e(()=>import("./LazyPage-xyz.js"),__vite__mapDeps([0,1,2])),b=()=>e(()=>import("./Other-789.js"),__vite__mapDeps([1]));export{a,b};`;
    const expected =
      'import{t as e}from"./preload-helper-abc.js";const a=()=>e(()=>import("./LazyPage-xyz.js"),[]),b=()=>e(()=>import("./Other-789.js"),[]);export{a,b};';
    assert.equal(stripPreloadLists(withPreload, 'assets/commands.js'), expected);
    assert.ok(preloadListGzipBytes(withPreload, 'assets/commands.js') > 0);
  });

  void it('fails loudly if a future Vite version emits an unrecognized __vite__mapDeps shape', () => {
    const changedShape =
      'const __vite__mapDeps = (idx) => table[idx];\nexport const a = () => __vite__mapDeps(0);';
    assert.throws(
      () => stripPreloadLists(changedShape, 'assets/index-new.js'),
      /Unrecognized __vite__mapDeps format in assets\/index-new\.js/,
    );
  });

  void it('passes under the 1 KB budget and fails with per-chunk details when preload lists regress', () => {
    const clean = checkInitialPreloadLists([
      {
        chunk: 'assets/index-a.js',
        code: 'import{t as e}from"./preload-helper.js";export const p=()=>e(()=>import("./Lazy.js"),[]);',
      },
    ]);
    assert.equal(clean.totalGzipBytes, 0);
    assert.deepEqual(clean.perChunk, []);
    assert.equal(clean.exceeded, false);

    // Build realistic hashed asset names so gzip cannot collapse identical strings into a few bytes.
    const deps = Array.from(
      { length: 90 },
      (_, idx) =>
        `"assets/chunk-${idx.toString(36)}-${(((idx + 1) * 2654435761) >>> 0).toString(16)}.js"`,
    ).join(',');
    const indexList = Array.from({ length: 90 }, (_, idx) => String(idx)).join(',');
    const bloatedChunk = `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=[${deps}])))=>i.map(i=>d[i]);\nimport{t as e}from"./preload-helper.js";export const load=()=>e(()=>import("./Page.js"),__vite__mapDeps([${indexList}]));`;

    const bloated = checkInitialPreloadLists([
      { chunk: 'assets/commands-1.js', code: bloatedChunk },
      { chunk: 'assets/routes-2.js', code: bloatedChunk },
    ]);
    assert.ok(
      bloated.totalGzipBytes > MAX_INITIAL_PRELOAD_GZIP_BYTES,
      `expected > ${String(MAX_INITIAL_PRELOAD_GZIP_BYTES)}, got ${String(bloated.totalGzipBytes)}`,
    );
    assert.equal(bloated.exceeded, true);
    assert.equal(bloated.perChunk.length, 2);
    assert.equal(bloated.perChunk[0]?.chunk, 'assets/commands-1.js');
    assert.equal(bloated.perChunk[1]?.chunk, 'assets/routes-2.js');
  });

  void it('enforces the exact 1 KB preload-list budget boundary and handles CSS-only m.f lists', () => {
    const cssOnlyChunk =
      'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/WorkoutLoggerPage-D2QM0gi5.css"])))=>i.map(i=>d[i]);\n' +
      'import{t as e}from"./preload-helper.js";export const load=()=>e(()=>import("./WorkoutLoggerPage-Erpquu2d.js"),__vite__mapDeps([0]));';
    assert.deepEqual(extractPreloadDeps(cssOnlyChunk, 'assets/routes.js'), [
      'assets/WorkoutLoggerPage-D2QM0gi5.css',
    ]);
    const cost = preloadListGzipBytes(cssOnlyChunk, 'assets/routes.js');
    assert.ok(cost > 0 && cost < MAX_INITIAL_PRELOAD_GZIP_BYTES);
    assert.equal(
      checkInitialPreloadLists([{ chunk: 'assets/routes.js', code: cssOnlyChunk }], cost).exceeded,
      false,
    );
    assert.equal(
      checkInitialPreloadLists([{ chunk: 'assets/routes.js', code: cssOnlyChunk }], cost - 1)
        .exceeded,
      true,
    );
  });

  void it('fails loudly in checkInitialPreloadLists and extractPreloadDeps when __vite__mapDeps format changes', () => {
    const driftedDecl =
      'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.files||(m.files=["assets/uPlot-1.css"])))=>i.map(i=>d[i]);\n' +
      'export const load=()=>__vite__mapDeps([0]);';
    assert.throws(
      () => extractPreloadDeps(driftedDecl, 'assets/BodyPage-1.js'),
      /Unrecognized __vite__mapDeps format in assets\/BodyPage-1\.js/,
    );
    assert.throws(
      () => checkInitialPreloadLists([{ chunk: 'assets/routes-1.js', code: driftedDecl }]),
      /Unrecognized __vite__mapDeps format in assets\/routes-1\.js/,
    );
  });
});

void describe('lazy CSS preload guard (BND-preload review issue 2)', () => {
  const htmlWithIndexOnly =
    '<!doctype html><html><head><link rel="stylesheet" crossorigin href="/assets/index-BCh_gNHK.css"></head><body></body></html>';
  const routesWithLoggerCss =
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/WorkoutLoggerPage-D2QM0gi5.css"])))=>i.map(i=>d[i]);\n' +
    'import{t as e}from"./preload-helper.js";export const r=()=>e(()=>import("./WorkoutLoggerPage-1.js"),__vite__mapDeps([0]));';
  const bodyPageWithUPlotCss =
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/uPlot-CnsZ1jie.css"])))=>i.map(i=>d[i]);\n' +
    'import{t as e}from"./preload-helper.js";export const b=()=>e(()=>import("./Chart-1.js"),__vite__mapDeps([0]));';
  const emptyInitialChunk =
    'import{t as e}from"./preload-helper.js";export const x=()=>e(()=>import("./Lazy-1.js"),[]);';

  void it('extracts stylesheet links from index.html', () => {
    assert.deepEqual(findHtmlStylesheets(htmlWithIndexOnly), ['assets/index-BCh_gNHK.css']);
  });

  void it('passes when uPlot CSS stays in lazy BodyPage mapDeps and out of index.html and initial preload lists', () => {
    const result = checkLazyCssPreloads({
      htmlStylesheets: findHtmlStylesheets(htmlWithIndexOnly),
      initialChunks: [
        { chunk: 'assets/index-1.js', code: emptyInitialChunk },
        { chunk: 'assets/routes-1.js', code: routesWithLoggerCss },
      ],
      allChunks: [
        { chunk: 'assets/index-1.js', code: emptyInitialChunk },
        { chunk: 'assets/routes-1.js', code: routesWithLoggerCss },
        { chunk: 'assets/BodyPage-1.js', code: bodyPageWithUPlotCss },
      ],
      emittedCssFiles: [
        'assets/index-BCh_gNHK.css',
        'assets/WorkoutLoggerPage-D2QM0gi5.css',
        'assets/uPlot-CnsZ1jie.css',
      ],
    });
    assert.deepEqual(result.lazyCssFiles, [
      'assets/WorkoutLoggerPage-D2QM0gi5.css',
      'assets/uPlot-CnsZ1jie.css',
    ]);
    assert.deepEqual(result.initialJsPreloadDeps, []);
    assert.deepEqual(result.leakedHtmlCss, []);
    assert.deepEqual(result.leakedInitialCss, []);
    assert.deepEqual(result.unreferencedLazyCss, []);
  });

  void it('fails if BodyPage uPlot CSS leaks into index.html or an initial chunk preload list', () => {
    const leakedHtml =
      '<!doctype html><html><head>' +
      '<link rel="stylesheet" href="/assets/index-1.css">' +
      '<link rel="stylesheet" href="/assets/uPlot-CnsZ1jie.css">' +
      '</head></html>';
    const leaked = checkLazyCssPreloads({
      htmlStylesheets: findHtmlStylesheets(leakedHtml),
      initialChunks: [{ chunk: 'assets/index-1.js', code: bodyPageWithUPlotCss }],
      allChunks: [{ chunk: 'assets/index-1.js', code: bodyPageWithUPlotCss }],
      emittedCssFiles: ['assets/index-1.css', 'assets/uPlot-CnsZ1jie.css'],
    });
    assert.equal(leaked.leakedHtmlCss.length, 1);
    assert.equal(leaked.leakedHtmlCss[0]?.css, 'assets/uPlot-CnsZ1jie.css');
    assert.equal(leaked.leakedInitialCss.length, 1);
    assert.equal(leaked.leakedInitialCss[0]?.chunk, 'assets/index-1.js');
  });

  void it('fails if a lazy CSS file is dropped from every chunk mapDeps (FOUC regression) or if JS deps return', () => {
    const initialWithJsDep =
      'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/LazyPage-1.js"])))=>i.map(i=>d[i]);\n' +
      'export const load=()=>__vite__mapDeps([0]);';
    const dropped = checkLazyCssPreloads({
      htmlStylesheets: ['assets/index-1.css'],
      initialChunks: [{ chunk: 'assets/routes-1.js', code: initialWithJsDep }],
      allChunks: [
        { chunk: 'assets/routes-1.js', code: initialWithJsDep },
        { chunk: 'assets/BodyPage-1.js', code: emptyInitialChunk },
      ],
      emittedCssFiles: ['assets/index-1.css', 'assets/uPlot-CnsZ1jie.css'],
    });
    assert.deepEqual(dropped.unreferencedLazyCss, ['assets/uPlot-CnsZ1jie.css']);
    assert.deepEqual(dropped.initialJsPreloadDeps, [
      { chunk: 'assets/routes-1.js', dep: 'assets/LazyPage-1.js' },
    ]);
  });

  void it('aggregates non-CSS preload failures into one summary line per run (not hundreds)', () => {
    const manyDeps = [
      ...Array.from({ length: 120 }, (_, i) => ({
        chunk: 'assets/commands-1.js',
        dep: `assets/a-${String(i)}.js`,
      })),
      ...Array.from({ length: 80 }, (_, i) => ({
        chunk: 'assets/routes-2.js',
        dep: `assets/b-${String(i)}.js`,
      })),
    ];
    const line = formatInitialJsPreloadFailure(manyDeps);
    assert.equal(line.includes('\n'), false);
    assert.match(line, /^FAIL: 200 non-CSS preload dep\(s\) across 2 initial-route chunk\(s\):/);
    assert.match(line, /assets\/commands-1\.js \(120\), assets\/routes-2\.js \(80\)/);
  });
});

void describe('shell-shared import cycle guard (K32 / P3)', () => {
  void it('passes an acyclic chunk graph where dependents import shell-shared and its deps stay leaves', () => {
    const cycles = checkShellSharedCycles([
      {
        chunk: 'assets/index-1.js',
        code: 'import{a}from"./shell-shared-abc.js";export{a};',
      },
      {
        chunk: 'assets/shell-shared-abc.js',
        code: 'import{r}from"./rolldown-runtime-1.js";import{b}from"./Button-1.js";export{r,b};',
      },
      {
        chunk: 'assets/Button-1.js',
        code: 'import{r}from"./rolldown-runtime-1.js";export const b=r;',
      },
      {
        chunk: 'assets/rolldown-runtime-1.js',
        code: 'export const r=1;',
      },
      {
        chunk: 'assets/LazyPage-1.js',
        code: 'import{a}from"./shell-shared-abc.js";const d=()=>import("./Button-1.js");export{a,d};',
      },
    ]);
    assert.deepEqual(cycles, []);
  });

  void it('fails with one clear line on a direct or transitive static import cycle back to shell-shared', () => {
    const direct = checkShellSharedCycles([
      {
        chunk: 'assets/shell-shared-abc.js',
        code: 'import{b}from"./Button-1.js";export{b};',
      },
      {
        chunk: 'assets/Button-1.js',
        code: 'import{x}from"./shell-shared-abc.js";export const b=x;',
      },
    ]);
    assert.deepEqual(direct, [
      {
        chunk: 'assets/shell-shared-abc.js',
        path: ['assets/shell-shared-abc.js', 'assets/Button-1.js', 'assets/shell-shared-abc.js'],
      },
    ]);
    const directLine = formatShellSharedCycleFailure(direct);
    assert.equal(directLine.includes('\n'), false);
    assert.match(
      directLine,
      /^FAIL: shell-shared chunk has a circular static import: assets\/shell-shared-abc\.js -> assets\/Button-1\.js -> assets\/shell-shared-abc\.js /,
    );

    const transitive = checkShellSharedCycles([
      {
        chunk: 'assets/shell-shared-abc.js',
        code: 'import{a}from"./chunk-a.js";export{a};',
      },
      {
        chunk: 'assets/chunk-a.js',
        code: 'import{b}from"./chunk-b.js";export{b};',
      },
      {
        chunk: 'assets/chunk-b.js',
        code: 'import"./shell-shared-abc.js";export const b=1;',
      },
    ]);
    assert.deepEqual(transitive, [
      {
        chunk: 'assets/shell-shared-abc.js',
        path: [
          'assets/shell-shared-abc.js',
          'assets/chunk-a.js',
          'assets/chunk-b.js',
          'assets/shell-shared-abc.js',
        ],
      },
    ]);
    const transitiveLine = formatShellSharedCycleFailure(transitive);
    assert.equal(transitiveLine.includes('\n'), false);
    assert.match(
      transitiveLine,
      /assets\/shell-shared-abc\.js -> assets\/chunk-a\.js -> assets\/chunk-b\.js -> assets\/shell-shared-abc\.js/,
    );
  });

  void it('ignores dynamic imports back to shell-shared (not a static module cycle)', () => {
    const cycles = checkShellSharedCycles([
      {
        chunk: 'assets/shell-shared-abc.js',
        code: 'import{a}from"./chunk-a.js";export{a};',
      },
      {
        chunk: 'assets/chunk-a.js',
        code: 'export const load=()=>import("./shell-shared-abc.js");',
      },
    ]);
    assert.deepEqual(cycles, []);
  });
});

void describe('checkSyncDepLists', () => {
  const chunk = (name: string, code = '') => ({ chunk: `assets/${name}-AAAAAAAA.js`, code });
  const list = (name: string): string => `"/assets/dep-AAAAAAAA.js,/assets/${name}-AAAAAAAA.js"`;
  const built = (code: string) => [
    chunk('index', code),
    ...['dep', 'lifecycle', 'engine', 'account'].map((name) => chunk(name)),
  ];
  const all = `a(${list('lifecycle')}),b(${list('engine')}),c(${list('account')})`;

  void it('passes a build with the three lists', () => {
    assert.deepEqual(checkSyncDepLists(built(all)), []);
  });

  void it('fails on a placeholder that is left, and on each missing list', () => {
    const code = 'a("__SYNC_DEPS_lifecycle__"),b(""),c("__SYNC_DEPS_New-Chunk2__")';
    const failures = checkSyncDepLists(built(code));
    assert.equal(failures.length, 5);
    assert.match(failures.join('\n'), /__SYNC_DEPS_New-Chunk2__/);
  });

  void it('fails on a list with only the chunk itself, or naming a file that was not emitted', () => {
    const alone = all.replace(list('engine'), '"/assets/engine-AAAAAAAA.js"');
    assert.match(checkSyncDepLists(built(alone)).join(), /engine chunk/);
    const gone = all.replace('/assets/dep-', '/assets/gone-');
    assert.match(checkSyncDepLists(built(gone)).join(), /gone-AAAAAAAA\.js, which was not emitted/);
  });
});
