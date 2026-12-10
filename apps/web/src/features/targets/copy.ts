/**
 * Copy that more than one screen shows (docs/design/content.md §3.2). Pure strings, so `features/targets/index.ts` can
 * export them to onboarding without pulling in the editor.
 */
export const UNDER_18_NOTICE =
  "Because you're under 18, Castiron turns off weight-loss and weight-gain targets. You can log workouts, build strength, and track food without calorie deficits.";

export const WB6_DISCLAIMER =
  'Not medical advice. Targets and scores are general wellness estimates, not clinical guidance. Talk with a clinician before changing your diet or training if you have diabetes, kidney disease, a history of eating disorders, or take GLP-1 or blood-sugar medication.';

export const LOW_BMI_NOTICE =
  "Weight-loss targets and goal weights below BMI 18.5 aren't offered; choose Maintain or adjust your goal weight.";

export const LIFE_STAGE_GOAL_NOTICE =
  'Pregnancy & lactation mode turns off weight-loss targets. You can maintain or just track.';

export const INVALID_TARGETS_NOTICE =
  "Castiron couldn't compute targets from your current data. Check your details above.";

export const NUMBERS_LIGHT_GOAL_NOTICE =
  'Numbers-light mode is on, so weight and energy goals are off. You can maintain or just track.';

export const READ_ONLY_NOTICE = 'Update Castiron to edit this';

export const BELOW_BMR_NOTICE =
  'This target is lower than the energy your body uses at rest. Consider a higher target or talk to a clinician.';

export const ACTIVITY_LEVEL_UNUSED_NOTE = 'Not used while Low PAL + 50% of logged exercise is on.';

export const WARNING_COPY = {
  macroEnergyMismatch: "Your protein, carbs and fat don't add up to your energy target.",
  proteinBelowMinimum: 'Your protein is below the usual minimum for your body weight.',
  fatBelowMinimum: 'Your fat is below the usual minimum for your energy target.',
} as const;
