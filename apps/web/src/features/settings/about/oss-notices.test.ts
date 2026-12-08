/**
 * Automated completeness check for `oss-notices.json` (`B8.md` deliverable 9, `B8-review.md` #9).
 *
 * Walks `package-lock.json` from the production `dependencies` of `apps/web/package.json` and
 * `packages/core/package.json` (skipping `@castiron/*` workspace entries while traversing their
 * dependencies so `zod` and `fflate` are included), and verifies that every non-optional production
 * package is present in `oss-notices.json` with a non-empty version, SPDX licence id, and licence text.
 */
import { describe, expect, it } from 'vitest';
import ossNotices from './oss-notices.json';

interface FsLike {
  readonly existsSync: (path: string) => boolean;
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

interface PathLike {
  readonly resolve: (...segments: string[]) => string;
}

interface ProcessLike {
  readonly cwd: () => string;
  readonly getBuiltinModule: (id: string) => unknown;
}

interface LockPackageEntry {
  readonly version?: string;
  readonly link?: boolean;
  readonly optional?: boolean;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
}

interface PackageLockJson {
  readonly packages: Readonly<Record<string, LockPackageEntry>>;
}

interface ManifestJson {
  readonly dependencies?: Readonly<Record<string, string>>;
}

function getRepoRoot(): { readonly root: string; readonly fs: FsLike; readonly path: PathLike } {
  const proc = (globalThis as unknown as { readonly process?: ProcessLike }).process;
  if (!proc) throw new Error('Node process unavailable in Vitest environment');
  const fs = proc.getBuiltinModule('node:fs') as FsLike;
  const path = proc.getBuiltinModule('node:path') as PathLike;

  let dir = proc.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (fs.existsSync(path.resolve(dir, 'package-lock.json'))) {
      return { root: dir, fs, path };
    }
    dir = path.resolve(dir, '..');
  }
  throw new Error('Could not locate repo root package-lock.json');
}

function computeExpectedClosure(): Map<string, string> {
  const { root, fs, path } = getRepoRoot();
  const lock = JSON.parse(
    fs.readFileSync(path.resolve(root, 'package-lock.json'), 'utf8'),
  ) as PackageLockJson;
  const webPkg = JSON.parse(
    fs.readFileSync(path.resolve(root, 'apps/web/package.json'), 'utf8'),
  ) as ManifestJson;
  const corePkg = JSON.parse(
    fs.readFileSync(path.resolve(root, 'packages/core/package.json'), 'utf8'),
  ) as ManifestJson;

  const resolveKey = (fromKey: string, depName: string): string | null => {
    let prefix = fromKey;
    while (prefix.length > 0) {
      const candidate = `${prefix}/node_modules/${depName}`;
      if (lock.packages[candidate]) return candidate;
      const idx = prefix.lastIndexOf('/node_modules/');
      prefix = idx === -1 ? '' : prefix.slice(0, idx);
    }
    const top = `node_modules/${depName}`;
    return lock.packages[top] ? top : null;
  };

  const visited = new Set<string>();
  const queue: string[] = [];
  const enqueue = (fromKey: string, deps: Readonly<Record<string, string>> | undefined) => {
    if (!deps) return;
    for (const name of Object.keys(deps)) {
      if (name.startsWith('@castiron/')) continue;
      const key = resolveKey(fromKey, name);
      if (key && !visited.has(key)) {
        visited.add(key);
        queue.push(key);
      }
    }
  };

  enqueue('apps/web', webPkg.dependencies);
  enqueue('packages/core', corePkg.dependencies);

  const expected = new Map<string, string>();
  while (queue.length > 0) {
    const key = queue.shift();
    if (!key) continue;
    const entry = lock.packages[key];
    if (!entry || entry.link || entry.optional) continue;
    const marker = 'node_modules/';
    const idx = key.lastIndexOf(marker);
    const pkgName = idx === -1 ? key : key.slice(idx + marker.length);
    if (pkgName.startsWith('@castiron/')) continue;

    expected.set(`${pkgName}@${entry.version ?? ''}`, pkgName);
    enqueue(key, entry.dependencies);
    enqueue(key, entry.optionalDependencies);
  }

  return expected;
}

describe('[PL-5] oss-notices.json completeness', () => {
  it('covers the exact production dependency closure of apps/web and packages/core, including zod and fflate, with full licence text', () => {
    const expected = computeExpectedClosure();
    const actualKeys = new Set<string>();

    const entries = ossNotices as readonly {
      readonly name: string;
      readonly version: string;
      readonly license: string;
      readonly text: string;
    }[];
    for (const pkg of entries) {
      expect(pkg.name.startsWith('@castiron/')).toBe(false);
      expect(pkg.version.length).toBeGreaterThan(0);
      expect(pkg.license.length).toBeGreaterThan(0);
      expect(pkg.text.trim().length).toBeGreaterThan(20);
      actualKeys.add(`${pkg.name}@${pkg.version}`);
    }

    const expectedKeys = [...expected.keys()].sort();
    expect([...actualKeys].sort()).toEqual(expectedKeys);
    expect([...expected.values()]).toContain('zod');
    expect([...expected.values()]).toContain('fflate');
  });
});
