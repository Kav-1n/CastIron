// Tests of the bundle guard's pure parts (B4c). Run with `node --test scripts/check-bundle.test.ts` (Node's own runner:
// the root Vitest projects don't cover scripts/).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FORBIDDEN_INITIAL_MODULES,
  findStaticImports,
  forbiddenModules,
  initialModules,
  largestModules,
  parseChunkModulesReport,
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
