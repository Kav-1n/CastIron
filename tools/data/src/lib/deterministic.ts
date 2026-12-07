/**
 * Deterministic JSON serialization, SHA-256 hashing, compression sizing, crash-safe staging swaps
 * and bundle writing (ARCHITECTURE §11.1).
 *
 * Rules:
 * - Object keys sorted in UTF-16 code-unit order (`a < b ? -1 : a > b ? 1 : 0`).
 * - Numbers rounded to at most 3 decimal places via `round3`, with `-0` normalized to `0`.
 * - Content hash `<hash>` in bundle filenames is the first 12 lowercase hex chars of SHA-256.
 * - Staging and backup directories live outside `apps/web/public` under `tools/data/.cache/staging/`
 *   so interrupted builds never leave untracked or Vite-published orphans inside `public/` (R1).
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import prettier from 'prettier';
import type { ManifestSource } from '@castiron/core/schema';
import { roundToStep } from '@castiron/core/units';
import { STAGING_DIR } from './paths.ts';

/** Rounds a finite number to at most 3 decimal places without float noise (`-0` becomes `0`). */
export function round3(value: number): number {
  const rounded = roundToStep(value, 0.001);
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sortKeysDeep(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number') {
      return Object.is(value, -0) ? 0 : value;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined) {
      sorted[k] = sortKeysDeep(v);
    }
  }
  return sorted;
}

/** Deterministic compact JSON with UTF-16-sorted object keys and a trailing newline. */
export function canonicalBundleJson(value: unknown): string {
  return `${JSON.stringify(sortKeysDeep(value))}\n`;
}

/** Deterministic 2-space pretty JSON with UTF-16-sorted object keys and a trailing newline. */
export function canonicalPrettyJson(value: unknown): string {
  return `${JSON.stringify(sortKeysDeep(value), null, 2)}\n`;
}

const PRETTIER_JSON_OPTIONS = {
  parser: 'json',
  printWidth: 100,
  endOfLine: 'lf',
} as const;

/**
 * Deterministic Prettier-formatted JSON with UTF-16-sorted object keys and LF line endings, so
 * committed fixture and report files match `prettier --check` byte for byte on regeneration.
 */
export async function canonicalPrettierJson(value: unknown): Promise<string> {
  return prettier.format(canonicalPrettyJson(value), PRETTIER_JSON_OPTIONS);
}

export function sha256Hex(content: Uint8Array | string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function shortHash12(sha256: string): string {
  return sha256.slice(0, 12);
}

export interface BundleSizeStats {
  readonly rawBytes: number;
  readonly gzipBytes: number;
  readonly brotliBytes: number;
}

export function measureBundleSizes(raw: Uint8Array): BundleSizeStats {
  const gzipBuf = gzipSync(raw, { level: 9 });
  const brotliBuf = brotliCompressSync(raw, {
    params: {
      [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
      [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
    },
  });
  return {
    rawBytes: raw.byteLength,
    gzipBytes: gzipBuf.byteLength,
    brotliBytes: brotliBuf.byteLength,
  };
}

export interface WrittenBundle {
  readonly filename: string;
  readonly url: string;
  readonly filePath: string;
  readonly sha256: string;
  readonly hash12: string;
  readonly sizes: BundleSizeStats;
  readonly previousManifestSource: ManifestSource | null;
}

let atomicNonceCounter = 0;

function nextNonce(): string {
  const ts = String(Date.now()).padStart(13, '0');
  const seq = String(++atomicNonceCounter).padStart(6, '0');
  return `${ts}-${String(process.pid)}-${seq}`;
}

export type RenameFn = (fromPath: string, toPath: string) => Promise<void>;

async function renameSameVolume(
  fromPath: string,
  toPath: string,
  renameImpl: RenameFn = rename,
): Promise<void> {
  try {
    await renameImpl(fromPath, toPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException | undefined)?.code === 'EXDEV') {
      throw new Error(
        `Cross-device rename (EXDEV) from "${fromPath}" to "${toPath}" is not supported; staging directory must reside on the same volume as the target directory (never falls back to copying into public/).`,
        { cause: err },
      );
    }
    throw err;
  }
}

/**
 * Atomically writes `content` to `filePath` via a sibling temporary file + `rename`, ensuring
 * readers never observe a truncated or half-written JSON file.
 */
export async function writeFileAtomic(
  filePath: string,
  content: Uint8Array | string,
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${nextNonce()}.tmp`;
  try {
    if (typeof content === 'string') {
      await writeFile(tmpPath, content, 'utf8');
    } else {
      await writeFile(tmpPath, content);
    }
    await rename(tmpPath, filePath);
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

export function stagingSlugForTarget(targetOutDir: string): string {
  const resolved = path.resolve(targetOutDir);
  const safeBase = path.basename(resolved).replace(/[^A-Za-z0-9_-]/g, '_') || 'out';
  return `${safeBase}-${shortHash12(sha256Hex(resolved))}`;
}

async function sortDirsNewestFirst(dirPaths: readonly string[]): Promise<string[]> {
  const withMeta = await Promise.all(
    dirPaths.map(async (p) => {
      try {
        const s = await stat(p);
        return { p, mtimeMs: s.mtimeMs };
      } catch {
        return { p, mtimeMs: 0 };
      }
    }),
  );
  withMeta.sort((a, b) => {
    if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
    return a.p < b.p ? 1 : a.p > b.p ? -1 : 0;
  });
  return withMeta.map((x) => x.p);
}

export interface StagedOutputOptions {
  /** Override staging root directory (defaults to `tools/data/.cache/staging`). */
  readonly stagingRoot?: string;
  /** Injectable rename implementation for testing `EXDEV` handling. */
  readonly renameImpl?: RenameFn;
}

/**
 * Steps 1–2 of `withStagedOutputDir`: removes legacy `<base>.staging-*` siblings and stale
 * `<slug>-staging-*` directories, and restores the newest `<slug>-backup-*` (or legacy
 * `<base>.old-*` if no current backup exists) when `outDir` is missing; otherwise removes all stale
 * backups. Exported so `ensureDataBundles` can clean stale staging directories on no-op runs (S5)
 * and restore an interrupted swap before judging completeness (S1).
 */
export async function recoverStagedOutputDir(
  outDir: string,
  options: StagedOutputOptions = {},
): Promise<void> {
  const resolvedOut = path.resolve(outDir);
  const parentDir = path.dirname(resolvedOut);
  const baseName = path.basename(resolvedOut);
  const stagingRoot = path.resolve(options.stagingRoot ?? STAGING_DIR);
  const renameImpl = options.renameImpl ?? rename;
  const slug = stagingSlugForTarget(resolvedOut);

  const legacyStaging: string[] = [];
  const legacyBackups: string[] = [];
  if (existsSync(parentDir)) {
    const parentEntries = await readdir(parentDir, { withFileTypes: true });
    for (const entry of parentEntries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(`${baseName}.staging-`)) {
        legacyStaging.push(path.join(parentDir, entry.name));
      } else if (entry.name.startsWith(`${baseName}.old-`)) {
        legacyBackups.push(path.join(parentDir, entry.name));
      }
    }
  }

  await mkdir(stagingRoot, { recursive: true });
  const staleStaging: string[] = [];
  const staleBackups: string[] = [];
  {
    const rootEntries = await readdir(stagingRoot, { withFileTypes: true });
    for (const entry of rootEntries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(`${slug}-staging-`)) {
        staleStaging.push(path.join(stagingRoot, entry.name));
      } else if (entry.name.startsWith(`${slug}-backup-`)) {
        staleBackups.push(path.join(stagingRoot, entry.name));
      }
    }
  }

  for (const p of [...legacyStaging, ...staleStaging]) {
    await rm(p, { recursive: true, force: true });
  }

  if (staleBackups.length > 0 || legacyBackups.length > 0) {
    const sortedCurrent = await sortDirsNewestFirst(staleBackups);
    const sortedLegacy = await sortDirsNewestFirst(legacyBackups);
    // Prefer current `<slug>-backup-*` layout over legacy `<base>.old-*` siblings.
    const candidates = [...sortedCurrent, ...sortedLegacy];
    const winner = candidates[0];
    if (!existsSync(resolvedOut) && winner !== undefined) {
      await mkdir(parentDir, { recursive: true });
      await renameSameVolume(winner, resolvedOut, renameImpl);
      for (const older of candidates.slice(1)) {
        await rm(older, { recursive: true, force: true });
      }
    } else {
      for (const p of candidates) {
        await rm(p, { recursive: true, force: true });
      }
    }
  }
}

/**
 * Builds into `tools/data/.cache/staging/<slug>-staging-<nonce>` (outside `apps/web/public`) and
 * swaps into `outDir` via same-volume directory renames, keeping the previous dataset backup in
 * `tools/data/.cache/staging/<slug>-backup-<nonce>` during the two-step swap.
 *
 * At the start of every run (before any work), calls `recoverStagedOutputDir` to clean stale
 * staging directories and restore any interrupted swap backup.
 */
export async function withStagedOutputDir<T>(
  outDir: string,
  fn: (stagingDir: string) => Promise<T>,
  options: StagedOutputOptions = {},
): Promise<T> {
  const resolvedOut = path.resolve(outDir);
  const parentDir = path.dirname(resolvedOut);
  const stagingRoot = path.resolve(options.stagingRoot ?? STAGING_DIR);
  const renameImpl = options.renameImpl ?? rename;
  const slug = stagingSlugForTarget(resolvedOut);

  // 1–2. Recover / clean legacy siblings and stale staging/backup directories
  await recoverStagedOutputDir(resolvedOut, options);

  // 3. Build into fresh staging directory and swap
  const nonce = nextNonce();
  const stagingDir = path.join(stagingRoot, `${slug}-staging-${nonce}`);
  const backupDir = path.join(stagingRoot, `${slug}-backup-${nonce}`);

  await mkdir(stagingDir, { recursive: true });
  let result: T;
  try {
    result = await fn(stagingDir);
  } catch (err) {
    await rm(stagingDir, { recursive: true, force: true });
    throw err;
  }

  await mkdir(parentDir, { recursive: true });
  const hadExisting = existsSync(resolvedOut);
  if (hadExisting) {
    try {
      await renameSameVolume(resolvedOut, backupDir, renameImpl);
    } catch (err) {
      await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
      throw err;
    }
  }
  try {
    await renameSameVolume(stagingDir, resolvedOut, renameImpl);
  } catch (err) {
    if (hadExisting && existsSync(backupDir) && !existsSync(resolvedOut)) {
      await renameImpl(backupDir, resolvedOut).catch(() => undefined);
    }
    await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }

  if (hadExisting) {
    await rm(backupDir, { recursive: true, force: true });
  }

  return result;
}

export async function readManifestSourceIfPresent(outDir: string): Promise<ManifestSource | null> {
  const manifestPath = path.join(outDir, 'manifest.json');
  if (!existsSync(manifestPath)) return null;
  try {
    const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as { source?: unknown };
    if (raw.source === 'full' || raw.source === 'fixtures') {
      return raw.source;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Serializes `payload` deterministically, writes `<prefix>.<hash12>.json` atomically first, and
 * only afterwards removes any superseded `<prefix>.*.json` siblings (invalidating any pre-existing
 * `manifest.json` first while recording its `source` so standalone callers can rewrite a fresh
 * manifest).
 */
export async function writeHashedBundle(
  outDir: string,
  prefix: string,
  payload: unknown,
  options: { computeSizes?: boolean } = {},
): Promise<WrittenBundle> {
  await mkdir(outDir, { recursive: true });
  const json = canonicalBundleJson(payload);
  const buf = Buffer.from(json, 'utf8');
  const sha256 = sha256Hex(buf);
  const hash12 = shortHash12(sha256);
  const filename = `${prefix}.${hash12}.json`;
  const filePath = path.join(outDir, filename);

  const previousManifestSource = await readManifestSourceIfPresent(outDir);
  await writeFileAtomic(filePath, buf);

  const staleRe = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.[0-9a-f]{12}\\.json$`,
  );
  const existing = await readdir(outDir);
  const staleNames = existing.filter((name) => staleRe.test(name) && name !== filename);
  if (staleNames.length > 0) {
    await rm(path.join(outDir, 'manifest.json'), { force: true });
    for (const name of staleNames) {
      await rm(path.join(outDir, name), { force: true });
    }
  }

  const sizes =
    options.computeSizes === false
      ? { rawBytes: buf.byteLength, gzipBytes: 0, brotliBytes: 0 }
      : measureBundleSizes(buf);

  return {
    filename,
    url: `/data/${filename}`,
    filePath,
    sha256,
    hash12,
    sizes,
    previousManifestSource,
  };
}

export async function writeReportFile(
  reportsDir: string,
  name: string,
  report: unknown,
): Promise<string> {
  await mkdir(reportsDir, { recursive: true });
  const reportPath = path.join(reportsDir, `${name}.json`);
  await writeFileAtomic(reportPath, await canonicalPrettierJson(report));
  return reportPath;
}
