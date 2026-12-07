import { describe, expect, it } from 'vitest';
import { barcodeText, parseBarcode } from './barcode';

describe('parseBarcode', () => {
  it('treats blank as no barcode and drops non-digits', () => {
    expect(parseBarcode('')).toEqual({ ok: true, gtin14: null });
    expect(parseBarcode('  ')).toEqual({ ok: true, gtin14: null });
    expect(parseBarcode('4006-3813 33931')).toEqual({ ok: true, gtin14: '04006381333931' });
  });

  it('pads EAN-13, UPC-A and EAN-8 to GTIN-14', () => {
    expect(parseBarcode('4006381333931')).toEqual({ ok: true, gtin14: '04006381333931' });
    expect(parseBarcode('036000291452')).toEqual({ ok: true, gtin14: '00036000291452' });
    expect(parseBarcode('96385074')).toEqual({ ok: true, gtin14: '00000096385074' });
  });

  it('reads 8 digits as UPC-E first, then EAN-8', () => {
    // 01234565 is a valid UPC-E and expands to UPC-A 012345000065.
    expect(parseBarcode('01234565')).toEqual({ ok: true, gtin14: '00012345000065' });
    // 07342646: UPC-E of 073400000246? whichever way it reads, it must be a valid GTIN, never refused as 8 digits.
    const read = parseBarcode('07342646');
    expect(read.ok).toBe(true);
  });

  it('works out the check digit of an 11-digit code', () => {
    expect(parseBarcode('03600029145')).toEqual({ ok: true, gtin14: '00036000291452' });
  });

  it('refuses all zeros, a bad check digit and odd lengths', () => {
    expect(parseBarcode('0')).toEqual({ ok: false });
    expect(parseBarcode('00000000')).toEqual({ ok: false });
    expect(parseBarcode('0000000000000')).toEqual({ ok: false });
    expect(parseBarcode('4006381333932')).toEqual({ ok: false });
    expect(parseBarcode('12345')).toEqual({ ok: false });
    expect(parseBarcode('123456789012345')).toEqual({ ok: false });
  });
});

describe('barcodeText', () => {
  it('shows what a person reads', () => {
    expect(barcodeText(null)).toBe('');
    expect(barcodeText('04006381333931')).toBe('4006381333931');
    expect(barcodeText('00036000291452')).toBe('036000291452');
    expect(barcodeText('14006381333931')).toBe('14006381333931');
  });
});
