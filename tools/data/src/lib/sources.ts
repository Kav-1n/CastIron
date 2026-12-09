import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { Day, Sha256Hex } from '@castiron/core/schema';
import { CACHE_DIR, SOURCES_JSON_PATH } from './paths.ts';

export const PinnedSource = z.looseObject({
  filename: z.string().min(1),
  url: z.url(),
  sha256: Sha256Hex,
  /**
   * Other digests accepted for the same file: copies of the same byte count that the upstream server sends
   * under the same name. Add one only after checking that the copy holds the same entries as the pinned one
   * (names, sizes and CRC-32s), and record that check in `sha256AlternatesNote`.
   */
  sha256Alternates: z.array(Sha256Hex).optional(),
  bytes: z.int().positive(),
  license: z.string().min(1),
  retrievedAt: Day,
  release: z.string().min(1).optional(),
  repo: z.string().min(1).optional(),
  commit: z
    .string()
    .regex(/^[0-9a-f]{40}$/)
    .optional(),
});
export type PinnedSource = z.infer<typeof PinnedSource>;

export const SourcesConfig = z.looseObject({
  format: z.literal(1),
  usdaRelease: Day,
  sources: z.record(z.string().min(1), PinnedSource),
});
export type SourcesConfig = z.infer<typeof SourcesConfig>;

export type SourceId =
  | 'usda-foundation'
  | 'usda-sr-legacy'
  | 'usda-survey'
  | 'usda-branded'
  | 'free-exercise-db'
  | 'eff-large-wordlist'
  | 'seclists-ncsc-100k'
  | 'seclists-xato-1m'
  | 'seclists-pwdb-1m';

export async function loadSourcesConfig(
  sourcesPath: string = SOURCES_JSON_PATH,
): Promise<SourcesConfig> {
  const raw = await readFile(sourcesPath, 'utf8');
  return SourcesConfig.parse(JSON.parse(raw));
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(filePath), hash);
  return hash.digest('hex');
}

/** Default per-download timeout (2 minutes) when fetching uncached upstream archives. */
export const DEFAULT_FETCH_TIMEOUT_MS = 120_000;

/** How many times one source is downloaded before the build gives up on a file that fails verification. */
export const MAX_DOWNLOAD_ATTEMPTS = 3;

type Verification =
  { ok: true } | { ok: false; bytes: number; sha256: string | undefined; reasons: string[] };

/** The digests accepted for `source`: the pinned one first, then its listed alternates. */
export function acceptedDigests(source: PinnedSource): string[] {
  return [source.sha256, ...(source.sha256Alternates ?? [])];
}

/**
 * Checks `filePath` against the pinned byte count and SHA-256 of `source`. The only digests accepted are
 * the ones pinned in sources.json (`sha256` and `sha256Alternates`). `sha256` in a failure is set whenever
 * the file was hashed (always for a download, and for a cached file only when its byte count matched).
 */
async function verifyFile(
  filePath: string,
  source: PinnedSource,
  alwaysHash: boolean,
): Promise<Verification> {
  const { size } = await stat(filePath);
  const reasons: string[] = [];
  if (size !== source.bytes) {
    reasons.push(`Byte-count mismatch: expected ${source.bytes} B, got ${size} B`);
    if (!alwaysHash) return { ok: false, bytes: size, sha256: undefined, reasons };
  }
  const sha256 = await sha256File(filePath);
  const accepted = acceptedDigests(source);
  if (!accepted.includes(sha256)) {
    reasons.push(`SHA-256 mismatch: expected ${accepted.join(' or ')}, got ${sha256}`);
  }
  return reasons.length === 0 ? { ok: true } : { ok: false, bytes: size, sha256, reasons };
}

/**
 * Ensures the pinned source `id` is downloaded in `cacheDir` and verifies both its byte length and
 * SHA-256 digest before returning its path (ARCHITECTURE §11.1).
 *
 * A download is verified as a `.part` file and renamed into the cache only when it matches the pin, so a
 * wrong file never sits in the cache. A cached file that fails the check is deleted. After a verification
 * failure the file is downloaded again, {@link MAX_DOWNLOAD_ATTEMPTS} times in all, and then the call
 * throws; the upstream mirror sometimes serves a different copy of the same file. Throws at once on a
 * network failure, a timeout or an HTTP error status.
 */
export async function ensureCachedSource(
  id: SourceId,
  options: { cacheDir?: string; sourcesPath?: string; timeoutMs?: number } = {},
): Promise<{ path: string; source: PinnedSource; config: SourcesConfig }> {
  const cacheDir = options.cacheDir ?? CACHE_DIR;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const config = await loadSourcesConfig(options.sourcesPath);
  const source = config.sources[id];
  if (source === undefined) {
    throw new Error(`Unknown source id "${id}" in sources.json`);
  }

  await mkdir(cacheDir, { recursive: true });
  const targetPath = path.join(cacheDir, source.filename);

  if (existsSync(targetPath)) {
    const cached = await verifyFile(targetPath, source, false);
    if (cached.ok) return { path: targetPath, source, config };
    // A bad file in the cache must never block later runs: remove it and download it again.
    await rm(targetPath, { force: true });
  }

  const tmpPath = `${targetPath}.${String(process.pid)}.part`;
  let last: Extract<Verification, { ok: false }> | undefined;
  for (let attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(source.url, {
        headers: { 'User-Agent': 'Castiron-DataPipeline/0.0.0 (+https://fdc.nal.usda.gov/)' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok || response.body === null) {
        throw new Error(`Download failed for ${id} (${source.url}): HTTP ${response.status}`);
      }
      await pipeline(Readable.fromWeb(response.body), createWriteStream(tmpPath));
      const result = await verifyFile(tmpPath, source, true);
      if (result.ok) {
        await rename(tmpPath, targetPath);
        return { path: targetPath, source, config };
      }
      last = result;
    } finally {
      await rm(tmpPath, { force: true });
    }
  }

  const received = last?.sha256 ?? 'unknown';
  throw new Error(
    `Download of ${id} (${source.url}) failed verification ${MAX_DOWNLOAD_ATTEMPTS} times. ` +
      `${(last?.reasons ?? []).join('; ')}. ` +
      `Expected SHA-256 ${acceptedDigests(source).join(' or ')}, received ${received}. ` +
      'The upstream server sent a different file than the one pinned in tools/data/sources.json; ' +
      'run the build again later, or check the pin if the release changed.',
  );
}
