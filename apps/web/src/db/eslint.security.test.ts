// @vitest-environment node
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Verifies ARCHITECTURE §13 Threat model ("XSS": lint-enforced bans on `dangerouslySetInnerHTML`,
 * `eval`, `new Function`, `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML`, and
 * `document.write`) against the repository's real `eslint.config.js` on existing TypeScript files
 * included in `apps/web/tsconfig.json` and `packages/core/tsconfig.json`.
 */
const WEB_TARGET_FILE = 'apps/web/src/main.tsx';
const CORE_TARGET_FILE = 'packages/core/src/units/units.ts';
const eslint = new ESLint();

async function lintSample(
  code: string,
  filePath: string = WEB_TARGET_FILE,
): Promise<{ ruleId: string | null; message: string }[]> {
  const [result] = await eslint.lintText(code, { filePath });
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
    await eslint.lintText('export {};\n', { filePath: WEB_TARGET_FILE });
  }, 120_000);

  it('[SEC-11] rejects new Function(...) and Function(...) via @typescript-eslint/no-implied-eval and bans direct zod imports', async () => {
    const newFn = await lintSample("export const fn = new Function('return 1');\n");
    expect(newFn.map((m) => m.ruleId)).toContain('@typescript-eslint/no-implied-eval');

    const callFn = await lintSample("export const fn = Function('return 1');\n");
    expect(callFn.map((m) => m.ruleId)).toContain('@typescript-eslint/no-implied-eval');

    const rawZod = await lintSample("import { z } from 'zod';\nexport const s = z.string();\n");
    expect(rawZod.map((m) => m.ruleId)).toContain('no-restricted-imports');
  });

  it('[SEC-11] rejects dangerouslySetInnerHTML in JSX', async () => {
    const dangerJsx = await lintSample(
      "export function Bad() {\n  return <div dangerouslySetInnerHTML={{ __html: '<b>x</b>' }} />;\n}\n",
    );
    expect(dangerJsx.map((m) => m.ruleId)).toContain('no-restricted-syntax');
  });

  it('[SEC-11] rejects direct and indirect eval(...) via no-eval', async () => {
    const directEval = await lintSample("export const v: unknown = eval('1 + 1');\n");
    expect(directEval.map((m) => m.ruleId)).toContain('no-eval');

    const indirectEval = await lintSample("export const v: unknown = (0, eval)('1 + 1');\n");
    expect(indirectEval.map((m) => m.ruleId)).toContain('no-eval');

    const coreEval = await lintSample(
      "export const v: unknown = eval('1 + 1');\n",
      CORE_TARGET_FILE,
    );
    expect(coreEval.map((m) => m.ruleId)).toContain('no-eval');
  });

  it('[SEC-11] rejects assigning innerHTML or outerHTML while allowing property reads', async () => {
    const assignInner = await lintSample(
      'export function bad(el: HTMLElement, s: string): void {\n  el.innerHTML = s;\n}\n',
    );
    expect(assignInner.map((m) => m.ruleId)).toContain('no-restricted-syntax');

    const assignOuter = await lintSample(
      'export function bad(el: HTMLElement, s: string): void {\n  el.outerHTML = s;\n}\n',
    );
    expect(assignOuter.map((m) => m.ruleId)).toContain('no-restricted-syntax');

    const coreAssignInner = await lintSample(
      'export function bad(el: { innerHTML: string }, s: string): void {\n  el.innerHTML = s;\n}\n',
      CORE_TARGET_FILE,
    );
    expect(coreAssignInner.map((m) => m.ruleId)).toContain('no-restricted-syntax');

    const readOuter = await lintSample(
      'export function ok(el: HTMLElement): string {\n  return el.outerHTML;\n}\n',
    );
    expect(readOuter).toEqual([]);
  });

  it('[SEC-11] rejects insertAdjacentHTML(...)', async () => {
    const adj = await lintSample(
      "export function bad(el: HTMLElement, s: string): void {\n  el.insertAdjacentHTML('beforeend', s);\n}\n",
    );
    expect(adj.map((m) => m.ruleId)).toContain('no-restricted-syntax');
  });

  it('[SEC-11] rejects document.write(...) and document.writeln(...)', async () => {
    const docWrite = await lintSample(
      'export function bad(s: string): void {\n  document.write(s);\n}\n',
    );
    expect(docWrite.map((m) => m.ruleId)).toContain('no-restricted-syntax');

    const docWriteln = await lintSample(
      'export function bad(s: string): void {\n  window.document.writeln(s);\n}\n',
    );
    expect(docWriteln.map((m) => m.ruleId)).toContain('no-restricted-syntax');
  });
});
