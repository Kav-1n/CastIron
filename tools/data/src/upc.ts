/**
 * `data:upc` — builds `/data/upc/<release>/<ddd>.json` (1,000 static shards) from the pinned
 * USDA Branded Foods CSV archive (ARCHITECTURE §11.1, §11.3; ADR-0006 §3).
 *
 * Stream-parses `branded_food.csv` (~960 MB), `food.csv` (~378 MB) and `food_nutrient.csv`
 * (~1.5 GB) in three linear passes without loading any file into memory:
 * 1. `branded_food.csv`: normalize GTIN-14 (`normalizeGtin`) and keep only the latest record per
 *    GTIN by `(available_date, fdcId)`.
 * 2. `food.csv`: attach food descriptions to winning `fdcId`s.
 * 3. `food_nutrient.csv`: collect only the 17 mapped nutrients for winning `fdcId`s.
 *
 * Title-casing rule for ALL-CAPS names and brands (`formatBrandedText`):
 * - NFC-normalize and collapse whitespace.
 * - If the text contains ≥ 2 cased letters and every cased letter is uppercase, convert to title
 *   case: capitalize word starts after whitespace or `-/([{"'`, keep short interior articles/
 *   prepositions lowercase (`a`, `an`, `and`, `as`, `at`, `by`, `for`, `from`, `in`, `into`,
 *   `nor`, `of`, `on`, `or`, `per`, `the`, `to`, `with`, `without`), keep metric/US unit tokens
 *   lowercase (`g`, `kg`, `mg`, `mcg`, `ml`, `l`, `oz`, `fl`, `lb`, `kcal`) and keep common food
 *   acronyms uppercase (`USA`, `USDA`, `BBQ`, `IPA`, `UHT`, `GMO`, `MSG`, `PDO`, `PGI`, `II`, `III`).
 * - Mixed-case manufacturer text is preserved as written.
 *
 * Note: the ±25% macro-energy plausibility check is intentionally NOT applied here (§11.3);
 * the client runs it and displays a "Check the label" badge.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeGtin, shardKey } from '@castiron/core/nutrition';
import {
  type CatalogBasisUnit,
  NAME_MAX,
  PORTION_LABEL_MAX,
  UpcFood,
  UpcShardFile,
} from '@castiron/core/schema';
import { parseCsvRows } from './lib/csv.ts';
import {
  canonicalBundleJson,
  measureBundleSizes,
  round3,
  writeReportFile,
} from './lib/deterministic.ts';
import {
  type CanonicalUsdaNutrientId,
  type EnergySource,
  normalizeUsdaNutrientId,
  resolveUsdaNutrients,
} from './lib/nutrients.ts';
import { PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';
import { ensureCachedSource } from './lib/sources.ts';
import { listZipEntries, openZipEntryStream } from './lib/zip.ts';

const LOWERCASE_MINOR_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'into',
  'nor',
  'of',
  'on',
  'or',
  'per',
  'the',
  'to',
  'with',
  'without',
]);

const LOWERCASE_UNITS = new Set(['g', 'kg', 'mg', 'mcg', 'ml', 'oz', 'fl', 'lb', 'kcal']);

const UPPERCASE_ACRONYMS = new Set([
  'usa',
  'usda',
  'bbq',
  'ipa',
  'uht',
  'gmo',
  'msg',
  'pdo',
  'pgi',
  'ii',
  'iii',
]);

const JUNK_HOUSEHOLD_RE = /^(?:amount per serving|none|n\/a|null|undefined|-+)$/i;

function isAllCaps(text: string): boolean {
  let casedCount = 0;
  for (const ch of text) {
    const lower = ch.toLowerCase();
    const upper = ch.toUpperCase();
    if (lower !== upper) {
      casedCount++;
      if (ch !== upper) return false;
    }
  }
  return casedCount >= 2;
}

/** Deterministic title-casing for ALL-CAPS USDA Branded names and brand strings (§11.3). */
export function formatBrandedText(raw: string, maxLen: number): string {
  const cleaned = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (cleaned === '') return '';

  let result = cleaned;
  if (isAllCaps(cleaned)) {
    const spaceTokens = cleaned.toLowerCase().split(' ');
    const lastIdx = spaceTokens.length - 1;
    result = spaceTokens
      .map((spaceToken, tokenIdx) =>
        spaceToken.replace(
          /(^|[-/([{"'])(\p{L}[\p{L}\p{N}'\u2019]*)/gu,
          (_match, prefix: string, word: string) => {
            const bare = word.replace(/['\u2019].*$/, '');
            if (UPPERCASE_ACRONYMS.has(bare)) {
              return `${prefix}${bare.toUpperCase()}${word.slice(bare.length)}`;
            }
            if (tokenIdx > 0 && LOWERCASE_UNITS.has(word)) {
              return `${prefix}${word}`;
            }
            if (
              prefix === '' &&
              tokenIdx > 0 &&
              tokenIdx < lastIdx &&
              LOWERCASE_MINOR_WORDS.has(word)
            ) {
              return word;
            }
            const first = word.charAt(0).toUpperCase();
            return `${prefix}${first}${word.slice(1)}`;
          },
        ),
      )
      .join(' ');
  }

  return result.length > maxLen ? result.slice(0, maxLen).trim() : result;
}

function normalizeServingUnit(rawUnit: string): CatalogBasisUnit | null {
  const u = rawUnit.trim().toLowerCase();
  if (u === 'ml' || u === 'mlt') return 'ml';
  if (u === 'g' || u === 'grm') return 'g';
  return null;
}

function cleanHouseholdServing(raw: string): string | null {
  const cleaned = formatBrandedText(raw, PORTION_LABEL_MAX);
  if (cleaned === '' || JUNK_HOUSEHOLD_RE.test(cleaned)) return null;
  return cleaned;
}

interface WinningBrandedCandidate {
  readonly gtin14: string;
  readonly fdcId: number;
  readonly availableDate: string;
  readonly brand: string | null;
  readonly servingSize: number | null;
  readonly servingUnit: CatalogBasisUnit | null;
  readonly household: string | null;
  readonly discontinued: boolean;
  name: string;
  readonly rawNutrients: Map<CanonicalUsdaNutrientId, number>;
}

export interface DistributionStats {
  readonly min: number;
  readonly median: number;
  readonly p95: number;
  readonly max: number;
}

export function computeDistribution(values: readonly number[]): DistributionStats {
  if (values.length === 0) {
    return { min: 0, median: 0, p95: 0, max: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  const median =
    n % 2 === 1
      ? (sorted[mid] ?? 0)
      : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
  const p95Idx = Math.min(n - 1, Math.ceil(0.95 * n) - 1);
  return {
    min: sorted[0] ?? 0,
    median,
    p95: sorted[p95Idx] ?? 0,
    max: sorted[n - 1] ?? 0,
  };
}

export async function buildUpcShardsFromZip(
  zipPath: string,
  release: string,
  outDir: string,
): Promise<{
  inputBrandedRows: number;
  uniqueGtins: number;
  keptItems: number;
  shardCount: number;
  dropped: Record<string, number>;
  energyFallbacks: Record<EnergySource, number>;
  totals: { rawBytes: number; gzipBytes: number; brotliBytes: number };
  shardStats: {
    itemCount: DistributionStats;
    rawBytes: DistributionStats;
    gzipBytes: DistributionStats;
    brotliBytes: DistributionStats;
  };
}> {
  const entries = await listZipEntries(zipPath);

  const dropped = {
    invalid_fdc_id: 0,
    invalid_gtin: 0,
    duplicate_gtin_older: 0,
    empty_name: 0,
    missing_energy: 0,
    invalid_nutrient_value: 0,
  };

  // Pass 1: stream `branded_food.csv` and keep latest `(available_date, fdcId)` per GTIN-14
  const winnerByGtin = new Map<string, WinningBrandedCandidate>();
  let inputBrandedRows = 0;
  {
    const stream = await openZipEntryStream(zipPath, 'branded_food.csv', entries);
    let headerSkipped = false;
    for await (const row of parseCsvRows(stream)) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      inputBrandedRows++;
      const fdcId = Number(row[0] ?? '0');
      if (!Number.isInteger(fdcId) || fdcId <= 0) {
        dropped.invalid_fdc_id++;
        continue;
      }

      const gtin14 = normalizeGtin(row[4] ?? '');
      if (gtin14 === null) {
        dropped.invalid_gtin++;
        continue;
      }

      const availableDate = (row[14] ?? '').trim();
      const prev = winnerByGtin.get(gtin14);
      if (prev !== undefined) {
        const isNewer =
          availableDate > prev.availableDate ||
          (availableDate === prev.availableDate && fdcId > prev.fdcId);
        if (!isNewer) {
          dropped.duplicate_gtin_older++;
          continue;
        }
        dropped.duplicate_gtin_older++;
      }

      const rawBrandName = (row[2] ?? '').trim();
      const rawBrandOwner = (row[1] ?? '').trim();
      const chosenBrand = rawBrandName !== '' ? rawBrandName : rawBrandOwner;
      const formattedBrand = formatBrandedText(chosenBrand, NAME_MAX);
      const brand = formattedBrand === '' ? null : formattedBrand;

      const parsedUnit = normalizeServingUnit(row[8] ?? '');
      const parsedSizeNum = Number((row[7] ?? '').trim());
      const hasValidServing =
        parsedUnit !== null && Number.isFinite(parsedSizeNum) && parsedSizeNum > 0;
      const servingSize = hasValidServing ? round3(parsedSizeNum) : null;
      const servingUnit = hasValidServing ? parsedUnit : null;

      const household = cleanHouseholdServing(row[9] ?? '');
      const discontinued = (row[16] ?? '').trim() !== '';

      winnerByGtin.set(gtin14, {
        gtin14,
        fdcId,
        availableDate,
        brand,
        servingSize,
        servingUnit,
        household,
        discontinued,
        name: '',
        rawNutrients: new Map(),
      });
    }
  }

  // Index winning candidates by fdcId for O(1) lookup during Pass 2 and Pass 3.
  // Note: two distinct GTINs can occasionally point to the same fdcId, so map `fdcId -> Candidate[]`.
  const byFdcId = new Map<number, WinningBrandedCandidate[]>();
  for (const cand of winnerByGtin.values()) {
    const bucket = byFdcId.get(cand.fdcId);
    if (bucket === undefined) {
      byFdcId.set(cand.fdcId, [cand]);
    } else {
      bucket.push(cand);
    }
  }
  const uniqueGtins = winnerByGtin.size;

  // Pass 2: stream `food.csv` for descriptions
  {
    const stream = await openZipEntryStream(zipPath, 'food.csv', entries);
    let headerSkipped = false;
    for await (const row of parseCsvRows(stream)) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const fdcId = Number(row[0] ?? '0');
      const targets = byFdcId.get(fdcId);
      if (targets === undefined) continue;
      const formattedName = formatBrandedText(row[2] ?? '', NAME_MAX);
      for (const t of targets) {
        t.name = formattedName;
      }
    }
  }

  // Pass 3: stream `food_nutrient.csv` for mapped nutrients
  {
    const stream = await openZipEntryStream(zipPath, 'food_nutrient.csv', entries);
    let headerSkipped = false;
    for await (const row of parseCsvRows(stream)) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const fdcId = Number(row[1] ?? '0');
      const targets = byFdcId.get(fdcId);
      if (targets === undefined) continue;
      const canonicalId = normalizeUsdaNutrientId(row[2] ?? '');
      if (canonicalId === null) continue;
      const amtStr = (row[3] ?? '').trim();
      if (amtStr === '') continue;
      const val = Number(amtStr);
      for (const t of targets) {
        t.rawNutrients.set(canonicalId, val);
      }
    }
  }

  // Group into 1,000 shards (`000`..`999`)
  const shardMaps = new Map<string, Record<string, UpcFood>>();
  for (let i = 0; i < 1000; i++) {
    shardMaps.set(String(i).padStart(3, '0'), {});
  }

  const energyFallbacks: Record<EnergySource, number> = {
    '1008': 0,
    '2047': 0,
    '2048': 0,
    '1062_kj': 0,
    '4p_4c_9f': 0,
  };

  let keptItems = 0;
  for (const cand of winnerByGtin.values()) {
    if (cand.name === '') {
      dropped.empty_name++;
      continue;
    }
    const resolved = resolveUsdaNutrients(cand.rawNutrients);
    if (!resolved.ok) {
      dropped[resolved.reason]++;
      continue;
    }

    const basis: CatalogBasisUnit = cand.servingUnit === 'ml' ? 'ml' : 'g';
    const food = UpcFood.parse({
      name: cand.name,
      brand: cand.brand,
      basis,
      nutrients: resolved.nutrients,
      servingSize: cand.servingSize,
      servingUnit: cand.servingUnit,
      household: cand.household,
      discontinued: cand.discontinued,
      fdcId: cand.fdcId,
    });

    const sKey = shardKey(cand.gtin14);
    const bucket = shardMaps.get(sKey);
    if (bucket !== undefined) {
      bucket[cand.gtin14] = food;
      keptItems++;
      energyFallbacks[resolved.energySource]++;
    }
  }

  // Write `<outDir>/upc/<release>/<ddd>.json`
  const upcRoot = path.join(outDir, 'upc');
  await rm(upcRoot, { recursive: true, force: true });
  const releaseDir = path.join(upcRoot, release);
  await mkdir(releaseDir, { recursive: true });

  const itemCounts: number[] = [];
  const rawSizes: number[] = [];
  const gzipSizes: number[] = [];
  const brotliSizes: number[] = [];
  let totalRaw = 0;
  let totalGzip = 0;
  let totalBrotli = 0;

  for (let i = 0; i < 1000; i++) {
    const sKey = String(i).padStart(3, '0');
    const items = shardMaps.get(sKey) ?? {};
    const shardPayload = UpcShardFile.parse({
      format: 1,
      release,
      items,
    });
    const json = canonicalBundleJson(shardPayload);
    const buf = Buffer.from(json, 'utf8');
    await writeFile(path.join(releaseDir, `${sKey}.json`), buf);

    const sizes = measureBundleSizes(buf);
    itemCounts.push(Object.keys(items).length);
    rawSizes.push(sizes.rawBytes);
    gzipSizes.push(sizes.gzipBytes);
    brotliSizes.push(sizes.brotliBytes);
    totalRaw += sizes.rawBytes;
    totalGzip += sizes.gzipBytes;
    totalBrotli += sizes.brotliBytes;
  }

  return {
    inputBrandedRows,
    uniqueGtins,
    keptItems,
    shardCount: 1000,
    dropped,
    energyFallbacks,
    totals: {
      rawBytes: totalRaw,
      gzipBytes: totalGzip,
      brotliBytes: totalBrotli,
    },
    shardStats: {
      itemCount: computeDistribution(itemCounts),
      rawBytes: computeDistribution(rawSizes),
      gzipBytes: computeDistribution(gzipSizes),
      brotliBytes: computeDistribution(brotliSizes),
    },
  };
}

export async function buildUpc(
  options: { outDir?: string; reportsDir?: string; cacheDir?: string } = {},
): Promise<{ release: string; shardCount: number; keptItems: number }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;

  const {
    path: zipPath,
    source,
    config,
  } = await ensureCachedSource('usda-branded', {
    ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
  });

  const release = config.usdaRelease;
  const res = await buildUpcShardsFromZip(zipPath, release, outDir);

  await writeReportFile(reportsDir, 'upc', {
    script: 'upc',
    release,
    source: {
      url: source.url,
      sha256: source.sha256,
    },
    inputCount: res.inputBrandedRows,
    uniqueGtinsAfterDedupe: res.uniqueGtins,
    outputItemCount: res.keptItems,
    shardCount: res.shardCount,
    energyFallbacks: res.energyFallbacks,
    dropped: res.dropped,
    totals: res.totals,
    shardDistribution: res.shardStats,
  });

  return { release, shardCount: res.shardCount, keptItems: res.keptItems };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildUpc();
  console.log(
    `[data:upc] wrote ${res.shardCount} shards for release ${res.release} (${res.keptItems} items)`,
  );
}
