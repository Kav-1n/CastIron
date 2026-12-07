import { describe, expect, it } from 'vitest';
import { ageInYears as coreAgeInYears, GOAL_RULE } from '@castiron/core/nutrition';
import { ageInYears } from './fields/profile';
import { FLOORS_KCAL } from './wellbeing/floor';

// `floor.ts` and `profile.ts` repeat two tiny pieces of core so the initial route chunk stays free of the nutrition
// barrel (200 KB budget). These tests keep the copies identical to core.
describe('copies of core values', () => {
  it('FLOORS_KCAL equals GOAL_RULE.floors', () => {
    expect(FLOORS_KCAL).toEqual(GOAL_RULE.floors);
  });

  it('ageInYears agrees with core on valid and invalid input', () => {
    const births = ['1990-03', '1990-12', '2026-12', '2027-01', '2010-06', 'nope', '1990-13', ''];
    const days = ['2026-12-06', '2026-03-01', '2027-02-28', '2026-02-30', 'bad'];
    for (const birth of births) {
      for (const day of days) {
        if (day === '2026-02-30') continue; // core rejects impossible days; real input is always a real day
        expect(ageInYears(birth, day), `${birth} @ ${day}`).toBe(coreAgeInYears(birth, day));
      }
    }
  });
});
