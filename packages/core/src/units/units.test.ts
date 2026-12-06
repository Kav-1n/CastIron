import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  CM_PER_IN,
  KG_PER_LB,
  KJ_PER_KCAL,
  ML_PER_US_FL_OZ,
  M_PER_MI,
  cmToIn,
  flOzToMl,
  inToCm,
  kcalToKj,
  kgToLb,
  kjToKcal,
  lbToKg,
  mlToFlOz,
  mToMi,
  miToM,
  roundBodyWeight,
  roundKg,
  roundLb,
  roundToStep,
} from './index.ts';

const close = (a: number, b: number, rel = 1e-12): boolean =>
  Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

describe('exact factors', () => {
  it('uses the legal definitions', () => {
    expect(KG_PER_LB).toBe(0.45359237);
    expect(CM_PER_IN).toBe(2.54);
    expect(ML_PER_US_FL_OZ).toBe(29.5735295625);
    expect(KJ_PER_KCAL).toBe(4.184);
  });

  it('converts known values', () => {
    expect(lbToKg(1)).toBe(0.45359237);
    expect(lbToKg(100)).toBeCloseTo(45.359237, 10);
    expect(kgToLb(100)).toBeCloseTo(220.46226218, 8);
    expect(kgToLb(KG_PER_LB)).toBe(1);
    expect(inToCm(1)).toBe(2.54);
    expect(inToCm(72)).toBeCloseTo(182.88, 10);
    expect(cmToIn(180)).toBeCloseTo(70.8661417, 6);
    expect(flOzToMl(1)).toBe(29.5735295625);
    expect(mlToFlOz(250)).toBeCloseTo(8.4535, 3);
    expect(kcalToKj(1)).toBe(4.184);
    expect(kcalToKj(2000)).toBeCloseTo(8368, 10);
    expect(kjToKcal(4184)).toBeCloseTo(1000, 10);
  });

  it('maps zero to zero', () => {
    for (const fn of [kgToLb, lbToKg, cmToIn, inToCm, mlToFlOz, flOzToMl, kcalToKj, kjToKcal]) {
      expect(fn(0)).toBe(0);
    }
  });
});

describe('round trips (property)', () => {
  const amount = fc.double({ min: 0, max: 1e6, noNaN: true });
  const pairs: [string, (x: number) => number, (x: number) => number][] = [
    ['kg <-> lb', kgToLb, lbToKg],
    ['cm <-> in', cmToIn, inToCm],
    ['ml <-> fl oz', mlToFlOz, flOzToMl],
    ['kcal <-> kJ', kjToKcal, kcalToKj],
  ];
  for (const [name, forward, back] of pairs) {
    it(`${name} round-trips`, () => {
      fc.assert(
        fc.property(amount, (x) => {
          expect(close(back(forward(x)), x)).toBe(true);
          expect(close(forward(back(x)), x)).toBe(true);
        }),
      );
    });
  }

  it('conversions are monotonic and linear', () => {
    fc.assert(
      fc.property(amount, amount, (a, b) => {
        expect(close(lbToKg(a) + lbToKg(b), lbToKg(a + b))).toBe(true);
        if (a < b) expect(lbToKg(a)).toBeLessThanOrEqual(lbToKg(b));
      }),
    );
  });
});

describe('display rounding', () => {
  it('rounds kg to 0.5', () => {
    expect(roundKg(100)).toBe(100);
    expect(roundKg(100.24)).toBe(100);
    expect(roundKg(100.25)).toBe(100.5);
    expect(roundKg(100.74)).toBe(100.5);
    expect(roundKg(100.75)).toBe(101);
  });

  it('rounds lb to 1', () => {
    expect(roundLb(225.4)).toBe(225);
    expect(roundLb(225.5)).toBe(226);
    expect(roundLb(lbToKg(0) + 0)).toBe(0);
  });

  it('rounds body weight to 0.1 without float noise', () => {
    expect(roundBodyWeight(80.25)).toBe(80.3);
    expect(roundBodyWeight(80.24)).toBe(80.2);
    expect(roundBodyWeight(0.15)).toBe(0.2);
    expect(roundBodyWeight(180.04)).toBe(180);
    expect(String(roundBodyWeight(80.25))).toBe('80.3');
  });

  it('rounds halves away from zero and keeps non-finite values', () => {
    expect(roundToStep(-2.5, 1)).toBe(-3);
    expect(roundToStep(-0.04, 0.1)).toBe(0);
    expect(Object.is(roundToStep(-0.04, 0.1), 0)).toBe(true);
    expect(roundToStep(Number.POSITIVE_INFINITY, 1)).toBe(Number.POSITIVE_INFINITY);
    expect(Number.isNaN(roundToStep(Number.NaN, 1))).toBe(true);
  });

  it('rejects an invalid step', () => {
    expect(() => roundToStep(1, 0)).toThrow(RangeError);
    expect(() => roundToStep(1, -1)).toThrow(RangeError);
    expect(() => roundToStep(1, Number.NaN)).toThrow(RangeError);
    expect(() => roundToStep(1, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('lands on a multiple of the step within half a step (property)', () => {
    const steps = fc.constantFrom(0.1, 0.5, 1, 2.5, 5);
    fc.assert(
      fc.property(fc.double({ min: -1e5, max: 1e5, noNaN: true }), steps, (value, step) => {
        const r = roundToStep(value, step);
        expect(Math.abs(r - value)).toBeLessThanOrEqual(step / 2 + 1e-9);
        const k = r / step;
        expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
      }),
    );
  });

  it('is idempotent (property)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1e5, noNaN: true }), (value) => {
        for (const fn of [roundKg, roundLb, roundBodyWeight]) {
          expect(fn(fn(value))).toBe(fn(value));
        }
      }),
    );
  });
});

describe('miles', () => {
  it('uses the exact international mile', () => {
    expect(M_PER_MI).toBe(1609.344);
    expect(miToM(1)).toBe(1609.344);
    expect(mToMi(1609.344)).toBe(1);
    expect(miToM(26.2188)).toBeCloseTo(42195.0, 0);
  });

  it('round-trips (property)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1e6, noNaN: true }), (m) => {
        expect(close(miToM(mToMi(m)), m)).toBe(true);
      }),
    );
  });
});
