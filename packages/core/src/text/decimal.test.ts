import { expect, it } from 'vitest';
import fc from 'fast-check';
import { decimalSeparatorFor, parseDecimal } from './index.ts';

it('parses locale-sensitive decimals and validated digit grouping', () => {
  for (const separator of ['.', ','] as const) {
    for (const [text, value] of [
      ['12,5', 12.5],
      ['1.5', 1.5],
      ['1 200', 1200],
      ['1\u00a0200', 1200],
      ['1\u202f200', 1200],
      ['1\u2009200', 1200],
      ['0,250', 0.25],
      [',5', 0.5],
      ['1.200,5', 1200.5],
      ['1,200.5', 1200.5],
      ['1.200.000', 1200000],
      ['1200.500', 1200.5],
    ] as const)
      expect(parseDecimal(text, { decimalSeparator: separator })).toEqual({ ok: true, value });
  }
  expect(parseDecimal('1.200', { decimalSeparator: '.' })).toEqual({ ok: true, value: 1.2 });
  expect(parseDecimal('1.200', { decimalSeparator: ',' })).toEqual({ ok: true, value: 1200 });
  expect(parseDecimal('1,200')).toEqual({ ok: true, value: 1200 });
  expect(parseDecimal('1,200', { decimalSeparator: ',' })).toEqual({ ok: true, value: 1.2 });
  expect(parseDecimal(' −1,5 ', { allowNegative: true })).toEqual({ ok: true, value: -1.5 });
  expect(parseDecimal('-1.5', { allowNegative: true })).toEqual({ ok: true, value: -1.5 });
});

it('rejects malformed grouping, decimals, and signs without rereading', () => {
  expect(parseDecimal(' \n ')).toEqual({ ok: false, error: 'empty' });
  for (const bad of [
    '1,20,000',
    '1.2.3',
    '0 120',
    '1  200',
    '1,000.5.5',
    '1.2,3',
    '1 20.5',
    '-5',
    '−5',
    '1e2',
    '5x',
    '.',
    '9'.repeat(400),
  ]) {
    expect(parseDecimal(bad)).toEqual({ ok: false, error: 'invalid' });
  }
});

it('round-trips hundredths through en-US, de-DE and fr-FR formatting', () => {
  expect(decimalSeparatorFor('en-US')).toBe('.');
  expect(decimalSeparatorFor('de-DE')).toBe(',');
  expect(decimalSeparatorFor('fr-FR')).toBe(',');
  expect(decimalSeparatorFor('ar-EG')).toBe('.');
  for (const locale of ['en-US', 'de-DE', 'fr-FR']) {
    const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 99_999_999 }), (cents) => {
        const value = cents / 100;
        expect(
          parseDecimal(format.format(value), { decimalSeparator: decimalSeparatorFor(locale) }),
        ).toEqual({ ok: true, value });
      }),
    );
  }
});
