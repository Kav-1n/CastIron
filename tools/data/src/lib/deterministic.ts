/**
 * Deterministic JSON serialization, SHA-256 hashing, compression sizing and bundle writing
 * (ARCHITECTURE §11.1).
 *
 * Rules:
 * - Object keys sorted in UTF-16 code-unit order (`a < b ? -1 : a > b ? 1 : 0`).
 * - Numbers rounded to at most 3 decimal places via `round3`, with `-0` normalized to `0`.
 * - Content hash `<hash>` in bundle filenames is the first 12 lowercase hex chars of SHA-256.
 * - Old hashed files matching `<prefix>.*.json` in the target directory are cleaned before writing.
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { roundToStep } from '@castiron/core/units';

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
}

/**
 * Serializes `payload` deterministically, removes stale `<prefix>.*.json` siblings in `outDir`,
 * and writes `<prefix>.<hash12>.json`.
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

  const staleRe = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.[0-9a-f]{12}\\.json$`,
  );
  const existing = await readdir(outDir);
  for (const name of existing) {
    if (staleRe.test(name) && name !== filename) {
      await rm(path.join(outDir, name), { force: true });
    }
  }

  await writeFile(filePath, buf);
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
  };
}

export async function writeReportFile(
  reportsDir: string,
  name: string,
  report: unknown,
): Promise<string> {
  await mkdir(reportsDir, { recursive: true });
  const reportPath = path.join(reportsDir, `${name}.json`);
  await writeFile(reportPath, canonicalPrettyJson(report), 'utf8');
  return reportPath;
}
