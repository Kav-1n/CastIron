// Fails when two tracked paths differ only in letter case. Windows (and macOS by default) treat such paths as one,
// so a checkout loses a file or an import finds the wrong one. On 2026-12-09 the Windows preview build broke this way:
// `import './WeekStrip'` found `weekStrip.ts` before `WeekStrip.tsx`, and Rolldown reported MISSING_EXPORT.
//
// It compares, ignoring case:
//   - every tracked path and every folder in it (`Foo/a.ts` and `foo/b.ts` end up in one folder);
//   - module paths without the extension an import may leave out (`weekStrip.ts` and `WeekStrip.tsx`).
//
// Usage: npm run check:case   (part of `npm run ci`)
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The extensions that Vite, Vitest and TypeScript try when an import leaves the extension out. */
const RESOLVABLE_EXTENSION = /\.(?:d\.[cm]?ts|[cm]?[jt]s|[jt]sx|json)$/;

export interface CaseClash {
  /** `path`: paths or folders that differ only in case; `module`: import paths that do. */
  readonly kind: 'path' | 'module';
  /** The lower-case path, or the lower-case module path without its extension. */
  readonly key: string;
  /** The tracked paths (or folders) involved, sorted. */
  readonly paths: readonly string[];
}

function addTo(
  map: Map<string, Map<string, Set<string>>>,
  key: string,
  spelling: string,
  path: string,
): void {
  let spellings = map.get(key);
  if (spellings === undefined) {
    spellings = new Map();
    map.set(key, spellings);
  }
  let paths = spellings.get(spelling);
  if (paths === undefined) {
    paths = new Set();
    spellings.set(spelling, paths);
  }
  paths.add(path);
}

/** The groups of `paths` that differ only in letter case, sorted by kind and key. */
export function findCaseClashes(paths: Iterable<string>): CaseClash[] {
  const byPath = new Map<string, Map<string, Set<string>>>();
  const byModule = new Map<string, Map<string, Set<string>>>();
  for (const path of paths) {
    if (path === '') continue;
    const parts = path.split('/');
    for (let end = 1; end <= parts.length; end += 1) {
      const prefix = parts.slice(0, end).join('/');
      addTo(byPath, prefix.toLowerCase(), prefix, prefix);
    }
    const modulePath = path.replace(RESOLVABLE_EXTENSION, '');
    if (modulePath !== path) addTo(byModule, modulePath.toLowerCase(), modulePath, path);
  }

  const clashes: CaseClash[] = [];
  const pathKeys: string[] = [];
  for (const [key, spellings] of byPath) {
    if (spellings.size > 1) pathKeys.push(key);
  }
  // A folder that clashes makes every path below it clash too; report the outermost one only.
  for (const key of pathKeys) {
    if (pathKeys.some((outer) => key.startsWith(`${outer}/`))) continue;
    clashes.push({ kind: 'path', key, paths: [...(byPath.get(key)?.keys() ?? [])].sort() });
  }
  for (const [key, spellings] of byModule) {
    if (spellings.size < 2) continue;
    const files = [...spellings.values()].flatMap((set) => [...set]);
    clashes.push({ kind: 'module', key, paths: files.sort() });
  }
  return clashes.sort((a, b) => a.kind.localeCompare(b.kind) || a.key.localeCompare(b.key));
}

function trackedPaths(): string[] {
  return execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\0')
    .filter((path) => path !== '');
}

function main(): number {
  const clashes = findCaseClashes(trackedPaths());
  if (clashes.length === 0) {
    console.log('check:case: no tracked paths differ only in letter case.');
    return 0;
  }
  console.error(
    'check:case: these tracked paths differ only in letter case, which breaks Windows and macOS:',
  );
  for (const clash of clashes) {
    const label = clash.kind === 'module' ? 'import path' : 'path';
    console.error(`  ${label} ${clash.key}: ${clash.paths.join(', ')}`);
  }
  console.error(
    'Rename one path in each group. For a component and its logic module, call the module fooModel.ts.',
  );
  return 1;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
