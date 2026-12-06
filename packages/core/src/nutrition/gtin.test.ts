import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  BARCODE_FORMATS,
  GTIN14_RE,
  RESTRICTED_CIRCULATION_CLASSES,
  UPC_SHARD_COUNT,
  computeGtinCheckDigit,
  expandUpcE,
  isValidGtinCheckDigit,
  normalizeGtin,
  restrictedCirculationClass,
  shardKey,
} from './index.ts';

describe('computeGtinCheckDigit and isValidGtinCheckDigit', () => {
  it('computes standard GS1 check digits across GTIN lengths', () => {
    // UPC-A: 036000291452 (Campbell's / classic GS1 vector)
    expect(computeGtinCheckDigit('03600029145')).toBe(2);
    expect(isValidGtinCheckDigit('036000291452')).toBe(true);
    expect(isValidGtinCheckDigit('036000291453')).toBe(false);

    // EAN-13: 4006381333931 (Stabilo Boss)
    expect(computeGtinCheckDigit('400638133393')).toBe(1);
    expect(isValidGtinCheckDigit('4006381333931')).toBe(true);

    // EAN-8: 96385074
    expect(computeGtinCheckDigit('9638507')).toBe(4);
    expect(isValidGtinCheckDigit('96385074')).toBe(true);

    // GTIN-14: 00027000612323 (Wesson oil from USDA Branded)
    expect(computeGtinCheckDigit('0002700061232')).toBe(3);
    expect(isValidGtinCheckDigit('00027000612323')).toBe(true);
  });

  it('rejects empty, non-digit, single-digit and all-zero strings', () => {
    expect(computeGtinCheckDigit('')).toBeNull();
    expect(computeGtinCheckDigit('123a5')).toBeNull();
    expect(isValidGtinCheckDigit('')).toBe(false);
    expect(isValidGtinCheckDigit('0')).toBe(false);
    expect(isValidGtinCheckDigit('00000000')).toBe(false);
    expect(isValidGtinCheckDigit('000000000000')).toBe(false);
    expect(isValidGtinCheckDigit('00000000000000')).toBe(false);
    expect(isValidGtinCheckDigit('03600029145X')).toBe(false);
  });
});

describe('expandUpcE', () => {
  it.each([
    // d6 = 0: S + d1d2 + 0 + 0000 + d3d4d5 + C
    ['01234505', '012000003455'],
    // d6 = 1: S + d1d2 + 1 + 0000 + d3d4d5 + C
    ['04252614', '042100005264'],
    // d6 = 2: S + d1d2 + 2 + 0000 + d3d4d5 + C
    ['01234523', '012200003453'],
    // d6 = 3: S + d1d2d3 + 00000 + d4d5 + C
    ['01234531', '012300000451'],
    // d6 = 4: S + d1d2d3d4 + 00000 + d5 + C
    ['01234543', '012340000053'],
    // d6 = 5..9: S + d1d2d3d4d5 + 0000 + d6 + C
    ['01234558', '012345000058'],
    ['01234596', '012345000096'],
    // Number system 1
    ['11234555', '112345000055'],
  ])('expands %s to %s', (upcE, expectedUpcA) => {
    expect(expandUpcE(upcE)).toBe(expectedUpcA);
  });

  it('rejects invalid number systems, wrong lengths, non-digits and bad check digits', () => {
    expect(expandUpcE('24252618')).toBeNull(); // S = 2 invalid for UPC-E
    expect(expandUpcE('04252615')).toBeNull(); // wrong check digit
    expect(expandUpcE('425261')).toBeNull(); // 6 digits (no check digit)
    expect(expandUpcE('0425261')).toBeNull(); // 7 digits
    expect(expandUpcE('00000000')).toBeNull(); // all zeros
    expect(expandUpcE('0425261a')).toBeNull(); // non-digit
  });
});

describe('[FD-3] normalizeGtin', () => {
  it('normalizes UPC-A, EAN-13, EAN-8, UPC-E and GTIN-14 to 14 digits', () => {
    expect(BARCODE_FORMATS).toEqual(['ean_13', 'upc_a', 'upc_e', 'ean_8', 'gtin_14']);
    expect(normalizeGtin('036000291452', 'upc_a')).toBe('00036000291452');
    expect(normalizeGtin('4006381333931', 'ean_13')).toBe('04006381333931');
    expect(normalizeGtin('96385074', 'ean_8')).toBe('00000096385074');
    expect(normalizeGtin('04252614', 'upc_e')).toBe('00042100005264');
    expect(normalizeGtin('00027000612323', 'gtin_14')).toBe('00027000612323');
  });

  it('strips formatting hyphens and spaces (keeps digits only)', () => {
    expect(normalizeGtin('0-41190-06938-5')).toBe('00041190069385');
    expect(normalizeGtin(' 4 006381 333931 ')).toBe('04006381333931');
  });

  it('tries 8-digit codes without format as EAN-8 first, then UPC-E', () => {
    // Valid EAN-8 (starts with 9, cannot be UPC-E)
    expect(normalizeGtin('96385074')).toBe('00000096385074');

    // Valid UPC-E whose EAN-8 check digit is 0 != 4: falls through to UPC-E expansion
    expect(normalizeGtin('04252614')).toBe('00042100005264');

    // Ambiguous 8-digit code valid as BOTH EAN-8 and UPC-E:
    // Payload '0123456' -> EAN-8 sum = 0*3+1*1+2*3+3*1+4*3+5*1+6*3 = 45 -> check = 5.
    // UPC-E '01234565' -> expands to '012345000065' -> sum = 0*3+1*1+2*3+3*1+4*3+5*1+6*1 = 33 -> check = 7 != 5.
    // Construct one where both checks match: d1..d5='00100', d6='5' ->
    // EAN-8 payload '0001005' -> sum = 0+0+0+1*1+0+0+5*3 = 16 -> check = 4 ('00010054').
    // UPC-E '00010054' -> expands to '000100000054' -> sum = 0+0+0+1*1+0+0+0+0+0+0+5*1 = 6 -> check = 4!
    expect(normalizeGtin('00010054')).toBe('00000000010054'); // EAN-8 wins when format omitted
    expect(normalizeGtin('00010054', 'ean_8')).toBe('00000000010054');
    expect(normalizeGtin('00010054', 'upc_e')).toBe('00000100000054');
  });

  it('returns null when explicit format does not match length or check digit', () => {
    expect(normalizeGtin('036000291452', 'ean_13')).toBeNull();
    expect(normalizeGtin('4006381333931', 'upc_a')).toBeNull();
    expect(normalizeGtin('036000291452', 'gtin_14')).toBeNull();
    expect(normalizeGtin('036000291452', 'ean_8')).toBeNull();
    expect(normalizeGtin('036000291452', 'upc_e')).toBeNull();
    expect(normalizeGtin('96385074', 'upc_e')).toBeNull();
  });

  it('returns null for invalid lengths, bad check digits, empty strings and all-zero codes', () => {
    expect(normalizeGtin('')).toBeNull();
    expect(normalizeGtin('not-a-barcode')).toBeNull();
    expect(normalizeGtin('1234567')).toBeNull();
    expect(normalizeGtin('41190069385')).toBeNull(); // 11 digits
    expect(normalizeGtin('123456789012345')).toBeNull(); // 15 digits
    expect(normalizeGtin('036000291459')).toBeNull(); // bad check digit
    expect(normalizeGtin('000000000000')).toBeNull();
    expect(normalizeGtin('00000000000000')).toBeNull();
  });

  it('produces valid GTIN-14s that are idempotent under re-normalization', () => {
    const payloadArb = fc.stringMatching(/^[0-9]{13}$/).filter((s) => !/^0+$/.test(s));
    fc.assert(
      fc.property(payloadArb, (payload) => {
        const check = computeGtinCheckDigit(payload);
        expect(check).not.toBeNull();
        const gtin14 = `${payload}${String(check)}`;
        expect(GTIN14_RE.test(gtin14)).toBe(true);
        expect(normalizeGtin(gtin14)).toBe(gtin14);
        expect(normalizeGtin(gtin14, 'gtin_14')).toBe(gtin14);
        // Corrupting the check digit must fail
        const wrongCheck = ((check ?? 0) + 1) % 10;
        expect(normalizeGtin(`${payload}${String(wrongCheck)}`)).toBeNull();
      }),
    );
  });
});

describe('shardKey', () => {
  it('exposes UPC_SHARD_COUNT = 1000 and extracts the 3 digits immediately before the check digit', () => {
    expect(UPC_SHARD_COUNT).toBe(1000);
    expect(shardKey('00027000612323')).toBe('232');
    expect(shardKey('00036000291452')).toBe('145');
    expect(shardKey('00000096385074')).toBe('507');
  });

  it('throws RangeError if given anything other than a 14-digit string', () => {
    expect(() => shardKey('036000291452')).toThrow(RangeError);
    expect(() => shardKey('0002700061232a')).toThrow(RangeError);
    expect(() => shardKey('')).toThrow(RangeError);
  });
});

describe('restrictedCirculationClass', () => {
  it('classifies GS1 restricted-circulation and GS1 US reserved GTIN-14 prefixes accurately', () => {
    expect(RESTRICTED_CIRCULATION_CLASSES).toEqual([
      'restricted_regional',
      'restricted_company',
      'reserved',
    ]);

    // 002... (UPC-A NS 2 = GS1 020-029) and 020...-029... (GTIN-13 20-29 = GS1 200-299)
    expect(restrictedCirculationClass('00201234567899')).toBe('restricted_regional');
    expect(restrictedCirculationClass('02012345678903')).toBe('restricted_regional');
    expect(restrictedCirculationClass('02912345678906')).toBe('restricted_regional');

    // 004... (UPC-A NS 4 = GS1 040-049)
    expect(restrictedCirculationClass('00401234567893')).toBe('restricted_company');

    // 005... (UPC-A NS 5 = GS1 050-059)
    expect(restrictedCirculationClass('00501234567890')).toBe('reserved');

    // Standard globally unique GTINs (including NS 0, 1, 3, 6-9, EAN-8 padded 000000..., EAN-13)
    expect(restrictedCirculationClass('00036000291452')).toBeNull();
    expect(restrictedCirculationClass('00123450000550')).toBeNull();
    expect(restrictedCirculationClass('00301234567896')).toBeNull();
    expect(restrictedCirculationClass('00000096385074')).toBeNull();
    expect(restrictedCirculationClass('04006381333931')).toBeNull();
  });

  it('throws RangeError if given anything other than a 14-digit string', () => {
    expect(() => restrictedCirculationClass('201234567899')).toThrow(RangeError);
    expect(() => restrictedCirculationClass('')).toThrow(RangeError);
  });
});
