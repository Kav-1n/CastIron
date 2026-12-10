// Tests of the K100 Today-cards static chunk graph guard in scripts/perf/route-chunks.ts.
// Run with `node --test scripts/perf/route-chunks.test.ts`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_INITIAL_JS_CHUNKS,
  MAX_TODAY_CARDS_CHAIN_DEPTH,
  MAX_TODAY_CARDS_LAZY_CHUNKS,
  analyzeTodayCardChunkGraph,
  buildStaticImportGraph,
  checkTodayCardChunkGraph,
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
    assert.match(failures[0] ?? '', /reaches 9 lazy JS chunks \(budget: 8/);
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
    assert.match(failures[0] ?? '', /Initial JS chunk count is 17 \(budget: 16/);
  });
});
