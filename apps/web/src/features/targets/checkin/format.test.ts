import { describe, expect, it } from 'vitest';
import { kcalToKj, TDEE_RULE } from '@castiron/core/nutrition';
import { clampCopy } from './copy';
import { effectiveDayText, weeklyRateText } from './ProposalCards';

describe('effectiveDayText (the "Effective from today (…)" date)', () => {
  it('is the month and day only, in the locale, with no weekday left over', () => {
    expect(effectiveDayText('2026-12-07', 'en-US')).toBe('Dec 7');
    expect(effectiveDayText('2026-12-07', 'de-DE')).toBe('7. Dez.');
    expect(effectiveDayText('2026-12-07', 'fr-FR')).toBe('7 déc.');
    for (const locale of ['en-US', 'de-DE', 'fr-FR']) {
      expect(effectiveDayText('2026-12-07', locale)).not.toMatch(/Mon|Mo\.|lun/);
    }
  });
});

describe('weeklyRateText (content.md §2.1)', () => {
  it('is signed, has two decimals and ends in /wk', () => {
    expect(weeklyRateText(-0.35, 'kg', 'en-US')).toBe('−0.35 kg/wk');
    expect(weeklyRateText(0.5, 'kg', 'en-US')).toBe('+0.50 kg/wk');
    expect(weeklyRateText(0.5, 'lb', 'en-US')).toBe('+1.10 lb/wk');
    expect(weeklyRateText(-0.35, 'kg', 'de-DE')).toBe('−0,35 kg/wk');
  });

  it('says so while loading or without enough weigh-ins', () => {
    expect(weeklyRateText(undefined, 'kg')).toBe('…');
    expect(weeklyRateText(null, 'kg')).toBe('Not enough weigh-ins yet');
  });
});

describe('clampCopy', () => {
  it('names the core minimum step in the energy unit', () => {
    expect(TDEE_RULE.minWeeklyLimitKcal).toBe(100);
    expect(clampCopy('kcal')).toBe('Changes are limited to ±max(100 kcal, 5%) a week.');
    expect(clampCopy('kj')).toContain(`${Math.round(kcalToKj(TDEE_RULE.minWeeklyLimitKcal))} kJ`);
    expect(clampCopy('kj')).not.toContain('kcal');
  });
});
