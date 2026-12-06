/**
 * `data:upc` — builds `/data/upc/<release>/<ddd>.json` (1,000 static shards) from the pinned
 * USDA Branded Foods CSV archive (ARCHITECTURE §11.1, §11.3; ADR-0006 §3).
 *
 * Stream-parses `branded_food.csv` (~960 MB), `food.csv` (~378 MB) and `food_nutrient.csv`
 * (~1.5 GB) in three linear passes without loading any file into memory:
 * 1. `branded_food.csv`: assert expected header columns, normalize USDA-import GTIN-14
 *    (`normalizeUsdaBrandedGtin`: rejects codes containing characters other than digits and spaces,
 *    prefers UPC-E on 0/1-prefixed 8-digit codes, recovers 11-digit UPC-A missing check digits at
 *    lower priority than exact GTINs, drops restricted-circulation codes via `@castiron/core`) and
 *    keep a bounded ordered candidate list per GTIN (newest first by `(available_date, fdcId)`).
 * 2. `food.csv`: assert expected header columns and attach raw descriptions to candidate `fdcId`s.
 * 3. `food_nutrient.csv`: assert expected header columns and collect only the 17 mapped nutrients
 *    for candidate `fdcId`s, then ship the newest candidate per GTIN that resolves energy and passes
 *    `PLAUSIBILITY_PER_100G` (rescuing GTINs whose newest revision is incomplete or implausible, R3).
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UPC_SHARD_COUNT,
  computeGtinCheckDigit,
  expandUpcE,
  isValidGtinCheckDigit,
  restrictedCirculationClass,
  shardKey,
} from '@castiron/core/nutrition';
import {
  type CatalogBasisUnit,
  CatalogManifest,
  NAME_MAX,
  PORTION_LABEL_MAX,
  UpcFood,
  UpcShardFile,
} from '@castiron/core/schema';
import { parseCsvRows } from './lib/csv.ts';
import {
  canonicalBundleJson,
  measureBundleSizes,
  readManifestSourceIfPresent,
  round3,
  withStagedOutputDir,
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
import { refreshStandaloneManifest } from './manifest.ts';

const LOWERCASE_MINOR_WORDS = new Set([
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

const LOWERCASE_UNITS = new Set(['g', 'kg', 'mg', 'mcg', 'ml', 'l', 'oz', 'fl', 'lb', 'kcal']);
const SINGLE_LETTER_UNITS = new Set(['g', 'l']);

const UPPERCASE_ACRONYMS = new Set([
  'iga',
  'bbq',
  'ny',
  'usa',
  'kfc',
  'upc',
  'usda',
  'ipa',
  'uht',
  'gmo',
  'msg',
  'pdo',
  'pgi',
  'ii',
  'iii',
  'uk',
  'eu',
  'blt',
  'pbj',
  'diy',
  'heb',
]);

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  reg: '®',
  trade: '™',
  copy: '©',
  deg: '°',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  bull: '•',
  tilde: '˜',
  eacute: 'é',
  egrave: 'è',
  ecirc: 'ê',
  aacute: 'á',
  agrave: 'à',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  uuml: 'ü',
  ntilde: 'ñ',
  ccedil: 'ç',
};

const HTML_ENTITY_RE = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,15}));/g;
const NAME_ONZ_RE = /(?<=\d)\s*ONZ(?![A-Za-z])/gi;
const NAME_OZA_RE = /(?<=\d)\s*OZA(?![A-Za-z])/gi;
const JUNK_HOUSEHOLD_RE = /^(?:amount per serving|none|n\/a|null|undefined|-+)$/i;

const EMPTY_NUTRIENTS: ReadonlyMap<CanonicalUsdaNutrientId, number> = new Map();

/**
 * Decodes numeric (`&#38;`, `&#x2122;`) and common named (`&amp;`, `&reg;`, `&trade;`, `&eacute;`)
 * HTML character references, then re-normalizes to NFC.
 */
export function decodeHtmlEntities(raw: string): string {
  if (!raw.includes('&')) {
    return raw.normalize('NFC');
  }
  const decoded = raw.replace(
    HTML_ENTITY_RE,
    (
      full,
      decDigits: string | undefined,
      hexDigits: string | undefined,
      named: string | undefined,
    ) => {
      if (decDigits !== undefined || hexDigits !== undefined) {
        const cp =
          decDigits !== undefined
            ? Number.parseInt(decDigits, 10)
            : Number.parseInt(hexDigits ?? '0', 16);
        if (cp === 0xa0) return ' ';
        if (cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return full;
      }
      if (named !== undefined) {
        const lower = named.toLowerCase();
        const mapped = NAMED_HTML_ENTITIES[lower];
        if (mapped !== undefined) {
          if (
            named[0] !== undefined &&
            named[0] === named[0].toUpperCase() &&
            named[0] !== named[0].toLowerCase()
          ) {
            return mapped.toUpperCase();
          }
          return mapped;
        }
      }
      return full;
    },
  );
  return decoded.normalize('NFC');
}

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
  // Single-cased-letter strings such as "41.22 G" or "2 L" are uppercase source strings (R6e).
  return casedCount >= 1;
}

function looksLikeNumericOrPerToken(token: string | undefined): boolean {
  if (token === undefined) return false;
  return /\d[)\]]*$/.test(token) || token === 'per' || token === '/';
}

/**
 * Deterministic formatting for USDA Branded names, brand strings and household serving labels (§11.3):
 * - Decodes HTML entities and NFC-normalizes.
 * - Maps `<digit> ONZ` → `<digit> oz` and `<digit> OZA` → `<digit> fl oz` before title-casing (R6e).
 * - Preserves mixed-case strings as written (including all-caps tokens of ≤ 3 letters).
 * - Title-cases ALL-CAPS source strings while handling acronyms, units (including trailing periods
 *   such as `"0.8 oz."` and single-letter `"41.22 g"` / `"1.5 l"`), `"Grade A"`, apostrophes
 *   (`"1's"`, `"Kellogg's"`), `&`-joined initials (`"A&W"`, `"M&M's"`, `"H&M"`), and `"Mc"` names
 *   (`"McDougall's"` without altering `"Macaroni"` or `"Mackerel"`).
 */
export function formatBrandedText(
  raw: string,
  maxLen: number,
  options?: { forceTitleCase?: boolean; skipDecode?: boolean },
): string {
  const decoded = options?.skipDecode ? raw.normalize('NFC') : decodeHtmlEntities(raw);
  const preCleaned = decoded.replace(/\s+/g, ' ').trim();
  if (preCleaned === '') return '';

  const shouldTitleCase = options?.forceTitleCase ?? isAllCaps(preCleaned);
  const cleaned = preCleaned
    .replace(NAME_ONZ_RE, ' oz')
    .replace(NAME_OZA_RE, ' fl oz')
    .replace(/\s+/g, ' ')
    .trim();

  let result = cleaned;
  if (shouldTitleCase) {
    const spaceTokens = cleaned.toLowerCase().split(' ');
    const lastIdx = spaceTokens.length - 1;
    result = spaceTokens
      .map((spaceToken, tokenIdx) => {
        const prevToken = tokenIdx > 0 ? spaceTokens[tokenIdx - 1] : undefined;
        const nextToken = tokenIdx < lastIdx ? spaceTokens[tokenIdx + 1] : undefined;
        return spaceToken.replace(
          /(^|[-/([{"&])(\p{L}[\p{L}\p{N}'\u2019]*)/gu,
          (_match, prefix: string, word: string) => {
            const bare = word.replace(/['\u2019].*$/, '');
            const suffix = word.slice(bare.length);

            if (UPPERCASE_ACRONYMS.has(bare)) {
              return `${prefix}${bare.toUpperCase()}${suffix}`;
            }

            if (tokenIdx > 0 && suffix === '' && LOWERCASE_UNITS.has(word)) {
              const isAmpJoined = prevToken === '&' || nextToken === '&' || prefix === '&';
              if (!isAmpJoined) {
                if (!SINGLE_LETTER_UNITS.has(word) || looksLikeNumericOrPerToken(prevToken)) {
                  return `${prefix}${word}`;
                }
              }
            }

            if (
              prefix === '' &&
              spaceToken === word &&
              tokenIdx > 0 &&
              tokenIdx < lastIdx &&
              LOWERCASE_MINOR_WORDS.has(word)
            ) {
              return word;
            }

            if (bare.startsWith('mc') && bare.length >= 4) {
              const third = bare.charAt(2).toUpperCase();
              return `${prefix}Mc${third}${bare.slice(3)}${suffix}`;
            }

            const first = word.charAt(0).toUpperCase();
            return `${prefix}${first}${word.slice(1)}`;
          },
        );
      })
      .join(' ');
  }

  return result.length > maxLen ? result.slice(0, maxLen).trim() : result;
}

export function normalizeServingUnit(rawUnit: string): CatalogBasisUnit | null {
  const u = rawUnit.trim().toLowerCase();
  if (u === 'ml' || u === 'mlt') return 'ml';
  if (u === 'g' || u === 'grm' || u === 'gm') return 'g';
  return null;
}

export type MappedHouseholdUnitKey = 'ONZ' | 'OZA' | 'GRM' | 'MLT' | 'GR';

const HOUSEHOLD_UNIT_RULES: readonly {
  readonly key: MappedHouseholdUnitKey;
  readonly re: RegExp;
  readonly replacement: string;
}[] = [
  { key: 'ONZ', re: /(?<![A-Za-z])(\d\s*)?ONZ(?![A-Za-z])/gi, replacement: 'oz' },
  { key: 'OZA', re: /(?<![A-Za-z])(\d\s*)?OZA(?![A-Za-z])/gi, replacement: 'fl oz' },
  { key: 'GRM', re: /(?<![A-Za-z])(\d\s*)?GRM(?![A-Za-z])/gi, replacement: 'g' },
  { key: 'MLT', re: /(?<![A-Za-z])(\d\s*)?MLT(?![A-Za-z])/gi, replacement: 'ml' },
  { key: 'GR', re: /(?<=\d)(\s*)GR(?![A-Za-z])/gi, replacement: 'g' },
];

/**
 * Cleans and formats USDA `household_serving_fulltext`:
 * 1. Decodes HTML entities and NFC-normalizes.
 * 2. Maps UN/CEFACT and high-frequency unit codes (`ONZ` → `oz`, `OZA` → `fl oz`, `GRM` → `g`,
 *    `MLT` → `ml`, `<digit> GR` → `<digit> g`) BEFORE title-casing while remembering whether the
 *    original source string was ALL-CAPS.
 * 3. Formats via `formatBrandedText` and drops placeholder junk (`"None"`, `"N/A"`, etc.).
 */
export function cleanHouseholdServing(
  raw: string,
  unitCounts?: Record<MappedHouseholdUnitKey, number>,
): string | null {
  const decoded = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
  if (decoded === '') return null;

  const wasAllCaps = isAllCaps(decoded);
  let mapped = decoded;

  for (const rule of HOUSEHOLD_UNIT_RULES) {
    if (rule.key === 'GR') {
      mapped = mapped.replace(rule.re, () => {
        if (unitCounts !== undefined) unitCounts.GR++;
        return ' g';
      });
    } else {
      mapped = mapped.replace(rule.re, (_m, leadingDigitAndSpace: string | undefined) => {
        if (unitCounts !== undefined) unitCounts[rule.key]++;
        if (leadingDigitAndSpace !== undefined) {
          const digit = leadingDigitAndSpace.trim();
          return `${digit} ${rule.replacement}`;
        }
        return rule.replacement;
      });
    }
  }

  const cleaned = formatBrandedText(mapped, PORTION_LABEL_MAX, {
    forceTitleCase: wasAllCaps,
    skipDecode: true,
  });
  if (cleaned === '' || JUNK_HOUSEHOLD_RE.test(cleaned)) return null;
  return cleaned;
}

export type UsdaBrandedGtinResult =
  | {
      readonly ok: true;
      readonly gtin14: string;
      readonly kind: 'exact' | 'recovered_11';
      readonly eightDigit: 'upc_e_preferred' | 'ean_8' | null;
    }
  | {
      readonly ok: false;
      readonly reason: 'invalid_gtin' | 'invalid_gtin_chars' | 'restricted_circulation';
    };

/**
 * USDA Branded import-only GTIN normalizer (Issues #4, #7, R5 and R6c):
 * - Rejects empty strings (`invalid_gtin`) and strings containing characters other than digits and
 *   ASCII/Unicode whitespace (`invalid_gtin_chars`, e.g. `'0441154.3042'` or `'6005207001298>'`).
 * - 8-digit codes starting with `0` or `1` that are valid UPC-E expand to UPC-A → GTIN-14
 *   (`eightDigit: 'upc_e_preferred'`); other valid 8-digit codes pad as EAN-8 (`eightDigit: 'ean_8'`).
 * - 11-digit codes are treated as UPC-A missing their trailing check digit (`kind: 'recovered_11'`).
 * - 12-, 13-, and 14-digit codes validate their GS1 check digit (`kind: 'exact'`).
 * - Drops restricted-circulation and GS1 US reserved prefixes via `restrictedCirculationClass`
 *   from `@castiron/core/nutrition` (`reason: 'restricted_circulation'`).
 */
export function normalizeUsdaBrandedGtin(rawCode: string): UsdaBrandedGtinResult {
  const trimmed = rawCode.trim();
  if (trimmed === '') {
    return { ok: false, reason: 'invalid_gtin' };
  }
  if (!/^[\d\s]+$/.test(rawCode)) {
    return { ok: false, reason: 'invalid_gtin_chars' };
  }

  const digits = rawCode.replace(/\s+/g, '');
  if (digits.length === 0 || /^0+$/.test(digits)) {
    return { ok: false, reason: 'invalid_gtin' };
  }

  if (digits.length === 8) {
    if (digits[0] === '0' || digits[0] === '1') {
      const upcA = expandUpcE(digits);
      if (upcA !== null) {
        const gtin14 = upcA.padStart(14, '0');
        if (restrictedCirculationClass(gtin14) !== null) {
          return { ok: false, reason: 'restricted_circulation' };
        }
        return { ok: true, gtin14, kind: 'exact', eightDigit: 'upc_e_preferred' };
      }
    }
    if (isValidGtinCheckDigit(digits)) {
      const gtin14 = digits.padStart(14, '0');
      if (restrictedCirculationClass(gtin14) !== null) {
        return { ok: false, reason: 'restricted_circulation' };
      }
      return { ok: true, gtin14, kind: 'exact', eightDigit: 'ean_8' };
    }
    return { ok: false, reason: 'invalid_gtin' };
  }

  if (digits.length === 11) {
    const check = computeGtinCheckDigit(digits);
    if (check === null) {
      return { ok: false, reason: 'invalid_gtin' };
    }
    const gtin14 = `00${digits}${String(check)}`;
    if (restrictedCirculationClass(gtin14) !== null) {
      return { ok: false, reason: 'restricted_circulation' };
    }
    return { ok: true, gtin14, kind: 'recovered_11', eightDigit: null };
  }

  if (digits.length === 12 || digits.length === 13 || digits.length === 14) {
    if (!isValidGtinCheckDigit(digits)) {
      return { ok: false, reason: 'invalid_gtin' };
    }
    const gtin14 = digits.padStart(14, '0');
    if (restrictedCirculationClass(gtin14) !== null) {
      return { ok: false, reason: 'restricted_circulation' };
    }
    return { ok: true, gtin14, kind: 'exact', eightDigit: null };
  }

  return { ok: false, reason: 'invalid_gtin' };
}

export function assertCsvHeaderColumns(
  csvName: string,
  headerRow: readonly string[],
  expectedAtIndices: Readonly<Record<number, string>>,
): void {
  for (const [idxStr, expected] of Object.entries(expectedAtIndices)) {
    const idx = Number(idxStr);
    const actual = (headerRow[idx] ?? '').trim();
    if (actual !== expected) {
      throw new Error(
        `Unexpected CSV header in ${csvName} at column ${idx}: expected "${expected}", got "${actual}"`,
      );
    }
  }
}

const BRANDED_FOOD_EXPECTED_HEADERS: Readonly<Record<number, string>> = {
  0: 'fdc_id',
  1: 'brand_owner',
  2: 'brand_name',
  3: 'subbrand_name',
  4: 'gtin_upc',
  7: 'serving_size',
  8: 'serving_size_unit',
  9: 'household_serving_fulltext',
  14: 'available_date',
  16: 'discontinued_date',
};

const FOOD_EXPECTED_HEADERS: Readonly<Record<number, string>> = {
  0: 'fdc_id',
  1: 'data_type',
  2: 'description',
};

const FOOD_NUTRIENT_EXPECTED_HEADERS: Readonly<Record<number, string>> = {
  0: 'id',
  1: 'fdc_id',
  2: 'nutrient_id',
  3: 'amount',
};

interface BrandedCandidate {
  readonly fdcId: number;
  readonly availableDate: string;
  readonly eightDigit: 'upc_e_preferred' | 'ean_8' | null;
  readonly rawBrand: string;
  readonly servingSize: number | null;
  readonly servingUnit: CatalogBasisUnit | null;
  readonly rawHousehold: string;
  readonly discontinued: boolean;
  rawName: string;
  rawNutrients: Map<CanonicalUsdaNutrientId, number> | null;
}

interface PrimaryGtinSlot {
  isRecovered11: boolean;
  totalRows: number;
  newest: BrandedCandidate;
}

type CandidateFailureReason =
  'empty_name' | 'missing_energy' | 'invalid_nutrient_value' | 'implausible';

interface LoserRescueBucket {
  readonly isRecovered11: boolean;
  readonly totalRows: number;
  readonly failedNewestFdcId: number;
  readonly firstFailure: CandidateFailureReason;
  readonly olderCandidates: BrandedCandidate[];
}

function isCandidateNewer(a: BrandedCandidate, b: BrandedCandidate): boolean {
  if (a.availableDate !== b.availableDate) {
    return a.availableDate > b.availableDate;
  }
  return a.fdcId > b.fdcId;
}

function insertOrderedCandidate(list: BrandedCandidate[], cand: BrandedCandidate): void {
  let insertAt = list.length;
  for (let i = 0; i < list.length; i++) {
    const existing = list[i];
    if (existing !== undefined && isCandidateNewer(cand, existing)) {
      insertAt = i;
      break;
    }
  }
  list.splice(insertAt, 0, cand);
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

export interface UpcGtinNormalizationStats {
  readonly upc_e_preferred: number;
  readonly ean_8: number;
  readonly recovered_gtin_11: number;
  readonly recovered_gtin_11_shadowed: number;
  readonly inputRows: {
    readonly upc_e_preferred: number;
    readonly ean_8: number;
    readonly recovered_gtin_11: number;
  };
}

export async function buildUpcShardsFromZip(
  zipPath: string,
  release: string,
  outDir: string,
  options: { alreadyStaged?: boolean } = {},
): Promise<{
  inputBrandedRows: number;
  uniqueGtins: number;
  keptItems: number;
  rescuedFromOlderRow: number;
  shardCount: number;
  dropped: Record<string, number>;
  gtinNormalization: UpcGtinNormalizationStats;
  shippedHouseholdUnitMappings: Record<MappedHouseholdUnitKey, number>;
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
    invalid_gtin_chars: 0,
    invalid_gtin: 0,
    restricted_circulation: 0,
    duplicate_gtin_older: 0,
    empty_name: 0,
    missing_energy: 0,
    invalid_nutrient_value: 0,
    implausible: 0,
  };

  let inputUpcEPreferredRows = 0;
  let inputEan8Rows = 0;
  let inputRecovered11Rows = 0;
  let recoveredGtin11Shadowed = 0;

  // Stage A (Passes 1-3): keep only the single newest candidate per GTIN (~437k entries, keeping
  // peak working set ~1.1-1.3 GB well below R3's 2 GB budget), then run a targeted rescue pass
  // strictly for the ~1.5% of GTINs whose newest row fails validation and has older rows.
  const primaryByGtin = new Map<string, PrimaryGtinSlot>();
  let inputBrandedRows = 0;
  {
    const stream = await openZipEntryStream(zipPath, 'branded_food.csv', entries);
    let headerChecked = false;
    for await (const row of parseCsvRows(stream)) {
      if (!headerChecked) {
        assertCsvHeaderColumns('branded_food.csv', row, BRANDED_FOOD_EXPECTED_HEADERS);
        headerChecked = true;
        continue;
      }
      inputBrandedRows++;
      const fdcId = Number(row[0] ?? '0');
      if (!Number.isInteger(fdcId) || fdcId <= 0) {
        dropped.invalid_fdc_id++;
        continue;
      }

      const gtinRes = normalizeUsdaBrandedGtin(row[4] ?? '');
      if (!gtinRes.ok) {
        dropped[gtinRes.reason]++;
        continue;
      }

      const { gtin14, kind, eightDigit } = gtinRes;
      const isRecovered11 = kind === 'recovered_11';
      if (eightDigit === 'upc_e_preferred') inputUpcEPreferredRows++;
      else if (eightDigit === 'ean_8') inputEan8Rows++;
      if (isRecovered11) inputRecovered11Rows++;

      const availableDate = (row[14] ?? '').trim();
      const slot = primaryByGtin.get(gtin14);

      if (slot !== undefined) {
        if (!slot.isRecovered11 && isRecovered11) {
          recoveredGtin11Shadowed++;
          continue;
        }
        if (slot.isRecovered11 === isRecovered11) {
          slot.totalRows++;
          const beatsCurrent =
            availableDate > slot.newest.availableDate ||
            (availableDate === slot.newest.availableDate && fdcId > slot.newest.fdcId);
          if (!beatsCurrent) {
            continue;
          }
        }
      }

      const rawBrandName = (row[2] ?? '').trim();
      const rawBrandOwner = (row[1] ?? '').trim();
      const rawBrand = rawBrandName !== '' ? rawBrandName : rawBrandOwner;

      const parsedUnit = normalizeServingUnit(row[8] ?? '');
      const parsedSizeNum = Number((row[7] ?? '').trim());
      const hasValidServing =
        parsedUnit !== null && Number.isFinite(parsedSizeNum) && parsedSizeNum > 0;
      const servingSize = hasValidServing ? round3(parsedSizeNum) : null;
      const servingUnit = hasValidServing ? parsedUnit : null;

      const cand: BrandedCandidate = {
        fdcId,
        availableDate,
        eightDigit,
        rawBrand,
        servingSize,
        servingUnit,
        rawHousehold: row[9] ?? '',
        discontinued: (row[16] ?? '').trim() !== '',
        rawName: '',
        rawNutrients: null,
      };

      if (slot === undefined) {
        primaryByGtin.set(gtin14, { isRecovered11, totalRows: 1, newest: cand });
      } else if (slot.isRecovered11 && !isRecovered11) {
        recoveredGtin11Shadowed += slot.totalRows;
        slot.isRecovered11 = false;
        slot.totalRows = 1;
        slot.newest = cand;
      } else {
        slot.newest = cand;
      }
    }
    if (!headerChecked) {
      throw new Error('Empty CSV file: branded_food.csv');
    }
  }

  const populateNamesAndNutrients = async (
    byFdcId: ReadonlyMap<number, BrandedCandidate[]>,
  ): Promise<void> => {
    {
      const stream = await openZipEntryStream(zipPath, 'food.csv', entries);
      let headerChecked = false;
      for await (const row of parseCsvRows(stream)) {
        if (!headerChecked) {
          assertCsvHeaderColumns('food.csv', row, FOOD_EXPECTED_HEADERS);
          headerChecked = true;
          continue;
        }
        const fdcId = Number(row[0] ?? '0');
        const targets = byFdcId.get(fdcId);
        if (targets === undefined) continue;
        const rawDesc = row[2] ?? '';
        for (const t of targets) {
          t.rawName = rawDesc;
        }
      }
      if (!headerChecked) {
        throw new Error('Empty CSV file: food.csv');
      }
    }
    {
      const stream = await openZipEntryStream(zipPath, 'food_nutrient.csv', entries);
      let headerChecked = false;
      for await (const row of parseCsvRows(stream)) {
        if (!headerChecked) {
          assertCsvHeaderColumns('food_nutrient.csv', row, FOOD_NUTRIENT_EXPECTED_HEADERS);
          headerChecked = true;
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
          t.rawNutrients ??= new Map();
          t.rawNutrients.set(canonicalId, val);
        }
      }
      if (!headerChecked) {
        throw new Error('Empty CSV file: food_nutrient.csv');
      }
    }
  };

  const uniqueGtins = primaryByGtin.size;
  {
    const primaryByFdc = new Map<number, BrandedCandidate[]>();
    for (const slot of primaryByGtin.values()) {
      const list = primaryByFdc.get(slot.newest.fdcId);
      if (list === undefined) {
        primaryByFdc.set(slot.newest.fdcId, [slot.newest]);
      } else {
        list.push(slot.newest);
      }
    }
    await populateNamesAndNutrients(primaryByFdc);
    primaryByFdc.clear();
  }

  // Group into 1,000 shards (`000`..`999`)
  const shardMaps = new Map<string, Record<string, UpcFood>>();
  for (let i = 0; i < UPC_SHARD_COUNT; i++) {
    shardMaps.set(String(i).padStart(3, '0'), {});
  }

  const energyFallbacks: Record<EnergySource, number> = {
    '1008': 0,
    '2047': 0,
    '2048': 0,
    '1062_kj': 0,
    '4p_4c_9f': 0,
  };

  // Count UN/CEFACT unit replacements strictly over the final shipped items (R4).
  const shippedHouseholdUnitMappings: Record<MappedHouseholdUnitKey, number> = {
    ONZ: 0,
    OZA: 0,
    GRM: 0,
    MLT: 0,
    GR: 0,
  };

  let keptItems = 0;
  let rescuedFromOlderRow = 0;
  let keptUpcEPreferred = 0;
  let keptEan8 = 0;
  let keptRecovered11 = 0;

  const tryCommitCandidate = (
    gtin14: string,
    cand: BrandedCandidate,
    isRecovered11: boolean,
  ): CandidateFailureReason | null => {
    const formattedName = formatBrandedText(cand.rawName, NAME_MAX);
    if (formattedName === '') {
      return 'empty_name';
    }
    const basis: CatalogBasisUnit = cand.servingUnit === 'ml' ? 'ml' : 'g';
    const resolved = resolveUsdaNutrients(cand.rawNutrients ?? EMPTY_NUTRIENTS, { basis });
    if (!resolved.ok) {
      return resolved.reason;
    }

    const formattedBrand = formatBrandedText(cand.rawBrand, NAME_MAX);
    const brand = formattedBrand === '' ? null : formattedBrand;
    const household = cleanHouseholdServing(cand.rawHousehold, shippedHouseholdUnitMappings);

    const food = UpcFood.parse({
      name: formattedName,
      brand,
      basis,
      nutrients: resolved.nutrients,
      servingSize: cand.servingSize,
      servingUnit: cand.servingUnit,
      household,
      discontinued: cand.discontinued,
      fdcId: cand.fdcId,
    });

    const sKey = shardKey(gtin14);
    const shardBucket = shardMaps.get(sKey);
    if (shardBucket !== undefined) {
      shardBucket[gtin14] = food;
      keptItems++;
      energyFallbacks[resolved.energySource]++;
      if (cand.eightDigit === 'upc_e_preferred') keptUpcEPreferred++;
      else if (cand.eightDigit === 'ean_8') keptEan8++;
      if (isRecovered11) keptRecovered11++;
    }
    return null;
  };

  const rescueMap = new Map<string, LoserRescueBucket>();
  for (const [gtin14, slot] of primaryByGtin.entries()) {
    primaryByGtin.delete(gtin14);
    const failure = tryCommitCandidate(gtin14, slot.newest, slot.isRecovered11);
    if (failure === null) {
      dropped.duplicate_gtin_older += slot.totalRows - 1;
    } else if (slot.totalRows === 1) {
      dropped[failure]++;
    } else {
      rescueMap.set(gtin14, {
        isRecovered11: slot.isRecovered11,
        totalRows: slot.totalRows,
        failedNewestFdcId: slot.newest.fdcId,
        firstFailure: failure,
        olderCandidates: [],
      });
    }
  }

  // Stage B: targeted rescue pass for the small set of GTINs whose newest row failed validation
  // and has older revisions (R3).
  if (rescueMap.size > 0) {
    {
      const stream = await openZipEntryStream(zipPath, 'branded_food.csv', entries);
      let headerSkipped = false;
      for await (const row of parseCsvRows(stream)) {
        if (!headerSkipped) {
          headerSkipped = true;
          continue;
        }
        const fdcId = Number(row[0] ?? '0');
        if (!Number.isInteger(fdcId) || fdcId <= 0) continue;
        const gtinRes = normalizeUsdaBrandedGtin(row[4] ?? '');
        if (!gtinRes.ok) continue;

        const rescue = rescueMap.get(gtinRes.gtin14);
        if (rescue === undefined) continue;
        const isRec = gtinRes.kind === 'recovered_11';
        if (rescue.isRecovered11 !== isRec) continue;
        if (fdcId === rescue.failedNewestFdcId) continue;

        const rawBrandName = (row[2] ?? '').trim();
        const rawBrandOwner = (row[1] ?? '').trim();
        const rawBrand = rawBrandName !== '' ? rawBrandName : rawBrandOwner;
        const parsedUnit = normalizeServingUnit(row[8] ?? '');
        const parsedSizeNum = Number((row[7] ?? '').trim());
        const hasValidServing =
          parsedUnit !== null && Number.isFinite(parsedSizeNum) && parsedSizeNum > 0;

        insertOrderedCandidate(rescue.olderCandidates, {
          fdcId,
          availableDate: (row[14] ?? '').trim(),
          eightDigit: gtinRes.eightDigit,
          rawBrand,
          servingSize: hasValidServing ? round3(parsedSizeNum) : null,
          servingUnit: hasValidServing ? parsedUnit : null,
          rawHousehold: row[9] ?? '',
          discontinued: (row[16] ?? '').trim() !== '',
          rawName: '',
          rawNutrients: null,
        });
      }
    }

    const rescueByFdc = new Map<number, BrandedCandidate[]>();
    for (const rescue of rescueMap.values()) {
      for (const cand of rescue.olderCandidates) {
        const list = rescueByFdc.get(cand.fdcId);
        if (list === undefined) {
          rescueByFdc.set(cand.fdcId, [cand]);
        } else {
          list.push(cand);
        }
      }
    }
    if (rescueByFdc.size > 0) {
      await populateNamesAndNutrients(rescueByFdc);
      rescueByFdc.clear();
    }

    for (const [gtin14, rescue] of rescueMap.entries()) {
      rescueMap.delete(gtin14);
      let rescued = false;
      for (const cand of rescue.olderCandidates) {
        if (tryCommitCandidate(gtin14, cand, rescue.isRecovered11) === null) {
          rescuedFromOlderRow++;
          dropped.duplicate_gtin_older += rescue.totalRows - 1;
          rescued = true;
          break;
        }
      }
      if (!rescued) {
        dropped[rescue.firstFailure]++;
        dropped.duplicate_gtin_older += rescue.totalRows - 1;
      }
    }
  }

  const itemCounts: number[] = [];
  const rawSizes: number[] = [];
  const gzipSizes: number[] = [];
  const brotliSizes: number[] = [];
  let totalRaw = 0;
  let totalGzip = 0;
  let totalBrotli = 0;

  await mkdir(outDir, { recursive: true });

  const emptyShardJson = canonicalBundleJson(UpcShardFile.parse({ format: 1, release, items: {} }));
  const emptyShardBuf = Buffer.from(emptyShardJson, 'utf8');
  const emptyShardSizes = measureBundleSizes(emptyShardBuf);

  const writeAllShardsToDir = async (upcDir: string): Promise<void> => {
    const releaseDir = path.join(upcDir, release);
    await mkdir(releaseDir, { recursive: true });

    const BATCH_SIZE = 25;
    for (let start = 0; start < UPC_SHARD_COUNT; start += BATCH_SIZE) {
      const writes: Promise<void>[] = [];
      const end = Math.min(UPC_SHARD_COUNT, start + BATCH_SIZE);
      for (let i = start; i < end; i++) {
        const sKey = String(i).padStart(3, '0');
        const items = shardMaps.get(sKey) ?? {};
        shardMaps.delete(sKey);
        const count = Object.keys(items).length;
        if (count === 0) {
          writes.push(writeFile(path.join(releaseDir, `${sKey}.json`), emptyShardBuf));
          itemCounts.push(0);
          rawSizes.push(emptyShardSizes.rawBytes);
          gzipSizes.push(emptyShardSizes.gzipBytes);
          brotliSizes.push(emptyShardSizes.brotliBytes);
          totalRaw += emptyShardSizes.rawBytes;
          totalGzip += emptyShardSizes.gzipBytes;
          totalBrotli += emptyShardSizes.brotliBytes;
        } else {
          const shardPayload = UpcShardFile.parse({ format: 1, release, items });
          const buf = Buffer.from(canonicalBundleJson(shardPayload), 'utf8');
          const sizes = measureBundleSizes(buf);
          writes.push(writeFile(path.join(releaseDir, `${sKey}.json`), buf));
          itemCounts.push(count);
          rawSizes.push(sizes.rawBytes);
          gzipSizes.push(sizes.gzipBytes);
          brotliSizes.push(sizes.brotliBytes);
          totalRaw += sizes.rawBytes;
          totalGzip += sizes.gzipBytes;
          totalBrotli += sizes.brotliBytes;
        }
      }
      await Promise.all(writes);
    }
  };

  const upcRoot = path.join(outDir, 'upc');
  if (options.alreadyStaged) {
    await writeAllShardsToDir(upcRoot);
  } else {
    const existingManifestPath = path.join(outDir, 'manifest.json');
    if (existsSync(existingManifestPath)) {
      try {
        const parsed = CatalogManifest.safeParse(
          JSON.parse(await readFile(existingManifestPath, 'utf8')),
        );
        if (!parsed.success || parsed.data.upc.release !== release) {
          await rm(existingManifestPath, { force: true });
        }
      } catch {
        await rm(existingManifestPath, { force: true });
      }
    }
    await withStagedOutputDir(upcRoot, writeAllShardsToDir);
  }

  return {
    inputBrandedRows,
    uniqueGtins,
    keptItems,
    rescuedFromOlderRow,
    shardCount: UPC_SHARD_COUNT,
    dropped,
    gtinNormalization: {
      upc_e_preferred: keptUpcEPreferred,
      ean_8: keptEan8,
      recovered_gtin_11: keptRecovered11,
      recovered_gtin_11_shadowed: recoveredGtin11Shadowed,
      inputRows: {
        upc_e_preferred: inputUpcEPreferredRows,
        ean_8: inputEan8Rows,
        recovered_gtin_11: inputRecovered11Rows,
      },
    },
    shippedHouseholdUnitMappings,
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
  options: {
    outDir?: string;
    reportsDir?: string;
    cacheDir?: string;
    alreadyStaged?: boolean;
    updateManifest?: boolean;
  } = {},
): Promise<{ release: string; shardCount: number; keptItems: number }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;
  const previousSource = await readManifestSourceIfPresent(outDir);

  const {
    path: zipPath,
    source,
    config,
  } = await ensureCachedSource('usda-branded', {
    ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
  });

  const release = config.usdaRelease;
  const res = await buildUpcShardsFromZip(zipPath, release, outDir, {
    ...(options.alreadyStaged !== undefined ? { alreadyStaged: options.alreadyStaged } : {}),
  });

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
    rescuedFromOlderRow: res.rescuedFromOlderRow,
    shardCount: res.shardCount,
    gtinNormalization: res.gtinNormalization,
    shippedHouseholdUnitMappings: res.shippedHouseholdUnitMappings,
    energyFallbacks: res.energyFallbacks,
    dropped: res.dropped,
    totals: res.totals,
    shardDistribution: res.shardStats,
  });

  if (options.updateManifest !== false) {
    await refreshStandaloneManifest({
      outDir,
      reportsDir,
      preferredSource: previousSource,
      scriptName: 'upc',
    });
  }

  return { release, shardCount: res.shardCount, keptItems: res.keptItems };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildUpc();
  console.log(
    `[data:upc] wrote ${res.shardCount} shards for release ${res.release} (${res.keptItems} items)`,
  );
}
