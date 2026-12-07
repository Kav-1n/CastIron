// Tests of lint:changed's pure parts. Run with `node --test scripts/lint-changed.test.ts` (Node's own runner: the root
// Vitest projects don't cover scripts/).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INTEGRATION_BRANCH, pickBase, selectLintable } from './lint-changed.ts';

void describe('pickBase', () => {
  void it('uses LINT_BASE when it is set', () => {
    assert.equal(
      pickBase('HEAD~3', () => true),
      'HEAD~3',
    );
  });

  void it('prefers the local integration branch, then its origin copy', () => {
    assert.equal(
      pickBase(undefined, () => true),
      INTEGRATION_BRANCH,
    );
    assert.equal(
      pickBase('', (ref) => ref.startsWith('origin/')),
      `origin/${INTEGRATION_BRANCH}`,
    );
  });

  void it('returns undefined when neither branch exists', () => {
    assert.equal(
      pickBase(undefined, () => false),
      undefined,
    );
  });
});

void describe('selectLintable', () => {
  const all = (): boolean => true;

  void it('keeps the JS and TS extensions the ESLint config covers', () => {
    assert.deepEqual(
      selectLintable(
        [
          'a.ts',
          'b.tsx',
          'c.js',
          'd.jsx',
          'e.mjs',
          'f.cjs',
          'g.mts',
          'h.cts',
          'i.json',
          'j.md',
          'k.css',
          'l.d.ts',
        ],
        all,
      ),
      ['a.ts', 'b.tsx', 'c.js', 'd.jsx', 'e.mjs', 'f.cjs', 'g.mts', 'h.cts', 'l.d.ts'],
    );
  });

  void it('drops empty entries, duplicates and files that no longer exist, and sorts', () => {
    assert.deepEqual(
      selectLintable(['z.ts', '', 'gone.ts', 'a.ts', 'z.ts'], (path) => path !== 'gone.ts'),
      ['a.ts', 'z.ts'],
    );
  });
});
