import { describe, expect, it } from 'vitest';
import {
  barcodeFormatOf,
  computeGtinCheckDigit,
  gtinFromManualEntry,
  gtinFromScan,
  normalizeGtin,
  scanCodeClass,
  shouldCheckLabel,
} from './index.ts';

describe('barcodeFormatOf', () => {
  it('maps every decoder symbology we ask for', () => {
    expect(barcodeFormatOf('EAN13')).toBe('ean_13');
    expect(barcodeFormatOf('UPCA')).toBe('upc_a');
    expect(barcodeFormatOf('UPCE')).toBe('upc_e');
    expect(barcodeFormatOf('EAN8')).toBe('ean_8');
    expect(barcodeFormatOf('ITF14')).toBe('gtin_14');
    expect(barcodeFormatOf('ITF')).toBe('gtin_14');
  });

  it('ignores hyphens, spaces and case', () => {
    expect(barcodeFormatOf('EAN-13')).toBe('ean_13');
    expect(barcodeFormatOf('upc-a')).toBe('upc_a');
    expect(barcodeFormatOf('UPC E')).toBe('upc_e');
  });

  it('rejects other symbologies', () => {
    expect(barcodeFormatOf('QRCode')).toBeNull();
    expect(barcodeFormatOf('Code128')).toBeNull();
    expect(barcodeFormatOf('')).toBeNull();
  });
});

describe('gtinFromScan', () => {
  it('normalizes each symbology to a GTIN-14', () => {
    expect(gtinFromScan('4006381333931', 'EAN13')).toBe('04006381333931');
    expect(gtinFromScan('036000291452', 'UPCA')).toBe('00036000291452');
    expect(gtinFromScan('96385074', 'EAN8')).toBe('00000096385074');
    expect(gtinFromScan('00027000612323', 'ITF14')).toBe('00027000612323');
    expect(gtinFromScan('00027000612323', 'ITF')).toBe('00027000612323');
    expect(gtinFromScan('07342646', 'UPCE')).toBe('00073420000066');
    // zxing-wasm reports UPC-E as the 13-digit EAN form of the UPC-A expansion.
    expect(gtinFromScan('0042100005264', 'UPCE')).toBe('00042100005264');
  });

  it('rejects a bad check digit, a wrong length and an unsupported symbology', () => {
    expect(gtinFromScan('4006381333932', 'EAN13')).toBeNull();
    expect(gtinFromScan('4006381333931', 'UPCA')).toBeNull();
    expect(gtinFromScan('4006381333931', 'QRCode')).toBeNull();
  });
});

describe('gtinFromManualEntry', () => {
  it('strips spaces and hyphens', () => {
    expect(gtinFromManualEntry(' 4006 3813-33931 ')).toEqual({
      ok: true,
      gtin14: '04006381333931',
      format: 'ean_13',
    });
  });

  it('accepts UPC-A (12), EAN-13 (13) and GTIN-14 (14) with a valid check digit', () => {
    expect(gtinFromManualEntry('036000291452')).toEqual({
      ok: true,
      gtin14: '00036000291452',
      format: 'upc_a',
    });
    expect(gtinFromManualEntry('00027000612323')).toEqual({
      ok: true,
      gtin14: '00027000612323',
      format: 'gtin_14',
    });
  });

  it('tries an 8-digit code as UPC-E first, then as EAN-8', () => {
    // 07342646 is valid as both; the UPC-E reading wins.
    expect(normalizeGtin('07342646', 'ean_8')).toBe('00000007342646');
    expect(gtinFromManualEntry('07342646')).toEqual({
      ok: true,
      gtin14: '00073420000066',
      format: 'upc_e',
    });
    expect(gtinFromManualEntry('96385074')).toEqual({
      ok: true,
      gtin14: '00000096385074',
      format: 'ean_8',
    });
  });

  it('recovers a UPC-A typed without its check digit (11 digits)', () => {
    expect(gtinFromManualEntry('07203671581')).toEqual({
      ok: true,
      gtin14: '00072036715814',
      format: 'upc_a',
    });
    expect(computeGtinCheckDigit('07203671581')).toBe(4);
  });

  it('rejects empty and all-zero entries', () => {
    expect(gtinFromManualEntry('')).toEqual({ ok: false, problem: 'empty' });
    expect(gtinFromManualEntry('  - ')).toEqual({ ok: false, problem: 'empty' });
    expect(gtinFromManualEntry('0000000000000')).toEqual({ ok: false, problem: 'empty' });
  });

  it('reports a wrong length and a wrong check digit', () => {
    expect(gtinFromManualEntry('12345')).toEqual({ ok: false, problem: 'length' });
    expect(gtinFromManualEntry('123456789012345')).toEqual({ ok: false, problem: 'length' });
    expect(gtinFromManualEntry('4006381333932')).toEqual({ ok: false, problem: 'checkDigit' });
    expect(gtinFromManualEntry('12345678')).toEqual({ ok: false, problem: 'checkDigit' });
  });
});

describe('scanCodeClass', () => {
  it('flags random-weight codes as variable measure', () => {
    expect(scanCodeClass('00212345000003')).toBe('variableMeasure');
    expect(scanCodeClass('02212345000003')).toBe('variableMeasure');
  });

  it('flags in-store codes as store items', () => {
    expect(scanCodeClass('00412345000008')).toBe('storeItem');
    expect(scanCodeClass('00000020000011', 'ean_8')).toBe('storeItem');
    expect(scanCodeClass('00000000000013', 'ean_8')).toBe('storeItem');
  });

  it('never infers an RCN-8 from the digits alone or from a UPC-E', () => {
    expect(scanCodeClass('00000020000011')).toBeNull();
    expect(scanCodeClass('00000020000011', 'upc_e')).toBeNull();
    expect(scanCodeClass('00000000123066', 'upc_e')).toBeNull();
    expect(scanCodeClass('00000096385074', 'ean_8')).toBeNull();
  });

  it('flags reserved and book or coupon ranges as not a product', () => {
    expect(scanCodeClass('00512345000001')).toBe('notProduct');
    expect(scanCodeClass('09812345000001')).toBe('notProduct');
    expect(scanCodeClass('09912345000001')).toBe('notProduct');
  });

  it('leaves ordinary trade items alone', () => {
    expect(scanCodeClass('04006381333931')).toBeNull();
    expect(scanCodeClass('00036000291452')).toBeNull();
    expect(scanCodeClass('00912345000001')).toBeNull();
  });
});

describe('shouldCheckLabel', () => {
  const per100 = (unit: 'g' | 'ml', energyKcal: number) => ({
    amount: 100,
    unit,
    nutrients: { energyKcal },
  });

  it('flags energy above 950 kcal per 100 g and 1425 kcal per 100 ml', () => {
    expect(shouldCheckLabel(per100('g', 950))).toBe(false);
    expect(shouldCheckLabel(per100('g', 951))).toBe(true);
    expect(shouldCheckLabel(per100('ml', 1425))).toBe(false);
    expect(shouldCheckLabel(per100('ml', 1426))).toBe(true);
  });

  it('normalizes a basis that is not 100', () => {
    expect(shouldCheckLabel({ amount: 50, unit: 'g', nutrients: { energyKcal: 475 } })).toBe(false);
    expect(shouldCheckLabel({ amount: 50, unit: 'g', nutrients: { energyKcal: 476 } })).toBe(true);
  });

  it('flags macros that do not add up to the energy', () => {
    expect(
      shouldCheckLabel({
        amount: 100,
        unit: 'g',
        nutrients: { energyKcal: 600, proteinG: 5, carbsG: 10, fatG: 2 },
      }),
    ).toBe(true);
    expect(
      shouldCheckLabel({
        amount: 100,
        unit: 'g',
        nutrients: { energyKcal: 98, proteinG: 5, carbsG: 10, fatG: 4 },
      }),
    ).toBe(false);
  });

  it('does not flag a food with no energy value or a per-serving basis', () => {
    expect(shouldCheckLabel({ amount: 100, unit: 'g', nutrients: {} })).toBe(false);
    expect(shouldCheckLabel({ amount: 1, unit: 'serving', nutrients: { energyKcal: 2000 } })).toBe(
      false,
    );
  });
});
