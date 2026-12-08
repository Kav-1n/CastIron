import { describe, expect, it } from 'vitest';
import {
  MAX_PARAM_LENGTH,
  exerciseHref,
  exercisePath,
  nutritionHref,
  parseExerciseId,
  resolveWeek,
  shiftWeek,
  strengthHref,
  validateExerciseSearch,
  validateNutritionSearch,
  validateStrengthSearch,
  validateVolumeSearch,
  volumeHref,
} from './search';

const day = (value: string) => value;

describe('search parsers', () => {
  it('keep valid enum values and drop invalid ones without throwing', () => {
    expect(validateStrengthSearch({ range: '1y' }).range).toBe('1y');
    expect(validateStrengthSearch({ range: 'forever' }).range).toBeUndefined();
    expect(validateStrengthSearch({}).range).toBeUndefined();
    expect(validateStrengthSearch({ range: { nested: true } }).range).toBeUndefined();
    expect(validateExerciseSearch({ metric: 'topSet', range: '3m' })).toEqual({
      metric: 'topSet',
      range: '3m',
    });
    expect(validateExerciseSearch({ metric: 'bogus', range: 5 })).toEqual({
      metric: undefined,
      range: undefined,
    });
    expect(validateVolumeSearch({ mode: 'freshness' }).mode).toBe('freshness');
    expect(validateVolumeSearch({ mode: 'x' }).mode).toBeUndefined();
  });

  it('accepts typed numbers for the nutrition range (?range=30 arrives as 30)', () => {
    expect(validateNutritionSearch({ range: 30 }).range).toBe(30);
    expect(validateNutritionSearch({ range: '90' }).range).toBe(90);
    expect(validateNutritionSearch({ range: 7 }).range).toBe(7);
    expect(validateNutritionSearch({ range: 31 }).range).toBeUndefined();
    expect(validateNutritionSearch({ range: 'abc' }).range).toBeUndefined();
    expect(validateNutritionSearch({ range: Infinity }).range).toBeUndefined();
  });

  it('caps over-long strings instead of passing them on', () => {
    const long = 'a'.repeat(5000);
    expect(validateStrengthSearch({ range: long }).range).toBeUndefined();
    expect(validateVolumeSearch({ week: long }).week).toBeUndefined();
    expect(MAX_PARAM_LENGTH).toBe(200);
    // A valid value that is padded past the cap is cut, so it no longer matches.
    expect(
      validateStrengthSearch({ range: `6m${' '.repeat(MAX_PARAM_LENGTH)}` }).range,
    ).toBeUndefined();
  });

  it('keeps a valid ?week= day and drops garbage', () => {
    expect(validateVolumeSearch({ week: '2026-11-30' }).week).toBe('2026-11-30');
    expect(validateVolumeSearch({ week: '2026-13-45' }).week).toBeUndefined();
    expect(validateVolumeSearch({ week: 'nope' }).week).toBeUndefined();
  });
});

describe('resolveWeek', () => {
  // 2026-12-07 is a Monday.
  it('is the current week without ?week=', () => {
    expect(resolveWeek(undefined, day('2026-12-09'), 1)).toBe('2026-12-07');
    expect(resolveWeek(undefined, day('2026-12-09'), 0)).toBe('2026-12-06');
  });
  it('snaps an unaligned day to its containing week', () => {
    expect(resolveWeek(day('2026-11-18'), day('2026-12-09'), 1)).toBe('2026-11-16');
  });
  it('clamps a future week to the current one', () => {
    expect(resolveWeek(day('2027-03-01'), day('2026-12-09'), 1)).toBe('2026-12-07');
  });
  it('shifts by whole weeks', () => {
    expect(shiftWeek(day('2026-12-07'), -1)).toBe('2026-11-30');
    expect(shiftWeek(day('2026-12-07'), 2)).toBe('2026-12-21');
  });
});

describe('hrefs', () => {
  it('omit default values', () => {
    expect(strengthHref()).toBe('/progress/strength');
    expect(strengthHref('1y')).toBe('/progress/strength?range=1y');
    expect(nutritionHref()).toBe('/progress/nutrition');
    expect(nutritionHref(7)).toBe('/progress/nutrition?range=7');
    expect(volumeHref()).toBe('/progress/volume');
    expect(volumeHref({ mode: 'freshness' })).toBe('/progress/volume?mode=freshness');
    expect(volumeHref({ mode: 'volume', week: day('2026-11-30') })).toBe(
      '/progress/volume?week=2026-11-30',
    );
    expect(exerciseHref('fx:Barbell_Squat')).toBe('/progress/exercise/fx%3ABarbell_Squat');
    expect(exerciseHref('fx:a', { metric: 'volume', range: 'all' })).toBe(
      '/progress/exercise/fx%3Aa?metric=volume&range=all',
    );
    expect(exerciseHref('fx:a', { metric: 'e1rm', range: '6m' })).toBe(exercisePath('fx:a'));
  });
});

describe('parseExerciseId', () => {
  it('accepts catalog and custom ids and rejects everything else', () => {
    expect(parseExerciseId('fx:Barbell_Squat')).toBe('fx:Barbell_Squat');
    expect(parseExerciseId('custom:abc')).toBe('custom:abc');
    expect(parseExerciseId('squat')).toBeNull();
    expect(parseExerciseId('fx:')).toBeNull();
    expect(parseExerciseId('fx:has space')).toBeNull();
    expect(parseExerciseId(`fx:${'a'.repeat(200)}`)).toBeNull();
  });
});
