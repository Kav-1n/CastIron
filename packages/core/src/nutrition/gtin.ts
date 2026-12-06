/**
 * GTIN / UPC / EAN barcode normalization, check-digit validation and shard routing
 * (ARCHITECTURE §11.3, ADR-0006 §3).
 *
 * Supported input symbologies:
 * - `ean_8`   (8 digits)
 * - `upc_e`   (8 digits: number system `0` or `1`, 6 zero-suppressed digits, check digit)
 * - `upc_a`   (12 digits)
 * - `ean_13`  (13 digits)
 * - `gtin_14` (14 digits)
 *
 * Every valid code normalizes to a canonical 14-digit GTIN-14 string. When `format` is omitted
 * (manual entry or USDA CSV import), an 8-digit code is tried as EAN-8 first and then as UPC-E
 * (§11.3). All-zero codes are rejected.
 */

export const BARCODE_FORMATS = ['ean_13', 'upc_a', 'upc_e', 'ean_8', 'gtin_14'] as const;
export type BarcodeFormat = (typeof BARCODE_FORMATS)[number];

/** Matches a canonical 14-digit GTIN-14 string. */
export const GTIN14_RE = /^\d{14}$/;

const DIGITS_ONLY_RE = /^\d+$/;
const NON_DIGITS_RE = /\D+/g;
const ALL_ZEROS_RE = /^0+$/;

/**
 * Computes the GS1 Modulo-10 check digit (0–9) for `payloadDigits` (a string of digits without
 * the trailing check digit). Returns `null` if `payloadDigits` is empty or contains non-digits.
 *
 * Per GS1 General Specifications §7.9.1, positions count from the right of `payloadDigits`
 * alternating weights `3, 1, 3, 1, …`.
 */
export function computeGtinCheckDigit(payloadDigits: string): number | null {
  if (payloadDigits.length === 0 || !DIGITS_ONLY_RE.test(payloadDigits)) return null;
  let sum = 0;
  for (let i = payloadDigits.length - 1, posFromRight = 0; i >= 0; i--, posFromRight++) {
    const digit = payloadDigits.charCodeAt(i) - 48;
    const weight = posFromRight % 2 === 0 ? 3 : 1;
    sum += digit * weight;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Returns `true` when `digits` is a non-zero numeric string of at least 2 digits whose final
 * digit matches its GS1 Modulo-10 check digit.
 */
export function isValidGtinCheckDigit(digits: string): boolean {
  if (digits.length < 2 || !DIGITS_ONLY_RE.test(digits) || ALL_ZEROS_RE.test(digits)) {
    return false;
  }
  const expected = computeGtinCheckDigit(digits.slice(0, -1));
  const actual = digits.charCodeAt(digits.length - 1) - 48;
  return expected === actual;
}

/**
 * Expands an 8-digit zero-suppressed UPC-E string (`S d1 d2 d3 d4 d5 d6 C`, with number system
 * `S` ∈ `{'0', '1'}`) to its 12-digit UPC-A string per GS1 General Specifications §5.2.2.4.1 and
 * validates the check digit `C`. Returns `null` if invalid.
 */
export function expandUpcE(upcE: string): string | null {
  if (upcE.length !== 8 || !DIGITS_ONLY_RE.test(upcE)) return null;
  const ns = upcE[0] ?? '';
  if (ns !== '0' && ns !== '1') return null;

  const d1 = upcE[1] ?? '';
  const d2 = upcE[2] ?? '';
  const d3 = upcE[3] ?? '';
  const d4 = upcE[4] ?? '';
  const d5 = upcE[5] ?? '';
  const d6 = upcE[6] ?? '';
  const check = upcE[7] ?? '';

  let upcA: string;
  switch (d6) {
    case '0':
    case '1':
    case '2':
      upcA = `${ns}${d1}${d2}${d6}0000${d3}${d4}${d5}${check}`;
      break;
    case '3':
      upcA = `${ns}${d1}${d2}${d3}00000${d4}${d5}${check}`;
      break;
    case '4':
      upcA = `${ns}${d1}${d2}${d3}${d4}00000${d5}${check}`;
      break;
    default:
      // d6 is '5'..'9'
      upcA = `${ns}${d1}${d2}${d3}${d4}${d5}0000${d6}${check}`;
      break;
  }

  return isValidGtinCheckDigit(upcA) ? upcA : null;
}

function padAndValidate(digits: string): string | null {
  if (!isValidGtinCheckDigit(digits)) return null;
  return digits.padStart(14, '0');
}

/**
 * Normalizes `code` to a validated 14-digit GTIN-14 string, or returns `null` if invalid (§11.3):
 * - Strips non-digit characters (such as spaces or hyphens).
 * - Expands UPC-E to UPC-A.
 * - Left-pads EAN-8, UPC-A and EAN-13 with zeros to 14 digits.
 * - Validates the GS1 check digit and rejects all-zero codes.
 * - Without `format`, an 8-digit code is tried as EAN-8 first, then as UPC-E.
 */
export function normalizeGtin(code: string, format?: BarcodeFormat): string | null {
  const digits = code.replace(NON_DIGITS_RE, '');
  if (digits.length === 0) return null;

  if (format !== undefined) {
    switch (format) {
      case 'upc_e': {
        if (digits.length !== 8) return null;
        const upcA = expandUpcE(digits);
        return upcA === null ? null : upcA.padStart(14, '0');
      }
      case 'ean_8':
        return digits.length === 8 ? padAndValidate(digits) : null;
      case 'upc_a':
        return digits.length === 12 ? padAndValidate(digits) : null;
      case 'ean_13':
        return digits.length === 13 ? padAndValidate(digits) : null;
      case 'gtin_14':
        return digits.length === 14 ? padAndValidate(digits) : null;
    }
  }

  switch (digits.length) {
    case 8: {
      const asEan8 = padAndValidate(digits);
      if (asEan8 !== null) return asEan8;
      const upcA = expandUpcE(digits);
      return upcA === null ? null : upcA.padStart(14, '0');
    }
    case 12:
    case 13:
    case 14:
      return padAndValidate(digits);
    default:
      return null;
  }
}

/** Number of static UPC shard files (`000`–`999`) addressed by `shardKey` (§11.3, §11.5). */
export const UPC_SHARD_COUNT = 1000;

/**
 * Returns the 3-digit static UPC shard key (`'000'`–`'999'`) for a canonical `gtin14`:
 * the three digits immediately preceding the check digit (`gtin14.slice(10, 13)`, §11.3).
 */
export function shardKey(gtin14: string): string {
  if (!GTIN14_RE.test(gtin14)) {
    throw new RangeError(`Expected a 14-digit GTIN-14 string, got "${gtin14}"`);
  }
  return gtin14.slice(10, 13);
}

export const RESTRICTED_CIRCULATION_CLASSES = [
  'restricted_regional',
  'restricted_company',
  'reserved',
] as const;
export type RestrictedCirculationClass = (typeof RESTRICTED_CIRCULATION_CLASSES)[number];

/**
 * Classifies a canonical 14-digit `gtin14` when its GS1 prefix falls in a restricted-circulation or
 * GS1 US reserved range (`https://www.gs1.org/standards/id-keys/company-prefix`), or returns `null`
 * for standard globally unique trade items:
 * - `'restricted_regional'`: `002…` (UPC-A number system 2 = GS1 prefixes `020`–`029`) and `020…`–`029…`
 *   (GTIN-13 prefixes `20`–`29` = GS1 prefixes `200`–`299`) — Restricted Circulation Numbers within a
 *   geographic region (variable-measure / random-weight store items in US retail).
 * - `'restricted_company'`: `004…` (UPC-A number system 4 = GS1 prefixes `040`–`049`) — Restricted
 *   Circulation Numbers within a company (in-store numbers).
 * - `'reserved'`: `005…` (UPC-A number system 5 = GS1 prefixes `050`–`059`) — GS1 US reserved for
 *   future use (historically coupons).
 */
export function restrictedCirculationClass(gtin14: string): RestrictedCirculationClass | null {
  if (!GTIN14_RE.test(gtin14)) {
    throw new RangeError(`Expected a 14-digit GTIN-14 string, got "${gtin14}"`);
  }
  if (gtin14.startsWith('002') || /^02[0-9]/.test(gtin14)) {
    return 'restricted_regional';
  }
  if (gtin14.startsWith('004')) {
    return 'restricted_company';
  }
  if (gtin14.startsWith('005')) {
    return 'reserved';
  }
  return null;
}
