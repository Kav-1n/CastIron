/**
 * `data:words` — builds `/data/words.<hash>.json` from the pinned EFF large wordlist
 * (ARCHITECTURE §11.1, §11.5; ADR-0005 §1; ADR-0006 §5).
 */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { CatalogWordsFile, EFF_WORDLIST_COUNT } from '@castiron/core/schema';
import { type WrittenBundle, writeHashedBundle, writeReportFile } from './lib/deterministic.ts';
import { PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';
import { ensureCachedSource } from './lib/sources.ts';
import { refreshStandaloneManifest } from './manifest.ts';

const EFF_LINE_RE = /^([1-6]{5})\t([a-z-]+)$/;

export interface WordsParseResult {
  readonly inputLines: number;
  readonly words: string[];
  readonly dropped: Readonly<Record<string, number>>;
}

export async function parseEffWordlistLines(
  lines: AsyncIterable<string>,
): Promise<WordsParseResult> {
  let inputLines = 0;
  let blankLines = 0;
  const words: string[] = [];
  const seenRolls = new Set<string>();
  const seenWords = new Set<string>();

  for await (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      blankLines++;
      continue;
    }
    inputLines++;
    const match = EFF_LINE_RE.exec(trimmed);
    if (match === null) {
      throw new Error(`Invalid EFF wordlist line ${inputLines}: "${trimmed}"`);
    }
    const roll = match[1] ?? '';
    const word = match[2] ?? '';
    if (seenRolls.has(roll)) {
      throw new Error(`Duplicate EFF dice roll "${roll}"`);
    }
    if (seenWords.has(word)) {
      throw new Error(`Duplicate EFF word "${word}"`);
    }
    seenRolls.add(roll);
    seenWords.add(word);
    words.push(word);
  }

  if (words.length !== EFF_WORDLIST_COUNT) {
    throw new Error(`Expected ${EFF_WORDLIST_COUNT} EFF words, got ${words.length}`);
  }

  const dropped: Record<string, number> = {};
  if (blankLines > 0) {
    dropped.blank_line = blankLines;
  }

  return { inputLines, words, dropped };
}

export async function buildWords(
  options: {
    outDir?: string;
    reportsDir?: string;
    cacheDir?: string;
    updateManifest?: boolean;
  } = {},
): Promise<WrittenBundle & { count: number }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;

  const { path: txtPath, source } = await ensureCachedSource('eff-large-wordlist', {
    ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
  });

  const rl = createInterface({
    input: createReadStream(txtPath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  const parsed = await parseEffWordlistLines(rl);

  const payload = CatalogWordsFile.parse({
    format: 1,
    source: source.url,
    count: EFF_WORDLIST_COUNT,
    words: parsed.words,
  });

  const written = await writeHashedBundle(outDir, 'words', payload);

  await writeReportFile(reportsDir, 'words', {
    script: 'words',
    source: {
      url: source.url,
      sha256: source.sha256,
    },
    inputCount: parsed.inputLines,
    outputCount: payload.count,
    dropped: parsed.dropped,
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
      scriptName: 'words',
    });
  }

  return { ...written, count: payload.count };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildWords();
  console.log(
    `[data:words] wrote ${res.filename} (${res.count} words, ${res.sizes.brotliBytes} B Brotli)`,
  );
}
