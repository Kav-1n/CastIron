// Tests of the bundle guard's pure parts (B4c). Run with `node --test scripts/check-bundle.test.ts` (Node's own runner:
// the root Vitest projects don't cover scripts/).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FORBIDDEN_INITIAL_MODULES,
  MAX_INITIAL_PRELOAD_GZIP_BYTES,
  checkInitialPreloadLists,
  findStaticImports,
  forbiddenModules,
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
});
