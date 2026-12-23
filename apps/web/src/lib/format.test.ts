import { describe, expect, it, vi } from 'vitest';
import {
  MINUS_SIGN,
  PLUS_MINUS,
  formatDistance,
  formatDuration,
  formatEnergy,
  formatEnergyDelta,
  formatLength,
  formatMacro,
  formatMass,
  formatMeasureMass,
  formatNumber,
  formatSignedNumber,
  formatUncertainty,
  formatVolume,
} from './format';

describe('lib/format', () => {
  it('constructs one number formatter per locale and options (PERF-START)', () => {
    const constructed = vi.spyOn(Intl, 'NumberFormat');
    try {
      for (let value = 0; value < 50; value += 1) {
        expect(formatNumber(value + 0.25, { locale: 'de-CH', maximumFractionDigits: 3 })).toBe(
          `${String(value)}.25`,
        );
      }
      expect(constructed).toHaveBeenCalledTimes(1);
      // Other options and another locale each get their own formatter.
      expect(formatNumber(1.26, { locale: 'de-CH', maximumFractionDigits: 1 })).toBe('1.3');
      expect(formatNumber(1.25, { locale: 'de-DE', maximumFractionDigits: 3 })).toBe('1,25');
      expect(constructed).toHaveBeenCalledTimes(3);
    } finally {
      constructed.mockRestore();
    }
  });

  it('never shares a formatter between an explicit locale and no locale', () => {
    // The device's first language differs from the engine's default locale.
    const language = vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE');
    try {
      const options = { maximumFractionDigits: 4 };
      const byDefault = new Intl.NumberFormat(undefined, options).format(1.25);
      expect(byDefault).toBe('1.25');
      expect(formatNumber(1.25, { locale: 'de-DE', ...options })).toBe('1,25');
      expect(formatNumber(1.25, options)).toBe(byDefault);
    } finally {
      language.mockRestore();
    }
  });

  it('uses typographic minus sign and handles -0 cleanly', () => {
    expect(formatNumber(-12.5, { locale: 'en-US' })).toBe(`${MINUS_SIGN}12.5`);
    expect(formatNumber(-0, { locale: 'en-US' })).toBe('0');
    expect(formatSignedNumber(0.5, { locale: 'en-US', minimumFractionDigits: 2 })).toBe('+0.50');
    expect(formatSignedNumber(-0.35, { locale: 'en-US', minimumFractionDigits: 2 })).toBe(
      `${MINUS_SIGN}0.35`,
    );
    expect(formatSignedNumber(0, { locale: 'en-US' })).toBe('0');
  });

  it('formats energy and energy deltas in kcal and kJ', () => {
    expect(formatEnergy(2140, 'kcal', 'en-US')).toBe('2,140 kcal');
    expect(formatEnergy(2140, 'kj', 'en-US')).toBe('8,954 kJ');
    expect(formatEnergyDelta(140, 'kcal', 'en-US')).toBe('+140 kcal');
    expect(formatEnergyDelta(-200, 'kcal', 'en-US')).toBe(`${MINUS_SIGN}200 kcal`);
  });

  it('formats macros per D1 single-food vs total rules', () => {
    expect(formatMacro(162.4, { locale: 'en-US' })).toBe('162 g');
    expect(formatMacro(4.5, { isSingleFood: true, locale: 'en-US' })).toBe('4.5 g');
    expect(formatMacro(28.4, { isSingleFood: true, locale: 'en-US' })).toBe('28 g');
    expect(formatMacro(0, { isSingleFood: true, locale: 'en-US' })).toBe('0 g');
  });

  it('formats mass, stored measures, length, volume, and distance', () => {
    expect(formatMass(80, 'kg', { precision: 'load', locale: 'en-US' })).toBe('80 kg');
    expect(formatMass(62.5, 'kg', { precision: 'load', locale: 'en-US' })).toBe('62.5 kg');
    expect(formatMass(78.4, 'kg', { precision: 'bodyweight', locale: 'en-US' })).toBe('78.4 kg');
    expect(formatMass(78.4, 'lb', { precision: 'bodyweight', locale: 'en-US' })).toBe('172.8 lb');
    expect(formatMass(104.3, 'kg', { precision: 'e1rm', locale: 'en-US' })).toBe('104.5 kg');
    expect(formatMass(100, 'lb', { precision: 'e1rm', locale: 'en-US' })).toBe('220 lb');

    expect(formatMeasureMass({ value: 80.0, unit: 'kg' }, 'en-US')).toBe('80 kg');
    expect(formatMeasureMass({ value: 1.25, unit: 'kg' }, 'en-US')).toBe('1.25 kg');

    expect(formatLength(81.5, 'cm', 'en-US')).toBe('81.5 cm');
    expect(formatLength(81.28, 'in', 'en-US')).toBe('32.0 in');

    expect(formatVolume(250, 'ml', 'en-US')).toBe('250 ml');
    expect(formatVolume(236.588, 'floz', 'en-US')).toBe('8 fl oz');

    expect(formatDistance(500, 'm', 'en-US')).toBe('500 m');
    expect(formatDistance(5000, 'km', 'en-US')).toBe('5.00 km');
    expect(formatDistance(1609.344, 'mi', 'en-US')).toBe('1.00 mi');
  });

  it('formats durations and uncertainty ranges', () => {
    expect(formatDuration(120, 'countdown')).toBe('2:00');
    expect(formatDuration(9, 'countdown')).toBe('0:09');
    expect(formatDuration(3665, 'elapsed')).toBe('1:01:05');
    expect(formatDuration(2520, 'summary')).toBe('42 min');
    expect(formatDuration(3600, 'summary')).toBe('1 h');
    expect(formatDuration(4500, 'summary')).toBe('1 h 15 min');
    expect(formatUncertainty(2725, 85, 'kcal/day', 'en-US')).toBe(
      `2,725 ${PLUS_MINUS} 85 kcal/day`,
    );
  });
});
