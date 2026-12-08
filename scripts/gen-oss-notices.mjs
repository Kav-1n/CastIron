#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..');
const OUTPUT_REL_PATH = 'apps/web/src/features/settings/about/oss-notices.json';
const ROOT_WORKSPACES = ['apps/web', 'packages/core'];
const LICENSE_FILE_RE = /^(licen[cs]e|copying|notice)(\.[a-z0-9]+)?$/i;

/**
 * Resolves a dependency `depName` requested from `fromPkgKey` (e.g. `"apps/web"` or
 * `"node_modules/foo/node_modules/bar"`) inside `package-lock.json` (`lock.packages`).
 */
export function resolveLockPackageKey(packages, fromPkgKey, depName) {
  if (depName.startsWith('@castiron/')) {
    const short = depName.slice('@castiron/'.length);
    for (const prefix of ['packages', 'apps', 'tools']) {
      const candidate = `${prefix}/${short}`;
      if (Object.hasOwn(packages, candidate)) return candidate;
    }
    return null;
  }

  let cursor = fromPkgKey;
  for (;;) {
    const nested = cursor ? `${cursor}/node_modules/${depName}` : `node_modules/${depName}`;
    if (Object.hasOwn(packages, nested)) return nested;
    if (!cursor) break;
    const nmIdx = cursor.lastIndexOf('/node_modules/');
    if (nmIdx !== -1) {
      cursor = cursor.slice(0, nmIdx);
    } else if (cursor.startsWith('node_modules/')) {
      cursor = '';
    } else {
      cursor = '';
    }
  }
  return null;
}

function normalizeLicenseId(pkgJson, lockEntry) {
  const raw = pkgJson?.license ?? lockEntry?.license;
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  if (
    raw &&
    typeof raw === 'object' &&
    typeof raw.type === 'string' &&
    raw.type.trim().length > 0
  ) {
    return raw.type.trim();
  }
  if (Array.isArray(pkgJson?.licenses) && pkgJson.licenses.length > 0) {
    const types = pkgJson.licenses
      .map((entry) => (typeof entry === 'string' ? entry : entry?.type))
      .filter((t) => typeof t === 'string' && t.trim().length > 0);
    if (types.length > 0) return types.join(' OR ');
  }
  throw new Error(`Missing license identifier for ${String(pkgJson?.name ?? 'unknown')}`);
}

function findLicenseText(pkgDir) {
  const searchDirs = [pkgDir];
  // Scoped monorepo packages occasionally keep a shared LICENSE one level up if nested, never outside node_modules.
  for (const dir of searchDirs) {
    if (!existsSync(dir)) continue;
    const entries = readdirSync(dir)
      .filter((name) => LICENSE_FILE_RE.test(name))
      .sort((a, b) => a.localeCompare(b));
    const texts = [];
    for (const entry of entries) {
      const full = join(dir, entry);
      if (!statSync(full).isFile()) continue;
      const content = readFileSync(full, 'utf8').replace(/\r\n/g, '\n').trim();
      if (content.length > 0) texts.push(content);
    }
    if (texts.length > 0) {
      return texts.join('\n\n---\n\n');
    }
  }
  return null;
}

function extractReadmeLicenseSection(pkgDir) {
  if (!existsSync(pkgDir)) return null;
  const readmes = readdirSync(pkgDir)
    .filter((name) => /^readme(\.[a-z0-9]+)?$/i.test(name))
    .sort((a, b) => a.localeCompare(b));
  for (const readme of readmes) {
    const full = join(pkgDir, readme);
    if (!statSync(full).isFile()) continue;
    const content = readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
    const match = /^#{1,3}\s*licen[cs]e\b[^\n]*\n([\s\S]*?)(?=\n#{1,3}\s|\s*$)/im.exec(content);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * Walks the transitive production dependency closure of `apps/web` and `packages/core`
 * from `package-lock.json` (skipping `@castiron/*` in output while traversing `@castiron/core`'s
 * own runtime dependencies such as `zod`).
 */
export function buildOssNotices(repoRoot = DEFAULT_REPO_ROOT) {
  const lockPath = join(repoRoot, 'package-lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const packages = lock.packages ?? {};

  const visitedKeys = new Set();
  const queue = [...ROOT_WORKSPACES];
  const byNameVersion = new Map();

  while (queue.length > 0) {
    const pkgKey = queue.shift();
    if (!pkgKey || visitedKeys.has(pkgKey)) continue;
    visitedKeys.add(pkgKey);

    const entry = packages[pkgKey];
    if (!entry) {
      throw new Error(`Package key "${pkgKey}" missing from package-lock.json`);
    }

    const isWorkspace = !pkgKey.includes('node_modules/');
    if (!isWorkspace) {
      const pkgDir = join(repoRoot, pkgKey);
      const pkgJsonPath = join(pkgDir, 'package.json');
      const pkgJson = existsSync(pkgJsonPath)
        ? JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
        : null;
      const fallbackName = pkgKey.slice(
        pkgKey.lastIndexOf('node_modules/') + 'node_modules/'.length,
      );
      const name = pkgJson?.name ?? entry.name ?? fallbackName;

      if (!name.startsWith('@castiron/')) {
        const version = pkgJson?.version ?? entry.version;
        if (typeof version !== 'string' || version.length === 0) {
          throw new Error(`Missing version for "${name}" at ${pkgKey}`);
        }
        const license = normalizeLicenseId(pkgJson, entry);
        const text =
          findLicenseText(pkgDir) ??
          extractReadmeLicenseSection(pkgDir) ??
          `${name} v${version} — licensed under ${license}.`;

        const dedupeKey = `${name}@${version}`;
        if (!byNameVersion.has(dedupeKey)) {
          byNameVersion.set(dedupeKey, { name, version, license, text });
        }
      }
    }

    const runtimeDeps = {
      ...(entry.dependencies ?? {}),
      ...(entry.optionalDependencies ?? {}),
    };

    for (const depName of Object.keys(runtimeDeps).sort()) {
      const resolvedKey = resolveLockPackageKey(packages, isWorkspace ? '' : pkgKey, depName);
      if (resolvedKey === null) {
        // Optional platform-specific dependency not installed on this platform.
        if (entry.optionalDependencies && Object.hasOwn(entry.optionalDependencies, depName)) {
          continue;
        }
        throw new Error(`Could not resolve production dependency "${depName}" from "${pkgKey}"`);
      }
      if (!visitedKeys.has(resolvedKey)) {
        queue.push(resolvedKey);
      }
    }
  }

  return [...byNameVersion.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
}

async function main() {
  const notices = buildOssNotices(DEFAULT_REPO_ROOT);
  const outPath = join(DEFAULT_REPO_ROOT, OUTPUT_REL_PATH);
  mkdirSync(dirname(outPath), { recursive: true });
  const prettierConfig = (await prettier.resolveConfig(outPath)) ?? {};
  const formatted = await prettier.format(JSON.stringify(notices, null, 2), {
    ...prettierConfig,
    filepath: outPath,
  });
  writeFileSync(outPath, formatted, 'utf8');
  console.log(`[gen-oss-notices] wrote ${String(notices.length)} packages -> ${OUTPUT_REL_PATH}`);
}

const invoked = process.argv[1];
if (invoked && resolve(invoked) === fileURLToPath(import.meta.url)) {
  await main();
}
