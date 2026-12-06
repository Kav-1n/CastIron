import { expect, it } from 'vitest';
import fc from 'fast-check';
import { decimalSeparatorFor, parseDecimal } from './index.ts';

it('parses locale-sensitive decimals, apostrophe grouping, and Indian lakh grouping', () => {
  for (const separator of ['.', ','] as const) {
    for (const [text, value] of [
      ['12,5', 12.5],
      ['1.5', 1.5],
      ['1 200', 1200],
      ['1\u00a0200', 1200],
      ['1\u202f200', 1200],
      ['1\u2009200', 1200],
      ['1 000\u00a0000', 1000000],
      ['0,250', 0.25],
      [',5', 0.5],
      [',500', 0.5],
      ['1.200,5', 1200.5],
      ['1,200.5', 1200.5],
      ['1,234.5', 1234.5],
      ['1.234,5', 1234.5],
      ['1 234,5', 1234.5],
      ['1.234.567,89', 1234567.89],
      ['1.200.000', 1200000],
      ['1200.500', 1200.5],
      ['1234,567', 1234.567],
      ['12,3456', 12.3456],
      ["1'000.11", 1000.11],
      ['1\u2019000.11', 1000.11],
      ["1'000'000", 1000000],
      ["1'000\u2019000", 1000000],
      ["1'000,5", 1000.5],
      ['1,00,000.27', 100000.27],
      ['1,00,000', 100000],
      ['1,20,000', 120000],
      ['12,34,567', 1234567],
      ['10,00,000', 1000000],
      ['1,00,00,000', 10000000],
      ['9007199254740991', 9007199254740991],
      ['9,007,199,254,740,991', 9007199254740991],
    ] as const)
      expect(parseDecimal(text, { decimalSeparator: separator })).toEqual({ ok: true, value });
  }
  expect(parseDecimal('1.200', { decimalSeparator: '.' })).toEqual({ ok: true, value: 1.2 });
  expect(parseDecimal('1.200', { decimalSeparator: ',' })).toEqual({ ok: true, value: 1200 });
  expect(parseDecimal('1,200')).toEqual({ ok: true, value: 1200 });
  expect(parseDecimal('1,200', { decimalSeparator: ',' })).toEqual({ ok: true, value: 1.2 });
  expect(parseDecimal('1 000.000', { decimalSeparator: '.' })).toEqual({ ok: true, value: 1000 });
  expect(parseDecimal('1 000.000', { decimalSeparator: ',' })).toEqual({
    ok: false,
    error: 'invalid',
  });
  expect(parseDecimal("1'000.000", { decimalSeparator: '.' })).toEqual({ ok: true, value: 1000 });
  expect(parseDecimal("1'000.000", { decimalSeparator: ',' })).toEqual({
    ok: false,
    error: 'invalid',
  });
  expect(parseDecimal(' −1,5 ', { allowNegative: true })).toEqual({ ok: true, value: -1.5 });
  expect(parseDecimal('-1.5', { allowNegative: true })).toEqual({ ok: true, value: -1.5 });
});

it('normalizes negative zero to +0', () => {
  for (const zero of ['-0', '-0,0', '−0.00', '-.0']) {
    const res = parseDecimal(zero, { allowNegative: true });
    expect(res).toEqual({ ok: true, value: 0 });
    if (res.ok) expect(Object.is(res.value, 0)).toBe(true);
  }
});

it('rejects malformed grouping, mixed grouping kinds, unsafe integers, non-Latin digits, and bad signs', () => {
  expect(parseDecimal(' \n\u00a0\u202f ')).toEqual({ ok: false, error: 'empty' });
  expect(parseDecimal('-', { allowNegative: true })).toEqual({ ok: false, error: 'invalid' });
  expect(parseDecimal('0.' + '0'.repeat(61) + '1')).toEqual({
    ok: true,
    value: Number('0.' + '0'.repeat(61) + '1'),
  });
  for (const separator of ['.', ','] as const) {
    for (const bad of [
      '1,0,000',
      '1,00,00',
      '100,00,000',
      '01,00,000',
      "1'00",
      "'1000",
      "1000'",
      '1.200 000,5',
      '1 234.567,89',
      "1'234 567",
      '1.2.3',
      '1,2,3',
      '0 120',
      '1  200',
      '1,000.5.5',
      '1.2,3',
      '1 20.5',
      '5.',
      '5,',
      '.',
      ',',
      '+5',
      '-5',
      '−5',
      '--5',
      '- 5',
      '1_000',
      '1,,5',
      '1 ,5',
      '1e2',
      '0x10',
      'Infinity',
      'NaN',
      '5x',
      '١٢٣',
      '١٫٥',
      '१२३',
      '１２３.４５',
      '9007199254740992',
      '9,007,199,254,740,992',
      '99999999999999999999',
      '9'.repeat(65),
      '9'.repeat(400),
    ]) {
      expect(parseDecimal(bad, { decimalSeparator: separator })).toEqual({
        ok: false,
        error: 'invalid',
      });
    }
  }
  expect(parseDecimal('--5', { allowNegative: true })).toEqual({ ok: false, error: 'invalid' });
  expect(parseDecimal('- 5', { allowNegative: true })).toEqual({ ok: false, error: 'invalid' });
  expect(parseDecimal('-9007199254740992', { allowNegative: true })).toEqual({
    ok: false,
    error: 'invalid',
  });
});

it('normalizes POSIX/iOS locale tags and never throws in decimalSeparatorFor', () => {
  const defaultSep = decimalSeparatorFor();
  expect(decimalSeparatorFor('')).toBe(defaultSep);
  expect(decimalSeparatorFor('   ')).toBe(defaultSep);
  expect(decimalSeparatorFor('.UTF-8')).toBe(defaultSep);
  expect(decimalSeparatorFor('en-US')).toBe('.');
  expect(decimalSeparatorFor('en_US')).toBe('.');
  expect(decimalSeparatorFor('en_US@calendar=japanese')).toBe('.');
  expect(decimalSeparatorFor('de-DE')).toBe(',');
  expect(decimalSeparatorFor('de_DE')).toBe(',');
  expect(decimalSeparatorFor('de_DE.UTF-8')).toBe(',');
  expect(decimalSeparatorFor('de_DE@euro')).toBe(',');
  expect(decimalSeparatorFor('fr-FR')).toBe(',');
  expect(decimalSeparatorFor('de-CH')).toBe('.');
  expect(decimalSeparatorFor('fr-CH')).toBe(',');
  expect(decimalSeparatorFor('ar-EG')).toBe('.');
  expect(['.', ',']).toContain(decimalSeparatorFor('xx_YY'));
  expect(['.', ',']).toContain(decimalSeparatorFor('!!'));
  expect(['.', ',']).toContain(decimalSeparatorFor('C'));
  expect(['.', ',']).toContain(decimalSeparatorFor('POSIX'));
});

it('round-trips hundredths across target locales with and without grouping', () => {
  const baseLocales = [
    'en-US',
    'en-GB',
    'de-DE',
    'fr-FR',
    'es-ES',
    'it-IT',
    'pt-BR',
    'nl-NL',
    'sv-SE',
    'pl-PL',
    'de-CH',
    'it-CH',
    'fr-CH',
    'en-IN',
    'hi-IN',
    'ja-JP',
    'ar-EG',
  ];
  // Non-Latin digit sets stay invalid; add -u-nu-latn where a locale defaults to non-Latin digits.
  expect(parseDecimal(new Intl.NumberFormat('ar-EG').format(1234.56))).toEqual({
    ok: false,
    error: 'invalid',
  });
  for (const rawLocale of baseLocales) {
    const numbering = new Intl.NumberFormat(rawLocale).resolvedOptions().numberingSystem;
    const locale = numbering === 'latn' ? rawLocale : `${rawLocale}-u-nu-latn`;
    const separator = decimalSeparatorFor(locale);
    const grouped = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const ungrouped = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
      useGrouping: false,
    });
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 99_999_999 }), (cents) => {
        const value = cents / 100;
        expect(parseDecimal(grouped.format(value), { decimalSeparator: separator })).toEqual({
          ok: true,
          value,
        });
        expect(parseDecimal(ungrouped.format(value), { decimalSeparator: separator })).toEqual({
          ok: true,
          value,
        });
      }),
    );
  }
});
