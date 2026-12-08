// @vitest-environment node
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Verifies ARCHITECTURE §13 Threat model ("XSS": "No dangerouslySetInnerHTML, eval or new Function
 * (lint-enforced)") and Q2 Deliverable 7 against the repository's real `eslint.config.js` on an
 * existing web TypeScript file (`apps/web/src/main.tsx`, included in `apps/web/tsconfig.json` so
 * type-aware rules such as `@typescript-eslint/no-implied-eval` execute accurately).
 */
const TARGET_FILE = 'apps/web/src/main.tsx';
const eslint = new ESLint();

async function lintWebSample(code: string): Promise<{ ruleId: string | null; message: string }[]> {
  const [result] = await eslint.lintText(code, { filePath: TARGET_FILE });
  expect(result, 'ESLint returned no result').toBeDefined();
  const messages = result?.messages ?? [];
  expect(
    messages.filter((m) => m.fatal === true).map((m) => m.message),
    `Unexpected fatal parse error for sample:\n${code}`,
  ).toEqual([]);
  return messages.map((m) => ({ ruleId: m.ruleId, message: m.message }));
}

describe('[SEC-11] ESLint enforcement of XSS / code-execution bans', () => {
  beforeAll(async () => {
    await eslint.lintText('export {};\n', { filePath: TARGET_FILE });
  }, 120_000);

  it('[SEC-11] rejects new Function(...) and Function(...) via @typescript-eslint/no-implied-eval and bans direct zod imports', async () => {
    const newFn = await lintWebSample("export const fn = new Function('return 1');\n");
    expect(newFn.map((m) => m.ruleId)).toContain('@typescript-eslint/no-implied-eval');

    const callFn = await lintWebSample("export const fn = Function('return 1');\n");
    expect(callFn.map((m) => m.ruleId)).toContain('@typescript-eslint/no-implied-eval');

    const rawZod = await lintWebSample("import { z } from 'zod';\nexport const s = z.string();\n");
    expect(rawZod.map((m) => m.ruleId)).toContain('no-restricted-imports');
  });

  // Q2-FINDING-1: ARCHITECTURE §13 states `dangerouslySetInnerHTML`, `eval` and `new Function` are
  // lint-enforced, but `eslint.config.js` does not enable `no-eval` or a `no-restricted-syntax` ban
  // on `JSXAttribute[name.name="dangerouslySetInnerHTML"]`.
  it.fails(
    '[SEC-11] rejects dangerouslySetInnerHTML in JSX and direct eval(...) calls',
    async () => {
      const dangerJsx = await lintWebSample(
        "export function Bad() {\n  return <div dangerouslySetInnerHTML={{ __html: '<b>x</b>' }} />;\n}\n",
      );
      expect(dangerJsx.length).toBeGreaterThan(0);

      const directEval = await lintWebSample("export const v: unknown = eval('1 + 1');\n");
      expect(directEval.map((m) => m.ruleId)).toContain('no-eval');
    },
  );
});
