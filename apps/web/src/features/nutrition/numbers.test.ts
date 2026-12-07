import { describe, expect, it } from 'vitest';
import { formatInputNumber, localeExample, readDecimal } from './numbers.ts';

describe('readDecimal', () => {
  it('reads en-US and de-DE decimals', () => {
    expect(readDecimal('1.5', { locale: 'en-US' })).toEqual({ ok: true, value: 1.5 });
    expect(readDecimal('1,5', { locale: 'de-DE' })).toEqual({ ok: true, value: 1.5 });
    expect(readDecimal('1500', { locale: 'de-DE' })).toEqual({ ok: true, value: 1500 });
  });
  it('rejects mixed grouping, negatives and blanks', () => {
    expect(readDecimal('1.234,5', { locale: 'en-US' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('1,234.5', { locale: 'en-US' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('1 234', { locale: 'de-DE' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('12,5', { locale: 'en-US' })).toEqual({ ok: true, value: 12.5 });
    expect(readDecimal('-2', { locale: 'en-US' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('abc', { locale: 'en-US' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('  ', { locale: 'en-US' })).toEqual({ ok: false, error: 'empty' });
  });
  it('rejects a single grouping mark before three digits instead of reading a thousand', () => {
    expect(readDecimal('1,500', { locale: 'en-US' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('1.500', { locale: 'de-DE' })).toEqual({ ok: false, error: 'invalid' });
    expect(readDecimal('1.500', { locale: 'en-US' })).toEqual({ ok: true, value: 1.5 });
    expect(readDecimal('1,500', { locale: 'de-DE' })).toEqual({ ok: true, value: 1.5 });
    expect(readDecimal('1,25', { locale: 'en-US' })).toEqual({ ok: true, value: 1.25 });
  });
  it('applies max and positive', () => {
    expect(readDecimal('0', { locale: 'en-US', positive: true }).ok).toBe(false);
    expect(readDecimal('0', { locale: 'en-US' }).ok).toBe(true);
    expect(readDecimal('10001', { locale: 'en-US', max: 10_000 }).ok).toBe(false);
    expect(readDecimal('10000', { locale: 'en-US', max: 10_000 }).ok).toBe(true);
  });
});

describe('formatInputNumber', () => {
  it('pre-fills without grouping', () => {
    expect(formatInputNumber(1500.25, 'en-US')).toBe('1500.25');
    expect(formatInputNumber(1500.256, 'de-DE', 2)).toBe('1500,26');
    expect(formatInputNumber(2.5, 'en-US', 0)).toBe('3');
    expect(localeExample('de-DE')).toBe('1,5');
  });
  it('keeps stored values exact by default, so a re-save changes nothing', () => {
    expect(formatInputNumber(31.25, 'en-US')).toBe('31.25');
    expect(formatInputNumber(1.375, 'de-DE')).toBe('1,375');
    expect(formatInputNumber(0.1 + 0.2, 'en-US')).toBe('0.3');
    for (const value of [31.25, 1.375, 0.125, 2.5]) {
      expect(readDecimal(formatInputNumber(value, 'de-DE'), { locale: 'de-DE' })).toEqual({
        ok: true,
        value,
      });
    }
  });
});
