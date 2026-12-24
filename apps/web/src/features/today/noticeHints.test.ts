import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FIRST_CHECK_IN_MIN_DAYS as CORE_FIRST_CHECK_IN_MIN_DAYS,
  GOAL_RULE,
  LOW_INTAKE_RULE,
  dayTotals,
  lowIntakeCheckIn,
} from '@castiron/core/nutrition';
import { SETTINGS_DEFAULTS, SINGLETON_IDS, TARGETS_DEFAULTS } from '@castiron/core/schema';
import { closeDb, deleteDatabase, ensureMeta, fillBootSnapshot, getDb, put } from '@/db';
import {
  KIT_CHECK_INTERVAL_MS as ACCOUNT_KIT_CHECK_INTERVAL_MS,
  contributions as accountContributions,
} from '@/features/account';
import { contributions as bodyContributions } from '@/features/body';
import { contributions as nutritionContributions } from '@/features/nutrition';
import { contributions as onboardingContributions } from '@/features/onboarding';
import { contributions as progressContributions } from '@/features/progress';
import { contributions as settingsContributions } from '@/features/settings';
import { contributions as targetsContributions } from '@/features/targets';
import { contributions as trainingContributions } from '@/features/training';
import { addDays, todayDay } from '@/lib/dates';
import { TODAY_NOTICE_CARD_IDS, TODAY_RAIL_CARD_IDS } from './layout';
import {
  CONSECUTIVE_DAYS,
  FIRST_CHECK_IN_MIN_DAYS,
  GOAL_FLOORS,
  KIT_CHECK_INTERVAL_MS,
  MIN_LOGGED_DAYS,
  ROLLING_DAYS,
  computeTodayNoticeHints,
} from './noticeHints';
import { isTodayNoticeCard } from './todayCardsStorage';

const ALL_REGISTERED_TODAY_CARDS = [
  accountContributions,
  bodyContributions,
  nutritionContributions,
  onboardingContributions,
  progressContributions,
  settingsContributions,
  targetsContributions,
  trainingContributions,
].flatMap((contrib) => contrib.todayCards ?? []);

describe('Today layout & notice-hint card IDs against feature registries', () => {
  it('has every registered Today card report when it has read (TODAY-STILL)', () => {
    const cards = [
      accountContributions,
      bodyContributions,
      nutritionContributions,
      progressContributions,
      settingsContributions,
      targetsContributions,
      trainingContributions,
    ].flatMap((feature) => feature.todayCards ?? []);
    expect(cards.filter((card) => card.awaitsData !== true).map((card) => card.id)).toEqual([]);
  });

  it('matches every notice hint ID and layout rail ID to a registered Today card', () => {
    const registeredById = new Map(ALL_REGISTERED_TODAY_CARDS.map((card) => [card.id, card]));

    for (const noticeId of TODAY_NOTICE_CARD_IDS) {
      const card = registeredById.get(noticeId);
      expect(card, `Notice hint ID "${noticeId}" is not registered in any feature`).toBeDefined();
      expect(
        card ? isTodayNoticeCard(card) : false,
        `Notice hint ID "${noticeId}" must have order < 20`,
      ).toBe(true);
    }

    // Every registered notice card (order < 20) must be accounted for in TODAY_NOTICE_CARD_IDS.
    const registeredNoticeIds = ALL_REGISTERED_TODAY_CARDS.filter((card) =>
      isTodayNoticeCard(card),
    ).map((card) => card.id);
    expect([...TODAY_NOTICE_CARD_IDS].sort()).toEqual(registeredNoticeIds.sort());

    for (const railId of TODAY_RAIL_CARD_IDS) {
      const card = registeredById.get(railId);
      expect(card, `Rail layout ID "${railId}" is not registered in any feature`).toBeDefined();
      expect(
        card ? isTodayNoticeCard(card) : true,
        `Rail card ID "${railId}" must be a non-notice card (order >= 20)`,
      ).toBe(false);
    }
  });
});

async function freshDb() {
  closeDb();
  await deleteDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  return db;
}

describe('computeTodayNoticeHints', () => {
  beforeEach(async () => {
    await freshDb();
    window.localStorage.clear();
  });

  afterEach(async () => {
    window.localStorage.clear();
    closeDb();
    await deleteDatabase();
  });

  it('predicts checkin.due when an adaptive weekly check-in is due', async () => {
    const today = todayDay();
    await put('settings', {
      ...structuredClone(SETTINGS_DEFAULTS),
      id: SINGLETON_IDS.settings,
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
      profile: {
        ...structuredClone(SETTINGS_DEFAULTS.profile),
        equationSex: 'male',
        birthYearMonth: '1994-05',
        heightCm: 178,
        activityPal: 1.55,
        lifeStage: 'none',
      },
    });
    await put('targets', {
      ...structuredClone(TARGETS_DEFAULTS),
      id: SINGLETON_IDS.targets,
      mode: 'adaptive',
      checkInWeekday: 0,
    });
    await put('checkIns', {
      id: '00000000-0000-4000-8000-000000000010',
      effectiveFrom: addDays(today, -20),
      kind: 'initial',
      goal: 'maintain',
      targets: { energyKcal: 2500, proteinG: 160, fatG: 80, carbsG: 280, fiberG: 35 },
      tdee: { estimateKcal: 2500, sdKcal: 150, source: 'formula' },
      inputs: { ruleVersion: 1 },
      note: '',
    });

    const db = getDb();
    const snapshot = await fillBootSnapshot(db);
    const hints = await computeTodayNoticeHints(db, snapshot);
    expect(hints.has('checkin.due')).toBe(true);
    expect(hints.has('targets.setup')).toBe(false);
    expect(hints.has('targets.lowIntake')).toBe(false);
  });

  it('predicts targets.lowIntake when 7-day average intake stays below floor for two weeks, and respects snooze', async () => {
    const today = todayDay();
    await put('settings', {
      ...structuredClone(SETTINGS_DEFAULTS),
      id: SINGLETON_IDS.settings,
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
      profile: {
        ...structuredClone(SETTINGS_DEFAULTS.profile),
        equationSex: 'female',
        birthYearMonth: '1990-03',
        heightCm: 165,
        activityPal: 1.55,
        lifeStage: 'none',
      },
    });
    await put('targets', {
      ...structuredClone(TARGETS_DEFAULTS),
      id: SINGLETON_IDS.targets,
      mode: 'static',
    });
    for (let offset = -22; offset <= 0; offset += 1) {
      await put('diaryEntries', {
        id: `00000000-0000-4000-8000-${String(1000 + offset + 30).padStart(12, '0')}`,
        day: addDays(today, offset),
        loggedAt: Date.now(),
        sectionId: null,
        group: null,
        note: '',
        flags: { checkLabel: false, estimated: false },
        foodKey: null,
        source: 'quick',
        name: 'Quick add',
        brand: null,
        qty: 1,
        unit: 'serving',
        portionLabel: null,
        per: null,
        resolvedQty: null,
        portions: [],
        totals: { energyKcal: 800 },
      });
    }

    const db = getDb();
    const snapshot = await fillBootSnapshot(db);
    const hints = await computeTodayNoticeHints(db, snapshot);
    expect(hints.has('targets.lowIntake')).toBe(true);

    window.localStorage.setItem('castiron.lowIntake.snoozedUntil', addDays(today, 14));
    const snoozedHints = await computeTodayNoticeHints(db, snapshot);
    expect(snoozedHints.has('targets.lowIntake')).toBe(false);
  });

  it('matches core dayTotals + lowIntakeCheckIn by skipping negative kcal entries (N9 parity)', async () => {
    const today = todayDay();
    await put('settings', {
      ...structuredClone(SETTINGS_DEFAULTS),
      id: SINGLETON_IDS.settings,
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
      profile: {
        ...structuredClone(SETTINGS_DEFAULTS.profile),
        equationSex: 'female',
        birthYearMonth: '1990-03',
        heightCm: 165,
        activityPal: 1.55,
        lifeStage: 'none',
      },
    });
    await put('targets', {
      ...structuredClone(TARGETS_DEFAULTS),
      id: SINGLETON_IDS.targets,
      mode: 'static',
    });
    const db = getDb();
    const windowDays = LOW_INTAKE_RULE.rollingDays + LOW_INTAKE_RULE.consecutiveDays - 1;
    const entriesByDay = new Map<string, { totals: { energyKcal: number } }[]>();
    for (let offset = -(windowDays - 1); offset <= 0; offset += 1) {
      const day = addDays(today, offset);
      // Every day has a 1400 kcal entry plus a corrupted negative -900 kcal entry:
      // core dayTotals skips negative values (making the day's energyKcal unknown -> null),
      // whereas naively summing would compute 500 kcal (< 1200 floor) and falsely trigger lowIntake.
      const dayEntries = [{ totals: { energyKcal: 1400 } }, { totals: { energyKcal: -900 } }];
      entriesByDay.set(day, dayEntries);
      for (const [idx, entry] of dayEntries.entries()) {
        const id = `00000000-0000-4000-8000-${String(2000 + (offset + 30) * 10 + idx).padStart(12, '0')}`;
        await put('diaryEntries', {
          id,
          day,
          loggedAt: Date.now(),
          sectionId: null,
          group: null,
          note: '',
          flags: { checkLabel: false, estimated: false },
          foodKey: null,
          source: 'quick',
          name: `Entry ${String(idx)}`,
          brand: null,
          qty: 1,
          unit: 'serving',
          portionLabel: null,
          per: null,
          resolvedQty: null,
          portions: [],
          totals: { energyKcal: Math.max(0, entry.totals.energyKcal) },
        });
        if (entry.totals.energyKcal < 0) {
          await db.diaryEntries.update(id, { totals: entry.totals });
        }
      }
    }

    const coreIntake = [...entriesByDay.entries()].map(([day, list]) => {
      const aggregated = dayTotals(list);
      return {
        day,
        energyKcal: aggregated.totals.energyKcal ?? null,
        entryCount: aggregated.entryCount,
        complete: null,
      };
    });
    const coreExpected = lowIntakeCheckIn(today, coreIntake, GOAL_RULE.floors.female);
    expect(coreExpected).toBe(false);

    const snapshot = await fillBootSnapshot(db);
    const hints = await computeTodayNoticeHints(db, snapshot);
    expect(hints.has('targets.lowIntake')).toBe(coreExpected);
  });

  it('keeps copied rule constants equal to core nutrition and account kitCheck exports (N11)', () => {
    expect(ROLLING_DAYS).toBe(LOW_INTAKE_RULE.rollingDays);
    expect(MIN_LOGGED_DAYS).toBe(LOW_INTAKE_RULE.minimumLoggedDays);
    expect(CONSECUTIVE_DAYS).toBe(LOW_INTAKE_RULE.consecutiveDays);
    expect(FIRST_CHECK_IN_MIN_DAYS).toBe(CORE_FIRST_CHECK_IN_MIN_DAYS);
    expect(GOAL_FLOORS).toEqual(GOAL_RULE.floors);
    expect(KIT_CHECK_INTERVAL_MS).toBe(ACCOUNT_KIT_CHECK_INTERVAL_MS);
  });
});
