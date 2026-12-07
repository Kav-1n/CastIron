/**
 * Barcode scan and manual-entry helpers (B5b-1): which scanner symbologies we accept, how a scanned or typed
 * code becomes a canonical GTIN-14, which codes are never shared across databases (store-assigned and
 * non-product codes), and when a looked-up label looks wrong. Pure; built on `gtin.ts` and `validate.ts`.
 */
import type { NutrientBasis } from '../schema/common.ts';
import {
  computeGtinCheckDigit,
  normalizeGtin,
  restrictedCirculationClass,
  type BarcodeFormat,
} from './gtin.ts';
import { foodLabelPlausibility } from './validate.ts';

/** The symbologies the scanner asks the decoder for (zxing-wasm names). */
export const SCAN_FORMATS = ['EAN13', 'UPCA', 'UPCE', 'EAN8', 'ITF14'] as const;
export type ScanFormat = (typeof SCAN_FORMATS)[number];

const FORMAT_BY_NAME: Readonly<Record<string, BarcodeFormat>> = {
  EAN13: 'ean_13',
  UPCA: 'upc_a',
  UPCE: 'upc_e',
  EAN8: 'ean_8',
  ITF14: 'gtin_14',
  // ZXing-C++ reports an ITF-14 symbol as plain ITF; only a 14-digit payload is a GTIN-14 (checked by the caller).
  ITF: 'gtin_14',
};

/**
 * The GTIN format of a decoder symbology name, or null for a symbology we don't accept (QR, Code 128, …). Hyphens,
 * spaces and case are ignored, so `EAN-13`, `EAN13` and `ean 13` all map to `ean_13`.
 */
export function barcodeFormatOf(symbology: string): BarcodeFormat | null {
  const key = symbology.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return FORMAT_BY_NAME[key] ?? null;
}

/** The GTIN-14 of a decoded barcode (`text` as the decoder read it), or null for an unsupported or invalid code. */
export function gtinFromScan(text: string, symbology: string): string | null {
  const format = barcodeFormatOf(symbology);
  if (format === null) return null;
  // zxing-wasm reports a UPC-E symbol as the 13-digit EAN form of its UPC-A expansion (`0` + 12 digits), not as the
  // 8 printed digits. That text is already a full GTIN; only an 8-digit UPC-E text needs the zero-suppression rule.
  if (format === 'upc_e' && text.replace(NON_DIGITS_RE, '').length === 13) {
    return normalizeGtin(text, 'ean_13');
  }
  return normalizeGtin(text, format);
}

export type ManualBarcodeProblem = 'empty' | 'length' | 'checkDigit';

export type ManualBarcodeResult =
  | { readonly ok: true; readonly gtin14: string; readonly format: BarcodeFormat }
  | { readonly ok: false; readonly problem: ManualBarcodeProblem };

const NON_DIGITS_RE = /\D+/g;
const ALL_ZEROS_RE = /^0+$/;

/**
 * Turns the digits a person typed under a barcode into a GTIN-14. Non-digits are stripped; an empty or all-zero entry
 * is `empty`. Eight digits are tried as UPC-E first (a US package's short code), then as EAN-8. Eleven digits are a
 * UPC-A whose check digit was left off, so it is worked out. 12, 13 and 14 digits must carry a valid check digit.
 */
export function gtinFromManualEntry(input: string): ManualBarcodeResult {
  const digits = input.replace(NON_DIGITS_RE, '');
  if (digits === '' || ALL_ZEROS_RE.test(digits)) return { ok: false, problem: 'empty' };
  switch (digits.length) {
    case 8: {
      const asUpcE = normalizeGtin(digits, 'upc_e');
      if (asUpcE !== null) return { ok: true, gtin14: asUpcE, format: 'upc_e' };
      const asEan8 = normalizeGtin(digits, 'ean_8');
      return asEan8 === null
        ? { ok: false, problem: 'checkDigit' }
        : { ok: true, gtin14: asEan8, format: 'ean_8' };
    }
    case 11: {
      const check = computeGtinCheckDigit(digits);
      return check === null
        ? { ok: false, problem: 'length' }
        : { ok: true, gtin14: `00${digits}${String(check)}`, format: 'upc_a' };
    }
    case 12:
    case 13:
    case 14: {
      const format: BarcodeFormat =
        digits.length === 12 ? 'upc_a' : digits.length === 13 ? 'ean_13' : 'gtin_14';
      const gtin14 = normalizeGtin(digits, format);
      return gtin14 === null
        ? { ok: false, problem: 'checkDigit' }
        : { ok: true, gtin14, format };
    }
    default:
      return { ok: false, problem: 'length' };
  }
}

/**
 * - `storeItem`: a store-assigned code (restricted circulation within a company, or an EAN-8 RCN-8 `0…`/`2…`): the
 *   same code means different products in different shops.
 * - `variableMeasure`: a random-weight code (prefix 02, 2x): the code carries a price or weight.
 * - `notProduct`: a coupon, receipt or book-range code.
 */
export type ScanCodeClass = 'storeItem' | 'variableMeasure' | 'notProduct';

/**
 * Which codes no shared database can know. `format` is the symbology the code was read in: an EAN-8 beginning
 * `0000000`/`0000002` (GS1 RCN-8) is store-assigned, but the same digits as a UPC-E expansion are not, so the
 * class is never inferred from `gtin14` alone. Other cases build on `restrictedCirculationClass`.
 */
export function scanCodeClass(gtin14: string, format?: BarcodeFormat): ScanCodeClass | null {
  if (format === 'ean_8' && /^000000[02]/.test(gtin14)) return 'storeItem';
  switch (restrictedCirculationClass(gtin14)) {
    case 'restricted_regional':
      return 'variableMeasure';
    case 'restricted_company':
      return 'storeItem';
    case 'reserved':
      return 'notProduct';
    case null:
      break;
  }
  if (/^09[89]/.test(gtin14)) return 'notProduct';
  return null;
}

/** Most energy a food holds per 100 g (pure fat is about 900 kcal); above it a label is almost certainly a typo. */
export const MAX_KCAL_PER_100_G = 950;
/** The same limit per 100 ml (950 kcal per 100 g at the densest plausible 1.5 g/ml). */
export const MAX_KCAL_PER_100_ML = 1425;

/**
 * Whether a looked-up food's numbers should be double-checked against its package: macros that don't add up to the
 * energy (`foodLabelPlausibility`), or more energy than 100 g (950 kcal) or 100 ml (1425 kcal) can hold.
 */
export function shouldCheckLabel(basis: NutrientBasis): boolean {
  if (foodLabelPlausibility(basis)?.checkLabel === true) return true;
  const energy = basis.nutrients['energyKcal'];
  if (energy === undefined || !(basis.amount > 0) || basis.unit === 'serving') return false;
  const per100 = (energy * 100) / basis.amount;
  return per100 > (basis.unit === 'ml' ? MAX_KCAL_PER_100_ML : MAX_KCAL_PER_100_G);
}
