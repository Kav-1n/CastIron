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

/**
 * Ensures the pinned source `id` is downloaded in `cacheDir` and verifies both its byte length and
 * SHA-256 digest before returning its path. Throws on network failure, timeout, byte-count mismatch
 * or SHA-256 mismatch (ARCHITECTURE §11.1).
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

  if (!existsSync(targetPath)) {
    const tmpPath = `${targetPath}.${String(process.pid)}.part`;
    try {
      const response = await fetch(source.url, {
        headers: { 'User-Agent': 'Castiron-DataPipeline/0.0.0 (+https://fdc.nal.usda.gov/)' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok || response.body === null) {
        throw new Error(`Download failed for ${id} (${source.url}): HTTP ${response.status}`);
      }
      const nodeStream = Readable.fromWeb(response.body);
      await pipeline(nodeStream, createWriteStream(tmpPath));
      await rename(tmpPath, targetPath);
    } catch (err) {
      await rm(tmpPath, { force: true });
      throw err;
    }
  }

  const { size: actualBytes } = await stat(targetPath);
  if (actualBytes !== source.bytes) {
    throw new Error(
      `Byte-count mismatch for cached ${id} (${targetPath}): expected ${source.bytes} B, got ${actualBytes} B`,
    );
  }

  const actualSha = await sha256File(targetPath);
  if (actualSha !== source.sha256) {
    throw new Error(
      `SHA-256 mismatch for cached ${id} (${targetPath}): expected ${source.sha256}, got ${actualSha}`,
    );
  }

  return { path: targetPath, source, config };
}
