/**
 * `data:upc` — builds `/data/upc/<release>/<ddd>.json` (1,000 static shards) from the pinned
 * USDA Branded Foods CSV archive (ARCHITECTURE §11.1, §11.3; ADR-0006 §3).
 *
 * Stream-parses `branded_food.csv` (~960 MB), `food.csv` (~378 MB) and `food_nutrient.csv`
 * (~1.5 GB) in three linear passes without loading any file into memory:
 * 1. `branded_food.csv`: assert expected header columns, normalize USDA-import GTIN-14
 *    (`normalizeUsdaBrandedGtin`: prefers UPC-E on 0/1-prefixed 8-digit codes, recovers 11-digit
 *    UPC-A missing check digits at lower priority than exact GTINs, drops restricted-circulation
 *    codes) and keep only the latest record per GTIN by `(available_date, fdcId)`.
 * 2. `food.csv`: assert expected header columns and attach formatted descriptions to winning `fdcId`s.
 * 3. `food_nutrient.csv`: assert expected header columns and collect only the 17 mapped nutrients
 *    for winning `fdcId`s, dropping missing-energy and physically implausible records.
 *
 * Note: the ±25% macro-energy agreement check is intentionally NOT applied here (§11.3);
 * the client runs it and displays a "Check the label" badge. Hard physical ceilings (902 kcal,
 * 100 g single gram nutrient, 105 g macro sum, 40,000 mg sodium per 100 g; ×1.5 per 100 ml) ARE
 * enforced here (`dropped.implausible`).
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

const JUNK_HOUSEHOLD_RE = /^(?:amount per serving|none|n\/a|null|undefined|-+)$/i;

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
          // Preserve uppercase accented entity if written e.g. `&Eacute;` or `&Ntilde;`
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
  return casedCount >= 2;
}

function looksLikeNumericOrPerToken(token: string | undefined): boolean {
  if (token === undefined) return false;
  return /\d[)\]]*$/.test(token) || token === 'per' || token === '/';
}

/**
 * Deterministic formatting for USDA Branded names, brand strings and household serving labels (§11.3):
 * - Decodes HTML entities and NFC-normalizes.
 * - Preserves mixed-case strings as written (including all-caps tokens of ≤ 3 letters).
 * - Title-cases ALL-CAPS source strings while handling acronyms, units (`l` included), `"Grade A"`,
 *   apostrophes (`"1's"`, `"Kellogg's"`), `&`-joined initials (`"A&W"`, `"M&M's"`, `"H&M"`), and
 *   `"Mc"` names (`"McDougall's"` without altering `"Macaroni"` or `"Mackerel"`).
 */
export function formatBrandedText(
  raw: string,
  maxLen: number,
  options?: { forceTitleCase?: boolean; skipDecode?: boolean },
): string {
  const decoded = options?.skipDecode ? raw.normalize('NFC') : decodeHtmlEntities(raw);
  const cleaned = decoded.replace(/\s+/g, ' ').trim();
  if (cleaned === '') return '';

  let result = cleaned;
  const shouldTitleCase = options?.forceTitleCase ?? isAllCaps(cleaned);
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
              const isPeriodAbbrev = spaceToken.startsWith(`${prefix}${word}.`);
              const isAmpJoined = prevToken === '&' || nextToken === '&' || prefix === '&';
              if (!isPeriodAbbrev && !isAmpJoined) {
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

/**
 * Returns `true` for GS1 restricted-circulation / coupon prefixes that collide across retailers:
 * - UPC-A number systems `2`, `4`, and `5` (`002...`, `004...`, `005...` in GTIN-14);
 * - GTIN-13 prefixes `20`–`29` (`020...`–`029...` in GTIN-14).
 */
export function isRestrictedCirculationGtin14(gtin14: string): boolean {
  return /^(?:00[245]|02[0-9])/.test(gtin14);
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
      readonly reason: 'invalid_gtin' | 'restricted_circulation';
    };

/**
 * USDA Branded import-only GTIN normalizer (Issues #4, #7, and restricted-circulation nit):
 * - Strips non-digits and rejects empty or all-zero strings.
 * - 8-digit codes starting with `0` or `1` that are valid UPC-E expand to UPC-A → GTIN-14
 *   (`eightDigit: 'upc_e_preferred'`); other valid 8-digit codes pad as EAN-8 (`eightDigit: 'ean_8'`).
 * - 11-digit codes are treated as UPC-A missing their trailing check digit (`kind: 'recovered_11'`).
 * - 12-, 13-, and 14-digit codes validate their GS1 check digit (`kind: 'exact'`).
 * - Drops restricted-circulation prefixes (`reason: 'restricted_circulation'`).
 *
 * Interactive scanner and manual user entry continue to use strict `normalizeGtin` in `@castiron/core`.
 */
export function normalizeUsdaBrandedGtin(rawCode: string): UsdaBrandedGtinResult {
  const digits = rawCode.replace(/\D+/g, '');
  if (digits.length === 0 || /^0+$/.test(digits)) {
    return { ok: false, reason: 'invalid_gtin' };
  }

  if (digits.length === 8) {
    if (digits[0] === '0' || digits[0] === '1') {
      const upcA = expandUpcE(digits);
      if (upcA !== null) {
        const gtin14 = upcA.padStart(14, '0');
        if (isRestrictedCirculationGtin14(gtin14)) {
          return { ok: false, reason: 'restricted_circulation' };
        }
        return { ok: true, gtin14, kind: 'exact', eightDigit: 'upc_e_preferred' };
      }
    }
    if (isValidGtinCheckDigit(digits)) {
      const gtin14 = digits.padStart(14, '0');
      if (isRestrictedCirculationGtin14(gtin14)) {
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
    if (isRestrictedCirculationGtin14(gtin14)) {
      return { ok: false, reason: 'restricted_circulation' };
    }
    return { ok: true, gtin14, kind: 'recovered_11', eightDigit: null };
  }

  if (digits.length === 12 || digits.length === 13 || digits.length === 14) {
    if (!isValidGtinCheckDigit(digits)) {
      return { ok: false, reason: 'invalid_gtin' };
    }
    const gtin14 = digits.padStart(14, '0');
    if (isRestrictedCirculationGtin14(gtin14)) {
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

interface WinningBrandedCandidate {
  readonly gtin14: string;
  readonly fdcId: number;
  readonly availableDate: string;
  readonly isRecovered11: boolean;
  readonly eightDigit: 'upc_e_preferred' | 'ean_8' | null;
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
): Promise<{
  inputBrandedRows: number;
  uniqueGtins: number;
  keptItems: number;
  shardCount: number;
  dropped: Record<string, number>;
  gtinNormalization: UpcGtinNormalizationStats;
  householdUnitMappings: Record<MappedHouseholdUnitKey, number>;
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

  const householdUnitMappings: Record<MappedHouseholdUnitKey, number> = {
    ONZ: 0,
    OZA: 0,
    GRM: 0,
    MLT: 0,
    GR: 0,
  };

  // Pass 1: stream `branded_food.csv` and keep latest `(available_date, fdcId)` per GTIN-14,
  // with exact GTINs always taking precedence over recovered 11-digit GTINs regardless of date.
  const winnerByGtin = new Map<string, WinningBrandedCandidate>();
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
      const prev = winnerByGtin.get(gtin14);
      if (prev !== undefined) {
        if (!prev.isRecovered11 && isRecovered11) {
          recoveredGtin11Shadowed++;
          continue;
        }
        if (prev.isRecovered11 && !isRecovered11) {
          recoveredGtin11Shadowed++;
        } else {
          const isNewer =
            availableDate > prev.availableDate ||
            (availableDate === prev.availableDate && fdcId > prev.fdcId);
          if (!isNewer) {
            dropped.duplicate_gtin_older++;
            continue;
          }
          dropped.duplicate_gtin_older++;
        }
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

      const household = cleanHouseholdServing(row[9] ?? '', householdUnitMappings);
      const discontinued = (row[16] ?? '').trim() !== '';

      winnerByGtin.set(gtin14, {
        gtin14,
        fdcId,
        availableDate,
        isRecovered11,
        eightDigit,
        brand,
        servingSize,
        servingUnit,
        household,
        discontinued,
        name: '',
        rawNutrients: new Map(),
      });
    }
    if (!headerChecked) {
      throw new Error('Empty CSV file: branded_food.csv');
    }
  }

  // Re-count mapped household units specifically on winning candidates (or keep clean counts)
  // Actually let's count mapped household units across winning items below or re-run cleanHouseholdServing?
  // Wait: `household` was already computed on winning candidates, and we can also record raw-winner unit mappings!
  // Even simpler: pass `householdUnitMappings` during Pass 1 or on winning rows. Wait: in Pass 1 some rows get replaced later,
  // so counting on winning candidates (or keeping `rawHousehold`? No, storing `rawHousehold` on 430k winners is tiny, ~6 MB, OR counting in Pass 1!).
  // Wait: counting on Pass 1 raw rows matches `B2-review.md` line 120 ("ONZ in 266,167 rows, OZA in 95,878"), so let's count in Pass 1!
  // Let's re-check: above we didn't pass `householdUnitMappings` into `cleanHouseholdServing` yet — let's pass `householdUnitMappings` right there!

  // Index winning candidates by fdcId for O(1) lookup during Pass 2 and Pass 3.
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
      const formattedName = formatBrandedText(row[2] ?? '', NAME_MAX);
      for (const t of targets) {
        t.name = formattedName;
      }
    }
    if (!headerChecked) {
      throw new Error('Empty CSV file: food.csv');
    }
  }

  // Pass 3: stream `food_nutrient.csv` for mapped nutrients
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
        t.rawNutrients.set(canonicalId, val);
      }
    }
    if (!headerChecked) {
      throw new Error('Empty CSV file: food_nutrient.csv');
    }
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

  let keptItems = 0;
  let keptUpcEPreferred = 0;
  let keptEan8 = 0;
  let keptRecovered11 = 0;

  for (const cand of winnerByGtin.values()) {
    if (cand.name === '') {
      dropped.empty_name++;
      continue;
    }
    const basis: CatalogBasisUnit = cand.servingUnit === 'ml' ? 'ml' : 'g';
    const resolved = resolveUsdaNutrients(cand.rawNutrients, { basis });
    if (!resolved.ok) {
      dropped[resolved.reason]++;
      continue;
    }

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
      if (cand.eightDigit === 'upc_e_preferred') keptUpcEPreferred++;
      else if (cand.eightDigit === 'ean_8') keptEan8++;
      if (cand.isRecovered11) keptRecovered11++;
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

  // If standalone `data:upc` is switching releases on a live `outDir`, remove any stale manifest
  // that pointed at a different release before swapping `upc/`.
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

  // Stage all 1,000 shards into a sibling directory before swapping `<outDir>/upc`
  const upcRoot = path.join(outDir, 'upc');
  await withStagedOutputDir(upcRoot, async (stagingUpcRoot) => {
    const releaseDir = path.join(stagingUpcRoot, release);
    await mkdir(releaseDir, { recursive: true });

    for (let i = 0; i < UPC_SHARD_COUNT; i++) {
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
  });

  return {
    inputBrandedRows,
    uniqueGtins,
    keptItems,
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
    householdUnitMappings,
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
    gtinNormalization: res.gtinNormalization,
    householdUnitMappings: res.householdUnitMappings,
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
