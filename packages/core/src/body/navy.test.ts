import { describe, expect, it } from 'vitest';
import { NAVY_BODY_FAT, navyBodyFatPct, type NavyBodyFatInput } from './navy.ts';

// Reference values were computed independently (Python, math.log10) from the published equations:
//   male:   495 / (1.0324  - 0.19077 * log10(waist - neck)        + 0.15456 * log10(height)) - 450
//   female: 495 / (1.29579 - 0.35004 * log10(waist + hips - neck) + 0.22100 * log10(height)) - 450

const male: NavyBodyFatInput = {
  equationSex: 'male',
  ageYears: 30,
  heightCm: 180,
  waistCm: 85,
  neckCm: 38,
  hipsCm: null,
};

const female: NavyBodyFatInput = {
  equationSex: 'female',
  ageYears: 30,
  heightCm: 165,
  waistCm: 75,
  neckCm: 32,
  hipsCm: 98,
};

describe('navyBodyFatPct', () => {
  it('matches hand-computed male values within 0.1', () => {
    expect(navyBodyFatPct(male)).toBeCloseTo(16.1066, 1);
    expect(
      navyBodyFatPct({ ...male, heightCm: 175, waistCm: 95, neckCm: 40, hipsCm: 120 }),
    ).toBeCloseTo(22.7455, 1);
  });

  it('matches hand-computed female values within 0.1', () => {
    expect(navyBodyFatPct(female)).toBeCloseTo(28.9359, 1);
    expect(
      navyBodyFatPct({ ...female, heightCm: 170, waistCm: 70, neckCm: 30, hipsCm: 95 }),
    ).toBeCloseTo(24.5847, 1);
  });

  it('ignores hips for the male equation', () => {
    expect(navyBodyFatPct({ ...male, hipsCm: 99 })).toBe(navyBodyFatPct(male));
  });

  it('returns null for the neither equation sex', () => {
    expect(navyBodyFatPct({ ...male, equationSex: 'neither' })).toBeNull();
  });

  it('returns null under 18 and accepts exactly 18', () => {
    expect(navyBodyFatPct({ ...male, ageYears: 17 })).toBeNull();
    expect(navyBodyFatPct({ ...male, ageYears: 17.9 })).toBeNull();
    expect(navyBodyFatPct({ ...male, ageYears: 18 })).not.toBeNull();
    expect(navyBodyFatPct({ ...male, ageYears: Number.NaN })).toBeNull();
  });

  it('requires waist above neck for the male equation', () => {
    expect(navyBodyFatPct({ ...male, waistCm: 38 })).toBeNull();
    expect(navyBodyFatPct({ ...male, waistCm: 30 })).toBeNull();
    expect(navyBodyFatPct({ ...male, waistCm: 39 })).toBeNull();
  });

  it('requires hips for the female equation and waist + hips above neck', () => {
    expect(navyBodyFatPct({ ...female, hipsCm: null })).toBeNull();
    expect(navyBodyFatPct({ ...female, hipsCm: 14.9 })).toBeNull();
    expect(navyBodyFatPct({ ...female, waistCm: 20, hipsCm: 20, neckCm: 40 })).toBeNull();
  });

  it('checks the height edges (100 to 275 cm)', () => {
    expect(navyBodyFatPct({ ...male, heightCm: 99.9 })).toBeNull();
    expect(navyBodyFatPct({ ...male, heightCm: 275.1 })).toBeNull();
    expect(navyBodyFatPct({ ...male, heightCm: 175, waistCm: 90, neckCm: 40 })).not.toBeNull();
  });

  it('checks the circumference edges (15 to 300 cm)', () => {
    expect(navyBodyFatPct({ ...male, neckCm: 14.9, waistCm: 80 })).toBeNull();
    expect(navyBodyFatPct({ ...male, waistCm: 300.1 })).toBeNull();
    expect(navyBodyFatPct({ ...female, hipsCm: 300.1 })).toBeNull();
    expect(navyBodyFatPct({ ...female, waistCm: 14.9 })).toBeNull();
    expect(navyBodyFatPct({ ...male, waistCm: Number.NaN })).toBeNull();
  });

  it('returns null when the result falls outside 2 to 70 percent', () => {
    // Waist barely above neck: a near-zero difference drives the estimate far below 2 %.
    expect(navyBodyFatPct({ ...male, waistCm: 38.1, neckCm: 38 })).toBeNull();
    // A very wide waist on a short frame drives it above 70 %.
    expect(
      navyBodyFatPct({ ...male, heightCm: 100, waistCm: 300, neckCm: 15, hipsCm: null }),
    ).toBeNull();
  });

  it('publishes the bands it enforces', () => {
    expect(NAVY_BODY_FAT.minAgeYears).toBe(18);
    expect(NAVY_BODY_FAT.heightCm).toEqual({ min: 100, max: 275 });
    expect(NAVY_BODY_FAT.circumferenceCm).toEqual({ min: 15, max: 300 });
    expect(NAVY_BODY_FAT.resultPct).toEqual({ min: 2, max: 70 });
  });
});
