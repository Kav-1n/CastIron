/**
 * `data:blocklist` — builds `/data/blocklist.<hash>.json` from pinned SecLists Common-Credentials
 * lists (ARCHITECTURE §10, §11.1, §11.5; ADR-0005 §1).
 *
 * Keeps entries of 15–128 characters after NFKC normalization and lowercasing, deduplicates and
 * sorts in UTF-16 code-unit order for binary search in `crypto.worker.ts`, and enforces the
 * ≤ 200 KB Brotli budget (§11.5).
 */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { CatalogBlocklistFile } from '@castiron/core/schema';
import { type WrittenBundle, writeHashedBundle, writeReportFile } from './lib/deterministic.ts';
import { PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';
import { type SourceId, ensureCachedSource } from './lib/sources.ts';
import { refreshStandaloneManifest } from './manifest.ts';

export const BLOCKLIST_SOURCE_IDS: readonly SourceId[] = [
  'seclists-ncsc-100k',
  'seclists-xato-1m',
  'seclists-pwdb-1m',
];

export const MAX_BLOCKLIST_BROTLI_BYTES = 200 * 1024;

function hasAsciiControlChar(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/** True when `s` consists of a single repeated Unicode code point (already rejected by ADR-0005 §1). */
function isSingleRepeatedChar(s: string): boolean {
  const first = s.codePointAt(0);
  if (first === undefined) return true;
  const step = first > 0xffff ? 2 : 1;
  for (let i = step; i < s.length;) {
    const cp = s.codePointAt(i);
    if (cp !== first) return false;
    i += cp > 0xffff ? 2 : 1;
  }
  return true;
}

export interface BlocklistFilterResult {
  readonly inputLines: number;
  readonly entries: string[];
  readonly dropped: {
    readonly empty: number;
    readonly under_15_chars: number;
    readonly over_128_chars: number;
    readonly repeated_single_char: number;
    readonly control_chars: number;
    readonly duplicate: number;
  };
}

export async function filterBlocklistStreams(
  lineStreams: readonly (() => AsyncIterable<string>)[],
): Promise<BlocklistFilterResult> {
  let inputLines = 0;
  let empty = 0;
  let under15 = 0;
  let over128 = 0;
  let repeatedChar = 0;
  let controlChars = 0;
  let duplicate = 0;

  const unique = new Set<string>();

  for (const openStream of lineStreams) {
    for await (const rawLine of openStream()) {
      inputLines++;
      if (rawLine.length === 0) {
        empty++;
        continue;
      }
      const normalized = rawLine.normalize('NFKC').toLowerCase();
      if (normalized.length === 0) {
        empty++;
        continue;
      }
      if (hasAsciiControlChar(normalized)) {
        controlChars++;
        continue;
      }
      if (normalized.length < 15) {
        under15++;
        continue;
      }
      if (normalized.length > 128) {
        over128++;
        continue;
      }
      if (isSingleRepeatedChar(normalized)) {
        repeatedChar++;
        continue;
      }
      if (unique.has(normalized)) {
        duplicate++;
        continue;
      }
      unique.add(normalized);
    }
  }

  const entries = [...unique].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    inputLines,
    entries,
    dropped: {
      empty,
      under_15_chars: under15,
      over_128_chars: over128,
      repeated_single_char: repeatedChar,
      control_chars: controlChars,
      duplicate,
    },
  };
}

export async function buildBlocklist(
  options: {
    outDir?: string;
    reportsDir?: string;
    cacheDir?: string;
    updateManifest?: boolean;
  } = {},
): Promise<WrittenBundle & { count: number }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;

  const resolvedSources = [];
  for (const id of BLOCKLIST_SOURCE_IDS) {
    const resolved = await ensureCachedSource(id, {
      ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
    });
    resolvedSources.push({ id, ...resolved });
  }

  // Open each file stream lazily so readline never drops buffered lines before `for await` starts.
  const streamFactories = resolvedSources.map(
    ({ path: filePath }) =>
      () =>
        createInterface({
          input: createReadStream(filePath, { encoding: 'utf8' }),
          crlfDelay: Infinity,
        }),
  );

  const filtered = await filterBlocklistStreams(streamFactories);
  const commit = resolvedSources[0]?.source.commit ?? 'unknown';

  const payload = CatalogBlocklistFile.parse({
    format: 1,
    source: `danielmiessler/SecLists@${commit.slice(0, 12)}`,
    count: filtered.entries.length,
    entries: filtered.entries,
  });

  const written = await writeHashedBundle(outDir, 'blocklist', payload);
  if (written.sizes.brotliBytes > MAX_BLOCKLIST_BROTLI_BYTES) {
    throw new Error(
      `Blocklist Brotli size (${written.sizes.brotliBytes} B) exceeds 200 KB cap (${MAX_BLOCKLIST_BROTLI_BYTES} B)`,
    );
  }

  await writeReportFile(reportsDir, 'blocklist', {
    script: 'blocklist',
    sources: resolvedSources.map((s) => ({
      id: s.id,
      url: s.source.url,
      sha256: s.source.sha256,
    })),
    inputCount: filtered.inputLines,
    outputCount: payload.count,
    dropped: filtered.dropped,
    output: {
      filename: written.filename,
      sha256: written.sha256,
      sizes: written.sizes,
    },
  });

  if (options.updateManifest !== false) {
    await refreshStandaloneManifest({
      outDir,
      reportsDir,
      preferredSource: written.previousManifestSource,
      scriptName: 'blocklist',
    });
  }

  return { ...written, count: payload.count };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildBlocklist();
  console.log(
    `[data:blocklist] wrote ${res.filename} (${res.count} entries, ${res.sizes.brotliBytes} B Brotli)`,
  );
}
