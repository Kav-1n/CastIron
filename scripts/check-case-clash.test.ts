// Tests of check:case. Run with `node --test scripts/check-case-clash.test.ts` (Node's own runner: the root Vitest
// projects don't cover scripts/).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findCaseClashes } from './check-case-clash.ts';

void describe('findCaseClashes', () => {
  void it('flags a logic module and a component whose import paths differ only in case', () => {
    // The 2026-12-09 Windows build: `./WeekStrip` resolved to weekStrip.ts.
    assert.deepEqual(
      findCaseClashes([
        'apps/web/src/diary/DiaryPage.tsx',
        'apps/web/src/diary/WeekStrip.tsx',
        'apps/web/src/diary/weekStrip.ts',
        'apps/web/src/diary/WeekStrip.test.tsx',
        'apps/web/src/diary/weekStrip.test.ts',
      ]),
      [
        {
          kind: 'module',
          key: 'apps/web/src/diary/weekstrip',
          paths: ['apps/web/src/diary/WeekStrip.tsx', 'apps/web/src/diary/weekStrip.ts'],
        },
        {
          kind: 'module',
          key: 'apps/web/src/diary/weekstrip.test',
          paths: ['apps/web/src/diary/WeekStrip.test.tsx', 'apps/web/src/diary/weekStrip.test.ts'],
        },
      ],
    );
  });

  void it('flags files and folders that differ only in case', () => {
    assert.deepEqual(
      findCaseClashes(['docs/README.md', 'docs/readme.md', 'Assets/a.png', 'assets/b.png']),
      [
        { kind: 'path', key: 'assets', paths: ['Assets', 'assets'] },
        { kind: 'path', key: 'docs/readme.md', paths: ['docs/README.md', 'docs/readme.md'] },
      ],
    );
  });

  void it('reports a folder clash once, not again for every path below it', () => {
    assert.deepEqual(findCaseClashes(['Lib/util/a.md', 'lib/util/b.md', 'lib/util/c.md']), [
      { kind: 'path', key: 'lib', paths: ['Lib', 'lib'] },
    ]);
  });

  void it('flags a declaration file against a module of another case', () => {
    assert.deepEqual(findCaseClashes(['src/Types.d.ts', 'src/types.ts']), [
      { kind: 'module', key: 'src/types', paths: ['src/Types.d.ts', 'src/types.ts'] },
    ]);
  });

  void it('passes paths of one spelling and extensions that an import never leaves out', () => {
    assert.deepEqual(
      findCaseClashes([
        'src/logger/SetRow.tsx',
        'src/logger/setRow.css',
        'src/chart/chart.ts',
        'src/chart/chart.tsx',
        'src/chart/chart.d.ts',
        'src/WeekStrip.tsx',
        'src/weekStripModel.ts',
        '',
      ]),
      [],
    );
  });
});
