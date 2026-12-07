import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_GAIN_RATE,
  DEFAULT_LOSE_RATE,
  DRAFT_KEY,
  clearDraft,
  defaultGoalFor,
  defaultUnitsForLanguage,
  emptyDraft,
  goalOf,
  rateFor,
  readDraft,
  wantsTargets,
  writeDraft,
} from './draft';

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe('defaultUnitsForLanguage', () => {
  it('uses US units for en-US and metric everywhere else', () => {
    expect(defaultUnitsForLanguage('en-US')).toEqual({
      mass: 'lb',
      length: 'in',
      volume: 'floz',
      energy: 'kcal',
    });
    expect(defaultUnitsForLanguage('en-GB')).toEqual({
      mass: 'kg',
      length: 'cm',
      volume: 'ml',
      energy: 'kcal',
    });
    expect(defaultUnitsForLanguage('de')).toEqual({
      mass: 'kg',
      length: 'cm',
      volume: 'ml',
      energy: 'kcal',
    });
    expect(defaultUnitsForLanguage(undefined)).toEqual({
      mass: 'kg',
      length: 'cm',
      volume: 'ml',
      energy: 'kcal',
    });
  });
});

describe('the stored draft', () => {
  it('round-trips through sessionStorage and is cleared on finish', () => {
    const draft = { ...emptyDraft('en-GB'), focus: 'strength' as const, ratePctPerWeek: 0.75 };
    expect(readDraft()).toBeNull();
    writeDraft(draft);
    expect(readDraft()).toEqual(draft);
    clearDraft();
    expect(readDraft()).toBeNull();
  });

  it('starts over when the stored draft is damaged, never throwing', () => {
    window.sessionStorage.setItem(DRAFT_KEY, '{not json');
    expect(readDraft()).toBeNull();
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ focus: 'everything' }));
    expect(readDraft()).toBeNull();
  });
});

describe('goals', () => {
  it('pre-selects Just track for strength-focused users and Maintain otherwise', () => {
    expect(defaultGoalFor('strength')).toBe('track');
    expect(defaultGoalFor('both')).toBe('maintain');
    expect(defaultGoalFor('nutrition')).toBe('maintain');
    expect(goalOf(emptyDraft('en-GB'))).toBe('maintain');
    expect(goalOf({ ...emptyDraft('en-GB'), focus: 'strength' })).toBe('track');
    expect(goalOf({ ...emptyDraft('en-GB'), goal: 'gain' })).toBe('gain');
  });

  it('writes targets only with a profile and a goal other than Just track', () => {
    const base = emptyDraft('en-GB');
    expect(wantsTargets(base)).toBe(true);
    expect(wantsTargets({ ...base, goal: 'track' })).toBe(false);
    expect(wantsTargets({ ...base, skippedProfile: true })).toBe(false);
    expect(wantsTargets({ ...base, skippedGoal: true })).toBe(false);
  });

  it('keeps a rate inside the range of the chosen direction', () => {
    expect(rateFor('lose', 0.5)).toBe(0.5);
    expect(rateFor('lose', 1.5)).toBe(DEFAULT_LOSE_RATE);
    expect(rateFor('lose', 0.05)).toBe(DEFAULT_LOSE_RATE);
    expect(rateFor('gain', 0.25)).toBe(0.25);
    expect(rateFor('gain', 0.75)).toBe(DEFAULT_GAIN_RATE);
    expect(rateFor('gain', 0.05)).toBe(DEFAULT_GAIN_RATE);
  });
});
