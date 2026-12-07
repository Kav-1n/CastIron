// Lints only what this checkout changed, with ESLint's cache, for the build loop (build-server rule, owner 2026-12-07;
// AGENTS.md, "Server CPU rules"): the files that differ from the merge base with the integration branch, committed or
// not, plus untracked files. The full `npm run lint` still runs at the pre-merge gate: type-aware rules can flag a file
// whose imports changed even when the file itself didn't.
//
// Usage: npm run lint:changed                   (base: the integration branch)
//        LINT_BASE=<ref> npm run lint:changed    (another base, for example HEAD~3)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const INTEGRATION_BRANCH = 'Kav1n/feat-fitness-nutrition-app';
/** The extensions the ESLint config covers. */
const LINTABLE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The ref to diff against: LINT_BASE if set, else the local integration branch, else its origin copy. */
export function pickBase(
  override: string | undefined,
  refExists: (ref: string) => boolean,
): string | undefined {
  if (override !== undefined && override !== '') return override;
  return [INTEGRATION_BRANCH, `origin/${INTEGRATION_BRANCH}`].find(refExists);
}

/** The lintable paths among `paths` that still exist, without duplicates, sorted. */
export function selectLintable(
  paths: Iterable<string>,
  exists: (path: string) => boolean,
): string[] {
  const files = new Set<string>();
  for (const path of paths) {
    if (path !== '' && LINTABLE.test(path) && exists(path)) files.add(path);
  }
  return [...files].sort();
}

/** Runs git in the repo root and splits its NUL-separated output (`-z`). */
function gitPaths(args: readonly string[]): string[] {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).split('\0');
}

function refExists(ref: string): boolean {
  const res = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
    cwd: REPO_ROOT,
    stdio: 'ignore',
  });
  return res.status === 0;
}

function main(): number {
  const base = pickBase(process.env['LINT_BASE'], refExists);
  let since = 'HEAD';
  if (base === undefined) {
    console.log(
      `lint:changed: no ${INTEGRATION_BRANCH} here; linting uncommitted and untracked files only.`,
    );
  } else {
    since = execFileSync('git', ['merge-base', 'HEAD', base], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
  }
  const files = selectLintable(
    [
      ...gitPaths(['diff', '-z', '--name-only', '--diff-filter=d', since]),
      ...gitPaths(['ls-files', '-z', '--others', '--exclude-standard']),
    ],
    (path) => existsSync(join(REPO_ROOT, path)),
  );
  if (files.length === 0) {
    console.log('lint:changed: no changed JS or TS files.');
    return 0;
  }
  console.log(
    `lint:changed: linting ${String(files.length)} changed file(s) (since ${base ?? 'HEAD'}).`,
  );
  const eslintBin = join(
    dirname(createRequire(import.meta.url).resolve('eslint/package.json')),
    'bin',
    'eslint.js',
  );
  const res = spawnSync(
    process.execPath,
    [
      eslintBin,
      '--cache',
      '--cache-location',
      'node_modules/.cache/eslint/',
      '--cache-strategy',
      'content',
      '--max-warnings',
      '0',
      // A changed file can sit in an ignored folder (public/, dist/); skipping it is not a warning.
      '--no-warn-ignored',
      ...files,
    ],
    { cwd: REPO_ROOT, stdio: 'inherit' },
  );
  return res.status ?? 1;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
