/**
 * The barcode of a custom food (FD-5): what a person types or scans becomes a validated GTIN-14, or an error.
 *
 * Non-digits are dropped. 8 digits read as UPC-E first (the shape a scanner reports for small packs), then as EAN-8;
 * 11 digits are a UPC-A without its check digit, which is worked out; 12 to 14 digits must carry a correct GS1 check
 * digit. All zeros is never a barcode. The same normalisation core uses for scans, so a custom food's barcode finds
 * the same food a scan would.
 */
import { computeGtinCheckDigit, normalizeGtin } from '@castiron/core/nutrition';
import { FOOD_KEY_PREFIX } from '@castiron/core/schema';

export type BarcodeResult =
  { readonly ok: true; readonly gtin14: string | null } | { readonly ok: false };

const NON_DIGITS = /\D/gu;

/** Blank is fine (no barcode); anything else must normalise to a GTIN-14. */
export function parseBarcode(text: string): BarcodeResult {
  const digits = text.replace(NON_DIGITS, '');
  if (digits === '') return { ok: true, gtin14: null };
  if (/^0+$/u.test(digits)) return { ok: false };
  let gtin14: string | null = null;
  if (digits.length === 8) {
    gtin14 = normalizeGtin(digits, 'upc_e') ?? normalizeGtin(digits, 'ean_8');
  } else if (digits.length === 11) {
    const check = computeGtinCheckDigit(digits);
    gtin14 = check === null ? null : normalizeGtin(`${digits}${String(check)}`, 'upc_a');
  } else if (digits.length >= 12 && digits.length <= 14) {
    gtin14 = normalizeGtin(digits);
  }
  return gtin14 === null ? { ok: false } : { ok: true, gtin14 };
}

/** The barcode as a person reads it: the GTIN-14 without its padding zeros (EAN-13 and UPC-A keep their length). */
export function barcodeText(gtin14: string | null): string {
  if (gtin14 === null) return '';
  return gtin14.startsWith('0') ? gtin14.slice(gtin14.startsWith('00') ? 2 : 1) : gtin14;
}

/**
 * The GTIN-14 a barcode food's key carries: `upc:<gtin14>` (USDA Branded) and `off:<code>` (Open Food Facts, the code
 * as the product has it) read through core's `normalizeGtin`; an `off:` code that is not a valid GTIN, and every
 * other key (`usda:`, `custom:`, `recipe:`, `meal:`, or none), give null. Used to keep the barcode when a food is fixed.
 */
export function barcodeFromFoodKey(foodKey: string | null): string | null {
  if (foodKey === null) return null;
  for (const prefix of [FOOD_KEY_PREFIX.usdaBranded, FOOD_KEY_PREFIX.off]) {
    if (foodKey.startsWith(prefix)) return normalizeGtin(foodKey.slice(prefix.length));
  }
  return null;
}
