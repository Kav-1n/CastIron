import { describe, expect, it } from 'vitest';
import { emptyDraft, type OnboardingDraft } from './draft';
import { goalRestriction, shownGoal } from './goal';

const today = '2026-06-15';

function draft(overrides: Partial<OnboardingDraft> = {}, lifeStage = 'none'): OnboardingDraft {
  const base = emptyDraft('en-US');
  return {
    ...base,
    numbersLight: false,
    profile: { ...base.profile, birthYear: 1990, birthMonth: 1, lifeStage: lifeStage as never },
    ...overrides,
  };
}

describe('goalRestriction', () => {
  it('is null for an adult without a life stage or Numbers-light', () => {
    expect(goalRestriction(draft(), today)).toBeNull();
  });

  it('names under 18, a life stage and Numbers-light', () => {
    const young = draft();
    expect(
      goalRestriction(
        { ...young, profile: { ...young.profile, birthYear: 2012, birthMonth: 1 } },
        today,
      ),
    ).toBe('under18');
    expect(goalRestriction(draft({}, 'pregnancyT2'), today)).toBe('lifeStage');
    expect(goalRestriction(draft({ numbersLight: true }), today)).toBe('numbersLight');
  });
});

describe('shownGoal', () => {
  it('keeps Lose and Gain for an unrestricted draft', () => {
    expect(shownGoal(draft({ goal: 'lose' }), today)).toBe('lose');
    expect(shownGoal(draft({ goal: 'gain' }), today)).toBe('gain');
  });

  it('turns a stale Lose or Gain into Maintain once the draft is restricted', () => {
    expect(shownGoal(draft({ goal: 'lose' }, 'pregnancyT2'), today)).toBe('maintain');
    expect(shownGoal(draft({ goal: 'gain' }, 'lactation0to6'), today)).toBe('maintain');
    expect(shownGoal(draft({ goal: 'lose', numbersLight: true }), today)).toBe('maintain');
  });

  it('leaves Maintain and Just track alone when restricted', () => {
    expect(shownGoal(draft({ goal: 'track' }, 'pregnancyT2'), today)).toBe('track');
    expect(shownGoal(draft({ goal: 'maintain' }, 'pregnancyT2'), today)).toBe('maintain');
  });
});
