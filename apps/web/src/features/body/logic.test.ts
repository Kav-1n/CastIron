import { describe, expect, it } from 'vitest';
import { weeklyRateKgOf, toWeightTrend, type TrendPoint } from './data';
import {
  checkOutlier,
  entryErrorMessage,
  formatForInput,
  loggedAtOf,
  lengthToCm,
  massToKg,
  parseEntry,
  plausibleRange,
  timeInputOf,
  unitForKind,
  valueInUnit,
} from './entry';
import { estimateNavy, navyEligibility, navyPctText } from './navyAssist';
import { fitWithin } from './photos/image';
import { compareLabel, trendWeightOn } from './photos/ComparePanel';
import {
  BODY_SHEETS,
  RANGES,
  bodyHref,
  photosHref,
  validateBodySearch,
  validatePhotosSearch,
} from './search';
import {
  metricValueText,
  longDate,
  outlierMessage,
  photoLabel,
  trendSummary,
  weeklyRateText,
  weightText,
} from './text';

function point(day: string, trendKg: number, weightKg = trendKg): TrendPoint {
  return { day, weightKg, trendKg };
}

describe('search params', () => {
  it('accepts the two sheets', () => {
    for (const sheet of BODY_SHEETS) expect(validateBodySearch({ sheet })).toEqual({ sheet });
  });

  it('drops an unknown or malformed value instead of failing', () => {
    expect(validateBodySearch({ sheet: 'bogus' })).toEqual({});
    expect(validateBodySearch({ sheet: 42 })).toEqual({});
    expect(validateBodySearch({ sheet: ['weight'] })).toEqual({});
    expect(validateBodySearch({})).toEqual({});
  });

  it('ignores unrelated keys', () => {
    expect(validateBodySearch({ sheet: 'measure', x: 1 })).toEqual({ sheet: 'measure' });
  });

  it('keeps a known chart range and drops an unknown one', () => {
    for (const range of RANGES) expect(validateBodySearch({ range })).toEqual({ range });
    expect(validateBodySearch({ range: '7d' })).toEqual({});
    expect(validateBodySearch({ range: 30 })).toEqual({});
    expect(validateBodySearch({ sheet: 'weight', range: 'all' })).toEqual({
      sheet: 'weight',
      range: 'all',
    });
  });

  it('reads the photo pose and Compare state, and drops anything else', () => {
    expect(validatePhotosSearch({ pose: 'side', compare: true })).toEqual({
      pose: 'side',
      compare: true,
    });
    expect(validatePhotosSearch({ compare: 'true' })).toEqual({ compare: true });
    expect(validatePhotosSearch({ pose: 'legs', compare: 'maybe' })).toEqual({});
    expect(validatePhotosSearch({ pose: ['front'], compare: false })).toEqual({});
    expect(validatePhotosSearch({})).toEqual({});
  });

  it('never throws on a hostile value', () => {
    const hostile: Record<string, unknown> = { sheet: {}, range: null, pose: 9, compare: {} };
    expect(validateBodySearch(hostile)).toEqual({});
    expect(validatePhotosSearch(hostile)).toEqual({});
  });

  it('builds hrefs that omit the defaults', () => {
    expect(bodyHref('30d')).toBe('/body');
    expect(bodyHref('1y')).toBe('/body?range=1y');
    expect(photosHref({})).toBe('/body/photos');
    expect(photosHref({ pose: 'back' })).toBe('/body/photos?pose=back');
    expect(photosHref({ pose: 'front', compare: true })).toBe(
      '/body/photos?pose=front&compare=true',
    );
    expect(photosHref({ compare: false })).toBe('/body/photos');
  });
});

describe('numeric entry', () => {
  it('reads a decimal comma in de-DE', () => {
    expect(parseEntry('weight', '72,5', 'kg', 'de-DE')).toEqual({ ok: true, value: 72.5 });
  });

  it('reads a decimal point in en-US', () => {
    expect(parseEntry('weight', '72.5', 'kg', 'en-US')).toEqual({ ok: true, value: 72.5 });
  });

  it('rejects 1.234,5 as a weight in either locale', () => {
    expect(parseEntry('weight', '1.234,5', 'kg', 'de-DE').ok).toBe(false);
    expect(parseEntry('weight', '1.234,5', 'kg', 'en-US').ok).toBe(false);
  });

  it('reports empty, invalid and out-of-range separately', () => {
    expect(parseEntry('weight', '', 'kg', 'en-US')).toEqual({ ok: false, error: 'empty' });
    expect(parseEntry('weight', 'abc', 'kg', 'en-US')).toEqual({ ok: false, error: 'invalid' });
    expect(parseEntry('weight', '5', 'kg', 'en-US')).toEqual({ ok: false, error: 'range' });
    expect(parseEntry('weight', '900', 'kg', 'en-US')).toEqual({ ok: false, error: 'range' });
  });

  it('checks the range in the entered unit', () => {
    expect(parseEntry('weight', '170', 'lb', 'en-US').ok).toBe(true);
    expect(parseEntry('weight', '30', 'lb', 'en-US').ok).toBe(false);
    expect(parseEntry('waist', '32', 'in', 'en-US').ok).toBe(true);
    expect(parseEntry('waist', '3', 'in', 'en-US').ok).toBe(false);
    expect(parseEntry('bodyFat', '18,5', 'percent', 'de-DE')).toEqual({ ok: true, value: 18.5 });
  });

  it('rounds to two decimals', () => {
    expect(parseEntry('weight', '72.456', 'kg', 'en-US')).toEqual({ ok: true, value: 72.46 });
  });

  it('pre-fills without grouping and with the locale separator', () => {
    expect(formatForInput(1234.5, 'en-US')).toBe('1234.5');
    expect(formatForInput(72.5, 'de-DE')).toBe('72,5');
  });

  it('words each error from the kind and unit', () => {
    expect(entryErrorMessage('weight', 'empty', 'kg')).toBe('Enter a weight.');
    expect(entryErrorMessage('weight', 'invalid', 'kg')).toBe('Enter a number, like 72.5.');
    expect(entryErrorMessage('weight', 'invalid', 'kg', 'de-DE')).toBe(
      'Enter a number, like 72,5.',
    );
    expect(entryErrorMessage('weight', 'range', 'kg', 'en-US')).toBe(
      'Enter a weight between 20 kg and 500 kg.',
    );
    expect(entryErrorMessage('bodyFat', 'range', 'percent', 'en-US')).toContain('%');
  });

  it('picks the unit of each kind from the settings', () => {
    const units = { mass: 'lb', length: 'in' } as const;
    expect(unitForKind('weight', units)).toBe('lb');
    expect(unitForKind('bodyFat', units)).toBe('percent');
    expect(unitForKind('hips', units)).toBe('in');
    expect(plausibleRange('weight', 'lb').min).toBeGreaterThan(40);
  });

  it('converts through kilograms and centimetres', () => {
    expect(massToKg(220.46, 'lb')).toBeCloseTo(100, 1);
    expect(massToKg(80, 'kg')).toBe(80);
    expect(lengthToCm(10, 'in')).toBeCloseTo(25.4, 5);
    expect(lengthToCm(80, 'cm')).toBe(80);
    expect(
      valueInUnit({ kind: 'weight', measure: { value: 176.37, unit: 'lb' } }, 'kg'),
    ).toBeCloseTo(80, 1);
    expect(valueInUnit({ kind: 'waist', measure: { value: 80, unit: 'cm' } }, 'in')).toBeCloseTo(
      31.5,
      1,
    );
    expect(
      valueInUnit({ kind: 'bodyFat', measure: { value: 18.2, unit: 'percent' } }, 'percent'),
    ).toBe(18.2);
  });

  it('turns a day and a time into an epoch and back', () => {
    const at = loggedAtOf('2026-12-06', '07:30');
    expect(at).not.toBeNull();
    expect(timeInputOf(at as number)).toBe('07:30');
    expect(loggedAtOf('2026-12-06', '25:00')).toBeNull();
    expect(loggedAtOf('nope', '07:30')).toBeNull();
  });
});

describe('outlier check', () => {
  it('never prompts for the first weigh-in', () => {
    expect(checkOutlier(90, 'kg', undefined)).toBeNull();
  });

  it('prompts above 2.5 kg from the trend and reports the signed gap', () => {
    const check = checkOutlier(84.2, 'kg', 78.4);
    expect(check?.diffKg).toBeCloseTo(5.8, 5);
    expect(check?.trendKg).toBe(78.4);
  });

  it('does not prompt for an ordinary day', () => {
    expect(checkOutlier(79.1, 'kg', 78.4)).toBeNull();
  });

  it('compares in kilograms when the entry is in pounds', () => {
    expect(checkOutlier(185.6, 'lb', 78.4)).not.toBeNull();
    expect(checkOutlier(173, 'lb', 78.4)).toBeNull();
  });

  it('words the prompt as the spec asks', () => {
    const check = checkOutlier(84.2, 'kg', 78.4);
    if (check === null) throw new Error('expected an outlier');
    expect(outlierMessage(check, 'kg', 'en-US')).toBe(
      '84.2 kg is 5.8 kg above your recent trend (78.4 kg). Is this right, or would you like to exclude it from your trend?',
    );
  });

  it('says below for a low entry', () => {
    const check = checkOutlier(72, 'kg', 78.4);
    if (check === null) throw new Error('expected an outlier');
    expect(outlierMessage(check, 'kg', 'en-US')).toContain('below your recent trend');
  });
});

describe('weekly rate', () => {
  it('is null with no points', () => {
    expect(weeklyRateKgOf([])).toBeNull();
  });

  it('is null with one weigh-in', () => {
    expect(weeklyRateKgOf([point('2026-12-06', 80)])).toBeNull();
  });

  it('is null with fewer than eight days of history', () => {
    expect(
      weeklyRateKgOf([
        point('2026-12-01', 80),
        point('2026-12-03', 79.8),
        point('2026-12-07', 79.6),
      ]),
    ).toBeNull();
  });

  it('uses the point exactly seven days back', () => {
    const rate = weeklyRateKgOf([point('2026-11-30', 81), point('2026-12-07', 80)]);
    expect(rate).toBeCloseTo(-1, 5);
  });

  it('uses the latest point at least seven days back across a gap', () => {
    // Nothing between 11-20 and 12-05: the nearest older point is 11-20, 16 days before 12-06.
    const rate = weeklyRateKgOf([
      point('2026-11-10', 85),
      point('2026-11-20', 82),
      point('2026-12-06', 80),
    ]);
    expect(rate).toBeCloseTo((-2 / 16) * 7, 4);
  });

  it('wraps into the public contract', () => {
    const trend = toWeightTrend([point('2026-11-29', 81), point('2026-12-06', 80.6)]);
    expect(Object.keys(trend).sort()).toEqual(['latest', 'points', 'weeklyRateKg']);
    expect(trend.latest?.day).toBe('2026-12-06');
    expect(trend.weeklyRateKg).toBeCloseTo(-0.4, 5);
    const empty = toWeightTrend([]);
    expect(empty).toEqual({ points: [], latest: undefined, weeklyRateKg: null });
  });
});

describe('text', () => {
  it('summarises the trend in plain words', () => {
    expect(trendSummary(point('2026-12-06', 81.4), -0.3, 'kg', 'en-US')).toBe(
      'Trend 81.4 kg, down 0.3 kg in 7 days',
    );
    expect(trendSummary(point('2026-12-06', 81.4), 0.34, 'kg', 'en-US')).toBe(
      'Trend 81.4 kg, up 0.3 kg in 7 days',
    );
    expect(trendSummary(point('2026-12-06', 81.4), 0.01, 'kg', 'en-US')).toBe(
      'Trend 81.4 kg, no change in 7 days',
    );
    expect(trendSummary(point('2026-12-06', 81.4), null, 'kg', 'en-US')).toBe('Trend 81.4 kg');
    expect(trendSummary(undefined, null, 'kg')).toBe('');
  });

  it('shows pounds when asked', () => {
    expect(trendSummary(point('2026-12-06', 80), -0.5, 'lb', 'en-US')).toContain('lb');
    expect(weightText(80, 'lb', 'en-US')).toBe('176.4 lb');
    expect(weeklyRateText(-0.35, 'kg', 'en-US')).toBe('\u22120.35 kg/wk');
  });

  it('labels photos with the pose and the long date', () => {
    expect(photoLabel('2026-12-01', 'front', 'en-US')).toBe('Front photo, December 1, 2026');
  });

  it.each(['', '2026-12', '2026-13-40', 'not a day'])(
    'reads %j as Undated instead of throwing',
    (day) => {
      expect(longDate(day, 'en-US')).toBe('Undated');
      expect(photoLabel(day, 'side', 'en-US')).toBe('Side photo, Undated');
    },
  );

  it('formats a valid day in the given locale', () => {
    expect(longDate('2026-12-01', 'en-US')).toBe('December 1, 2026');
    expect(longDate('2026-12-01', 'de-DE')).toBe('1. Dezember 2026');
  });

  it('shows each measurement in the user units', () => {
    const units = { mass: 'kg', length: 'in' } as const;
    expect(
      metricValueText({ kind: 'waist', measure: { value: 81.3, unit: 'cm' } }, units, 'en-US'),
    ).toContain('in');
    expect(
      metricValueText(
        { kind: 'bodyFat', measure: { value: 18.25, unit: 'percent' } },
        units,
        'en-US',
      ),
    ).toBe('18.3%');
    expect(
      metricValueText({ kind: 'weight', measure: { value: 176.4, unit: 'lb' } }, units, 'en-US'),
    ).toBe('80.0 kg');
  });
});

describe('Navy estimate text', () => {
  it('always shows exactly one decimal, in the device number format', () => {
    expect(navyPctText(20, 'en-US')).toBe('20.0');
    expect(navyPctText(20.04, 'en-US')).toBe('20.0');
    expect(navyPctText(18.5, 'en-US')).toBe('18.5');
    expect(navyPctText(20, 'de-DE')).toBe('20,0');
  });
});

describe('Navy estimate eligibility', () => {
  const today = '2026-12-06';
  const female = { equationSex: 'female', birthYearMonth: '1990-05', heightCm: 168 } as const;

  it('is offered to an adult with an equation sex and a height', () => {
    const e = navyEligibility(female, today);
    expect(e).toMatchObject({ eligible: true, needsHips: true, equationSex: 'female' });
    expect(navyEligibility({ ...female, equationSex: 'male' }, today)).toMatchObject({
      eligible: true,
      needsHips: false,
    });
  });

  it('is hidden for neither, an unset sex, under 18 and missing inputs', () => {
    expect(navyEligibility({ ...female, equationSex: 'neither' }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, equationSex: null }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, birthYearMonth: '2010-01' }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, birthYearMonth: null }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, heightCm: null }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, heightCm: 99.9 }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, heightCm: 275.1 }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, heightCm: 17 }, today).eligible).toBe(false);
    expect(navyEligibility({ ...female, heightCm: 100 }, today).eligible).toBe(true);
    expect(navyEligibility({ ...female, heightCm: 275 }, today).eligible).toBe(true);
  });

  it('is offered from the 18th birthday', () => {
    expect(navyEligibility({ ...female, birthYearMonth: '2008-12' }, today).eligible).toBe(true);
    expect(navyEligibility({ ...female, birthYearMonth: '2009-01' }, today).eligible).toBe(false);
  });

  it('estimates from typed centimetres and inches alike', () => {
    const e = navyEligibility(female, today);
    const cm = estimateNavy(e, { waist: '80', neck: '32', hips: '98' }, 'cm', 'en-US');
    expect(cm.ok).toBe(true);
    if (cm.ok) {
      expect(cm.pct).toBeGreaterThan(10);
      expect(cm.pct).toBeLessThan(45);
      expect(cm.pct * 10).toBeCloseTo(Math.round(cm.pct * 10), 5);
    }
    const inch = estimateNavy(e, { waist: '31.5', neck: '12.6', hips: '38.6' }, 'in', 'en-US');
    expect(inch.ok).toBe(true);
    if (cm.ok && inch.ok) expect(Math.abs(cm.pct - inch.pct)).toBeLessThan(0.6);
  });

  it('names the first missing field and ignores hips for the male equation', () => {
    const e = navyEligibility(female, today);
    expect(estimateNavy(e, { waist: '', neck: '32', hips: '98' }, 'cm')).toEqual({
      ok: false,
      error: 'waist',
    });
    expect(estimateNavy(e, { waist: '80', neck: 'x', hips: '98' }, 'cm')).toEqual({
      ok: false,
      error: 'neck',
    });
    expect(estimateNavy(e, { waist: '80', neck: '32', hips: '' }, 'cm')).toEqual({
      ok: false,
      error: 'hips',
    });
    const male = navyEligibility({ ...female, equationSex: 'male' }, today);
    expect(estimateNavy(male, { waist: '90', neck: '38', hips: '' }, 'cm').ok).toBe(true);
  });

  it('gives no estimate when not eligible', () => {
    const none = navyEligibility({ ...female, equationSex: 'neither' }, today);
    expect(estimateNavy(none, { waist: '80', neck: '32', hips: '98' }, 'cm')).toEqual({
      ok: false,
      error: 'result',
    });
  });
});

describe('photos helpers', () => {
  it('fits an image inside the long edge and never upscales', () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3000, 4000, 2048)).toEqual({ width: 1536, height: 2048 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10000, 1, 320)).toEqual({ width: 320, height: 1 });
  });

  it('finds the trend weight on or before a day', () => {
    const points = [point('2026-12-01', 80), point('2026-12-03', 79.5)];
    expect(trendWeightOn(points, '2026-11-30')).toBeUndefined();
    expect(trendWeightOn(points, '2026-12-02')).toBe(80);
    expect(trendWeightOn(points, '2026-12-05')).toBe(79.5);
  });

  it('labels a compare photo and leaves the weight out in Numbers-light', () => {
    const photo = {
      id: 'p1',
      day: '2026-12-03',
      takenAt: 0,
      pose: 'front',
      blob: new Blob(),
      thumb: new Blob(),
      width: 1,
      height: 1,
    } as const;
    const points = [point('2026-12-01', 80)];
    expect(compareLabel(photo, points, false, 'kg', 'en-US')).toBe(
      'December 3, 2026 \u00b7 Front \u00b7 80.0 kg',
    );
    const light = compareLabel(photo, points, true, 'kg', 'en-US');
    expect(light).toBe('December 3, 2026 \u00b7 Front');
    expect(light).not.toMatch(/kg|\d+\.\d/);
    expect(compareLabel(photo, [], false, 'kg', 'en-US')).toBe('December 3, 2026 \u00b7 Front');
  });
});
