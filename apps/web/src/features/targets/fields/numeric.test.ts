import { describe, expect, it } from 'vitest';
import { numberToText, readNumeric } from './numeric';

describe('readNumeric', () => {
  it('reads a decimal comma in de-DE', () => {
    expect(readNumeric('72,5', {}, 'de-DE')).toEqual({ ok: true, value: 72.5 });
  });

  it('reads a decimal point in en-US', () => {
    expect(readNumeric('72.5', {}, 'en-US')).toEqual({ ok: true, value: 72.5 });
  });

  it('rejects `1.234,5` as a body weight: grouped, it is far above any range', () => {
    expect(readNumeric('1.234,5', { min: 10, max: 700 }, 'de-DE')).toEqual({
      ok: false,
      error: 'range',
    });
    expect(readNumeric('1.234,5', { min: 10, max: 700 }, 'en-US')).toEqual({
      ok: false,
      error: 'range',
    });
  });

  it('reads a lone group separator by the locale: `1.234` is 1,234 in de-DE and 1.234 in en-US', () => {
    expect(readNumeric('1.234', {}, 'de-DE')).toEqual({ ok: true, value: 1234 });
    expect(readNumeric('1.234', {}, 'en-US')).toEqual({ ok: true, value: 1.234 });
  });

  it('rejects stray characters, doubled separators and negatives', () => {
    expect(readNumeric('7,2,5', {}, 'de-DE').ok).toBe(false);
    expect(readNumeric('72kg', {}, 'en-US').ok).toBe(false);
    expect(readNumeric('-5', {}, 'en-US').ok).toBe(false);
  });

  it('reports empty, invalid and out-of-range text separately', () => {
    expect(readNumeric('', {}, 'en-US')).toEqual({ ok: false, error: 'empty' });
    expect(readNumeric('   ', {}, 'en-US')).toEqual({ ok: false, error: 'empty' });
    expect(readNumeric('abc', {}, 'en-US')).toEqual({ ok: false, error: 'invalid' });
    expect(readNumeric('5', { min: 10, max: 20 }, 'en-US')).toEqual({ ok: false, error: 'range' });
    expect(readNumeric('25', { min: 10, max: 20 }, 'en-US')).toEqual({ ok: false, error: 'range' });
    expect(readNumeric('10', { min: 10, max: 20 }, 'en-US')).toEqual({ ok: true, value: 10 });
    expect(readNumeric('20', { min: 10, max: 20 }, 'en-US')).toEqual({ ok: true, value: 20 });
  });

  it('rejects infinite values', () => {
    expect(readNumeric('Infinity', {}, 'en-US').ok).toBe(false);
  });

  it('rejects a fraction when only whole numbers are allowed, and never rounds it', () => {
    const whole = { min: 0, max: 50, integer: true };
    expect(readNumeric('12.5', whole, 'en-US')).toEqual({ ok: false, error: 'fraction' });
    expect(readNumeric('12,5', whole, 'de-DE')).toEqual({ ok: false, error: 'fraction' });
    expect(readNumeric('12', whole, 'en-US')).toEqual({ ok: true, value: 12 });
    expect(readNumeric('12.0', whole, 'en-US')).toEqual({ ok: true, value: 12 });
    expect(readNumeric('60', whole, 'en-US')).toEqual({ ok: false, error: 'range' });
    expect(readNumeric('12.5', { min: 0, max: 50 }, 'en-US')).toEqual({ ok: true, value: 12.5 });
  });
});

describe('numberToText', () => {
  it('uses the locale separator and no grouping', () => {
    expect(numberToText(72.5, 'de-DE')).toBe('72,5');
    expect(numberToText(72.5, 'en-US')).toBe('72.5');
    expect(numberToText(12345.5, 'en-US')).toBe('12345.5');
  });

  it('limits decimals and returns empty text for missing values', () => {
    expect(numberToText(1.23456, 'en-US')).toBe('1.23');
    expect(numberToText(1.23456, 'en-US', 3)).toBe('1.235');
    expect(numberToText(null)).toBe('');
    expect(numberToText(undefined)).toBe('');
    expect(numberToText(Number.NaN)).toBe('');
  });
});
