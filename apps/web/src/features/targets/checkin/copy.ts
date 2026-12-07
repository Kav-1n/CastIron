/**
 * The words of the weekly check-in (TG-2, TG-3, TG-7, WB-2, WB-4). Pure strings and tiny formatters: nothing here
 * imports the database, so the eager commands and the lazy page can share it.
 */
import { kcalToKj, LIFE_STAGE_KCAL, TDEE_RULE, type LifeStage } from '@castiron/core/nutrition';
import type { EnergyUnit } from '@castiron/core/schema';
import { formatDayHeading } from '@/lib/dates';
import { formatEnergy, formatUncertainty } from '@/lib/format';

export const CHECK_IN_TITLE = 'Weekly check-in';
export const NOT_ADAPTIVE_COPY = 'Adaptive check-ins run when Target Mode is set to Adaptive';
export const LOW_BMI_COPY =
  'Weight-loss targets pause at BMI 18.5 or below. Switch to Maintain on Targets.';
export const INVALID_SPLIT_COPY = 'Your custom split no longer fits the new energy target.';
export const INVALID_GENERIC_COPY =
  "Castiron couldn't compute a check-in from your current data. Check your details on Targets.";
export const NUMBERS_LIGHT_PAUSE_COPY =
  'Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume.';
export const ALREADY_CHECKED_IN_COPY = "You've already checked in this week.";
export const CHECK_IN_LOADING_COPY = 'Your weekly check-in is still loading.';
export const CHECK_IN_BUSY_COPY = 'Your check-in is being saved.';
export const NO_EARLIER_TARGETS_COPY = 'There are no earlier targets to keep.';
export const NEEDS_WEIGHT_COPY =
  'Add a weigh-in so Castiron can work out your trend weight. Then your weekly check-in can start.';
export const WARM_UP_TITLE = 'Adaptive expenditure is warming up';
export const PAST_DAYS_COPY = 'Past days keep earlier targets.';
export const SAVE_ERROR_COPY = "Couldn't save your check-in. Nothing was changed. Try again.";
export const UNDO_ERROR_COPY = "Couldn't undo the check-in. Try again.";
/** The weekly clamp of the published targets, with core's minimum step in the user's energy unit (100 kcal / 418 kJ). */
export function clampCopy(unit: EnergyUnit): string {
  return `Changes are limited to ±max(${formatEnergy(TDEE_RULE.minWeeklyLimitKcal, unit)}, 5%) a week.`;
}
export const BREAK_COPY =
  '12 weeks in a deficit — consider a 1–2 week maintenance break to support recovery and training output.';

/** The BMR caution of the targets editor (its copy is private to `TargetsEditor.tsx`, so it is repeated here). */
export const BELOW_BMR_NOTICE =
  'This target is lower than the energy your body uses at rest. Consider a higher target or talk to a clinician.';

export const WARNING_COPY = {
  macroEnergyMismatch: "Your protein, carbs and fat don't add up to your energy target.",
  proteinBelowMinimum: 'Your protein is below the usual minimum for your body weight.',
  fatBelowMinimum: 'Your fat is below the usual minimum for your energy target.',
} as const;

/** The unsafe reasons `decideCheckIn` can return, one plain line each (nothing is written when one applies). */
export const UNSAFE_REASON_COPY = {
  adultTargetsOnly: 'Targets are turned off for people under 18.',
  invalidTargets: 'Your earlier targets are not valid numbers.',
  belowMinimum: 'Your earlier targets are below the minimum Castiron suggests.',
  lifeStage: 'Your earlier targets are below the pregnancy and lactation minimum.',
  adaptiveOnly: 'Keeping targets only applies in Adaptive mode.',
} as const;
export type UnsafeReasonKey = keyof typeof UNSAFE_REASON_COPY;

export function unsafeLine(reason: string): string {
  return Object.hasOwn(UNSAFE_REASON_COPY, reason)
    ? UNSAFE_REASON_COPY[reason as UnsafeReasonKey]
    : 'These targets were not saved because they are not safe.';
}

/** `Sun, Dec 6`: a weekday and date, never the relative `Today ·` prefix. */
export function plainDay(day: string): string {
  return formatDayHeading(day, { today: '1900-01-01' });
}

/** `2,721 ± 85 kcal` (or kJ), the expenditure with its range. */
export function formatRange(kcal: number, sdKcal: number, unit: EnergyUnit): string {
  return unit === 'kj'
    ? formatUncertainty(kcalToKj(kcal), kcalToKj(sdKcal), 'kJ')
    : formatUncertainty(kcal, sdKcal, 'kcal');
}

const STAGE_WORDS: Readonly<Record<LifeStage, string>> = {
  none: '',
  pregnancyT1: 'trimester 1',
  pregnancyT2: 'trimester 2',
  pregnancyT3: 'trimester 3',
  lactation0to6: 'lactation, 0–6 months',
  lactation7to12: 'lactation, 7–12 months',
};

/**
 * content.md §3.2 "Pregnancy & lactation mode" notice, with the increment of the user's own stage. Without numbers
 * (Numbers-light, or no increment at the stage) the clause about the increment is left out.
 */
export function lifeStageNotice(stage: LifeStage, unit: EnergyUnit, withNumbers: boolean): string {
  const increment = LIFE_STAGE_KCAL[stage];
  const clause =
    withNumbers && increment > 0
      ? `, and your energy estimate includes IOM stage increments (+${formatEnergy(increment, unit)} for ${STAGE_WORDS[stage]})`
      : '';
  return `Pregnancy & lactation mode is on. Weight-loss targets are disabled${clause}. Follow your clinician's guidance for weight gain.`;
}

export const LIFE_STAGE_FORMULA_COPY =
  'Adaptive expenditure pauses in this mode, so your targets use the formula estimate.';
