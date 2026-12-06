import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Drives the repo's real eslint.config.js (review §6): the core import rules must reject the bypasses the
 * review found, and must still accept ordinary imports. Only `no-restricted-imports` runs, and type-aware
 * parsing is switched off, because the probe files do not exist on disk: a type-aware parse of a missing file
 * is a fatal error, which would otherwise read as "no restricted import".
 *
 * The vitest workspace runs from the repo root, so the file paths below are relative to it.
 */
const eslint = new ESLint({
  ruleFilter: ({ ruleId }) => ruleId === 'no-restricted-imports',
  overrideConfig: {
    languageOptions: { parserOptions: { project: false, projectService: false } },
  },
});

/** The `no-restricted-imports` messages for `code` linted as if it were at `filePath`. */
async function restricted(filePath: string, specifier: string): Promise<string[]> {
  const [result] = await eslint.lintText(`import '${specifier}';\n`, { filePath });
  expect(result, `ESLint returned no result for ${filePath}`).toBeDefined();
  const messages = result?.messages ?? [];
  expect(
    messages.filter((message) => message.fatal === true).map((message) => message.message),
    `fatal parse error for ${specifier} in ${filePath}`,
  ).toEqual([]);
  expect(result?.filePath.replace(/\\/g, '/')).toMatch(new RegExp(`${filePath}$`));
  return messages
    .filter((message) => message.ruleId === 'no-restricted-imports')
    .map((message) => message.message);
}

const CASES: { file: string; specifier: string; banned: boolean }[] = [
  // The two bypasses from the review, from core/text (which may import only units and schema/common.ts).
  { file: 'packages/core/src/text/probe.ts', specifier: './../schema/registry.ts', banned: true },
  { file: 'packages/core/src/text/probe.ts', specifier: '../../src/sync/hlc.ts', banned: true },
  // Other spellings of the same escape.
  { file: 'packages/core/src/text/probe.ts', specifier: '.././schema/registry.ts', banned: true },
  {
    file: 'packages/core/src/text/probe.ts',
    specifier: '../units/../schema/registry.ts',
    banned: true,
  },
  { file: 'packages/core/src/text/probe.ts', specifier: '..//schema/registry.ts', banned: true },
  { file: 'packages/core/src/text/probe.ts', specifier: '../../../x.ts', banned: true },
  { file: 'packages/core/src/text/probe.ts', specifier: '../../package.json', banned: true },
  { file: 'packages/core/src/text/probe.ts', specifier: '../schema/registry.ts', banned: true },
  // Test tooling is for tests only.
  { file: 'packages/core/src/text/probe.ts', specifier: 'fast-check', banned: true },
  { file: 'packages/core/src/sync/probe.ts', specifier: 'fast-check', banned: true },
  { file: 'packages/core/src/sync/probe.ts', specifier: '../testing/arbitraries.ts', banned: true },
  // Frameworks and Node stay out of core.
  { file: 'packages/core/src/sync/probe.ts', specifier: 'react', banned: true },
  { file: 'packages/core/src/sync/probe.ts', specifier: 'node:fs', banned: true },
  // Ordinary imports still pass.
  { file: 'packages/core/src/text/probe.ts', specifier: '../schema/common.ts', banned: false },
  { file: 'packages/core/src/text/probe.ts', specifier: '../units/index.ts', banned: false },
  { file: 'packages/core/src/text/probe.ts', specifier: './normalize.ts', banned: false },
  { file: 'packages/core/src/text/probe.ts', specifier: '../schema/zod.ts', banned: false },
  { file: 'packages/core/src/sync/probe.ts', specifier: '../schema/index.ts', banned: false },
  // Zod comes only through core/schema/zod.ts, which sets jitless for the CSP (ADR-0005).
  { file: 'packages/core/src/schema/zod.ts', specifier: 'zod', banned: false },
  { file: 'packages/core/src/schema/tables/probe.ts', specifier: '../zod.ts', banned: false },
  { file: 'packages/core/src/schema/tables/probe.ts', specifier: 'zod', banned: true },
  { file: 'packages/core/src/schema/probe.ts', specifier: 'zod', banned: true },
  { file: 'packages/core/src/text/probe.ts', specifier: 'zod', banned: true },
  { file: 'packages/core/src/sync/probe.ts', specifier: 'zod/v4', banned: true },
  { file: 'packages/core/src/schema/zod.ts', specifier: 'zod/v4/core', banned: true },
  { file: 'packages/core/src/text/probe.test.ts', specifier: 'zod', banned: true },
  { file: 'apps/web/src/probe.ts', specifier: 'zod', banned: true },
  { file: 'apps/web/src/features/training/probe.ts', specifier: 'zod/mini', banned: true },
  { file: 'apps/web/src/db/probe.ts', specifier: 'zod', banned: true },
  { file: 'apps/server/src/probe.ts', specifier: 'zod', banned: true },
  { file: 'apps/web/vite.probe.ts', specifier: 'zod', banned: true },
  { file: 'apps/web/src/probe.ts', specifier: '@castiron/core/schema', banned: false },
  { file: 'apps/server/src/probe.ts', specifier: '@castiron/core/schema', banned: false },
  // Depth: a file one folder below its module may climb two levels, not three.
  {
    file: 'packages/core/src/schema/tables/probe.ts',
    specifier: '../../units/index.ts',
    banned: false,
  },
  { file: 'packages/core/src/schema/tables/probe.ts', specifier: '../common.ts', banned: false },
  { file: 'packages/core/src/schema/tables/probe.ts', specifier: '../../../x.ts', banned: true },
  {
    file: 'packages/core/src/schema/tables/probe.ts',
    specifier: '../../sync/hlc.ts',
    banned: true,
  },
  // Tests may use the test tooling and any core module, but the bypasses stay closed.
  { file: 'packages/core/src/text/probe.test.ts', specifier: 'fast-check', banned: false },
  { file: 'packages/core/src/text/probe.test.ts', specifier: '../sync/hlc.ts', banned: false },
  {
    file: 'packages/core/src/text/probe.test.ts',
    specifier: '../testing/arbitraries.ts',
    banned: false,
  },
  {
    file: 'packages/core/src/text/probe.test.ts',
    specifier: '../../src/sync/hlc.ts',
    banned: true,
  },
  { file: 'packages/core/src/text/probe.test.ts', specifier: './../sync/hlc.ts', banned: true },
  { file: 'packages/core/src/text/probe.test.ts', specifier: 'react', banned: true },
  { file: 'packages/core/src/testing/probe.ts', specifier: 'fast-check', banned: false },
  {
    file: 'packages/core/src/testing/probe.ts',
    specifier: '../../../apps/web/src/x.ts',
    banned: true,
  },
];

/**
 * The first lint loads the flat config, typescript-eslint and the other plugins: about 12-17 s idle. It runs once in
 * `beforeAll` with a timeout about 10 times that, and each case then lints one line in milliseconds, so the cases get
 * the 30 s floor. Both sit far above idle so the file passes while other CI jobs load the machine (B1 follow-up 2);
 * the global Vitest timeout stays unchanged.
 */
const WARM_UP_TIMEOUT_MS = 150_000;
const CASE_TIMEOUT_MS = 30_000;

describe('core import rules (eslint.config.js)', () => {
  beforeAll(async () => {
    expect(await restricted('packages/core/src/text/probe.ts', './normalize.ts')).toEqual([]);
  }, WARM_UP_TIMEOUT_MS);

  it.each(CASES)(
    '$file: import "$specifier" is banned=$banned',
    async ({ file, specifier, banned }) => {
      const messages = await restricted(file, specifier);
      if (banned) expect(messages.length).toBeGreaterThan(0);
      else expect(messages).toEqual([]);
    },
    CASE_TIMEOUT_MS,
  );
});
