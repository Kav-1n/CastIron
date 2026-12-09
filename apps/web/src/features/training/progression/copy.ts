/**
 * Centralized copy and reason formatter for Routines, Programs, Progression, Onboarding ON-3,
 * and PG-8 gym adaptation (`docs/design/content.md` §§1–4, §6; `docs/design/screens/train.md`;
 * `docs/task-specs/B6b-1.md`).
 *
 * Sentence case, calm training-partner voice, zero exclamation marks, WB-1/WB-2 compliant.
 * Exported formatter `formatSuggestionReason` is reused by B6b-2.
 */
import {
  toKg,
  type MassUnit,
  type Measure,
  type PlannedSet,
  type Suggestion,
} from '@castiron/core/schema';
import { formatMass, formatMeasureMass, formatNumber } from '@/lib/format';
import { SUBSTITUTE_REASON_LABELS } from '../copy';
import { PROGRESSION_RULE, type SubstitutionReason } from '@castiron/core/training';
import { READINESS_SHEET_DESCRIPTION, READINESS_SHEET_TITLE } from './readinessCopy';

// ----------------------------------------------------------------------------------------------------------
// Progression reason copy (binding — B6b-1 deliverable 5, exported for B6b-2)
// ----------------------------------------------------------------------------------------------------------

export interface FormatSuggestionReasonOptions {
  readonly suggestion: Suggestion | null | undefined;
  /** Last session's top working load (used to compute `{delta}` for `'increaseLoad'`). */
  readonly lastTopLoad?: Measure<MassUnit> | null | undefined;
  /** The slot's snapshotted planned sets (used to compute `{rpe}` = `10 - rir` of first working set). */
  readonly plannedSets?: readonly PlannedSet[] | undefined;
  /** Display unit for loads and deltas. */
  readonly massUnit: MassUnit;
  readonly locale?: string | undefined;
}

export const PROGRESSION_FALLBACK_HISTORY_COPY = 'Suggested from your training history';

function formatLoadMeasure(
  measure: Measure<MassUnit>,
  massUnit: MassUnit,
  locale?: string,
): string {
  if (measure.unit === massUnit) {
    return formatMeasureMass(measure, locale);
  }
  return formatMass(toKg(measure), massUnit, {
    precision: 'load',
    ...(locale ? { locale } : {}),
  });
}

function formatLoadDelta(
  suggestionLoad: Measure<MassUnit>,
  lastTopLoad: Measure<MassUnit> | null | undefined,
  massUnit: MassUnit,
  locale?: string,
): string {
  if (!lastTopLoad) {
    return formatLoadMeasure(suggestionLoad, massUnit, locale);
  }
  if (suggestionLoad.unit === massUnit && lastTopLoad.unit === massUnit) {
    const diff = Number((suggestionLoad.value - lastTopLoad.value).toPrecision(10));
    const positive = diff > 0 ? diff : Math.abs(diff);
    return formatMeasureMass({ value: positive, unit: massUnit }, locale);
  }
  const absKg = Math.abs(toKg(suggestionLoad) - toKg(lastTopLoad));
  return formatMass(absKg, massUnit, {
    precision: 'load',
    ...(locale ? { locale } : {}),
  });
}

/**
 * Extracts `10 - rir` from the first `kind: 'working'` planned set, or `null` when absent.
 * Matches the exact `targetRpe` passed to core `progression` (never reads a `progression.targetRpe` field).
 */
export function targetRpeFromPlannedSets(
  plannedSets: readonly PlannedSet[] | undefined,
): number | null {
  if (!plannedSets || plannedSets.length === 0) return null;
  const firstWorking = plannedSets.find((s) => s.kind === 'working');
  if (!firstWorking || firstWorking.rir === null || !Number.isFinite(firstWorking.rir)) {
    return null;
  }
  const rpe = Number((10 - firstWorking.rir).toPrecision(4));
  return rpe >= 0 && rpe <= 10 ? rpe : null;
}

/**
 * Formats a `Suggestion.reason` code into the binding 1-line copy (B6b-1 deliverable 5).
 * Never throws, never returns `"RPE NaN"`, and never exposes raw camelCase codes.
 */
export function formatSuggestionReason(options: FormatSuggestionReasonOptions): string {
  const { suggestion, lastTopLoad, plannedSets, massUnit, locale } = options;
  if (!suggestion) {
    return PROGRESSION_FALLBACK_HISTORY_COPY;
  }

  const loadText =
    suggestion.load !== null ? formatLoadMeasure(suggestion.load, massUnit, locale) : null;
  const repsText =
    suggestion.reps !== null
      ? formatNumber(suggestion.reps, {
          maximumFractionDigits: 0,
          ...(locale ? { locale } : {}),
        })
      : null;

  const pairText =
    loadText !== null && repsText !== null
      ? `${loadText} × ${repsText}`
      : loadText !== null
        ? loadText
        : repsText !== null
          ? `${repsText} reps`
          : null;

  switch (suggestion.reason) {
    case 'increaseLoad': {
      if (suggestion.load === null || repsText === null) {
        return pairText ? `Suggested target: ${pairText}` : PROGRESSION_FALLBACK_HISTORY_COPY;
      }
      const delta = formatLoadDelta(suggestion.load, lastTopLoad, massUnit, locale);
      return `All sets hit target — +${delta}, aim for ${repsText}`;
    }
    case 'increaseReps': {
      if (loadText === null) {
        return repsText !== null
          ? `Aim for ${repsText} reps per set`
          : PROGRESSION_FALLBACK_HISTORY_COPY;
      }
      return `Keep ${loadText} and aim for +1 rep per set`;
    }
    case 'repeat': {
      if (pairText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `Stay at ${pairText} until all sets hit target`;
    }
    case 'capped': {
      if (loadText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `Next jump exceeds the +10% safety cap — build reps at ${loadText} first`;
    }
    case 'targetRpe': {
      const rpe = targetRpeFromPlannedSets(plannedSets);
      if (rpe === null || pairText === null) {
        return pairText ? `Suggested target: ${pairText}` : PROGRESSION_FALLBACK_HISTORY_COPY;
      }
      const rpeText = formatNumber(rpe, {
        maximumFractionDigits: 1,
        ...(locale ? { locale } : {}),
      });
      return `Matched to target RPE ${rpeText} from recent e1RM (${pairText})`;
    }
    case 'reset': {
      if (pairText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `Recent stall — reset −10% to ${pairText} to rebuild momentum`;
    }
    case 'deload': {
      if (pairText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `Deload week — lighter target to recover: ${pairText}`;
    }
    case 'wave531': {
      if (pairText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `5/3/1 set from your training max: ${pairText}`;
    }
    case 'gzclpStage': {
      if (pairText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `GZCLP stage target: ${pairText}`;
    }
    default: {
      if (pairText === null) return PROGRESSION_FALLBACK_HISTORY_COPY;
      return `Suggested target: ${pairText}`;
    }
  }
}

// ----------------------------------------------------------------------------------------------------------
// PG-8 copy (verbatim from `docs/design/content.md` §6.1, §6.3, §6.4)
// ----------------------------------------------------------------------------------------------------------

export const PG8_PROGRAM_COPY = {
  customizeEquipment: 'Customize equipment',
  adaptProgram: 'Adapt program',
  notNow: 'Not now',
  seeChanges: 'See changes',
  startAsPlanned: 'Start as planned',
  startSheetHelper:
    'Swaps in the closest exercises for this workout only. Your routine stays the same.',

  startSheetTitle: (count: number, gymName: string, locale?: string): string => {
    if (count === 1) return `1 exercise doesn't fit ${gymName}`;
    const n = formatNumber(count, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) });
    return `${n} exercises don't fit ${gymName}`;
  },

  adaptForGym: (gymName: string): string => `Adapt for ${gymName}`,

  programNotice: (count: number, programName: string, gymName: string, locale?: string): string => {
    if (count === 1) return `1 exercise in ${programName} doesn't fit ${gymName}.`;
    const n = formatNumber(count, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) });
    return `${n} exercises in ${programName} don't fit ${gymName}.`;
  },

  programNoticeMultiGym: (programName: string, gymName: string): string =>
    `This changes ${programName} at every gym. To adapt one workout only, start it and choose Adapt for ${gymName}.`,

  adaptedProgramToast: (
    programName: string,
    gymName: string,
    swapsCount: number,
    locale?: string,
  ): string => {
    if (swapsCount === 1) return `Adapted ${programName} for ${gymName}: 1 swap`;
    const n = formatNumber(swapsCount, {
      maximumFractionDigits: 0,
      ...(locale ? { locale } : {}),
    });
    return `Adapted ${programName} for ${gymName}: ${n} swaps`;
  },

  swapWithReasonLine: (fromName: string, toName: string, reason: SubstitutionReason): string =>
    `${fromName} → ${toName} · ${SUBSTITUTE_REASON_LABELS[reason]}`,

  swapPreviewLine: (fromName: string, toName: string): string => `${fromName} → ${toName}`,

  fitLine: (gymName: string, swapsCount: number, leftOutCount: number, locale?: string): string => {
    const fmt = (n: number) =>
      formatNumber(n, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) });
    if (swapsCount === 0 && leftOutCount === 0) {
      return `Fits ${gymName}`;
    }
    if (swapsCount === 0) {
      return `${fmt(leftOutCount)} left out for ${gymName}`;
    }
    const swapPart =
      swapsCount === 1 ? `1 swap for ${gymName}` : `${fmt(swapsCount)} swaps for ${gymName}`;
    if (leftOutCount === 0) {
      return swapPart;
    }
    return `${swapPart} · ${fmt(leftOutCount)} left out`;
  },

  disabledNotEnough: (gymName: string): string => `Not enough exercises for ${gymName}`,

  leftOutList: (gymName: string, exerciseNames: readonly string[]): string =>
    `Left out — nothing similar fits ${gymName}: ${exerciseNames.join(', ')}`,
} as const;

// ----------------------------------------------------------------------------------------------------------
// Routines, Programs, Schedule, Progression Pause & Onboarding copy (B6b-1)
// ----------------------------------------------------------------------------------------------------------

export const ROUTINE_COPY = {
  emptyTitle: 'Save workouts you repeat as routines.',
  emptyDescription: 'Build your own split or start from an evidence-based program template.',
  newRoutine: 'New routine',
  browseTemplates: 'Browse program templates',
  nameRequired: 'Routine name is required.',
  maxExercises: 'A routine holds up to 30 exercises.',
  maxPlannedSets: 'An exercise holds up to 20 planned sets.',
  maxBytes:
    'This routine would exceed the 40 KB workout sync limit. Shorten slot notes or split it into two routines.',
  invalidDistance: 'Enter a positive distance.',
  notFoundTitle: 'Routine not found',
  notFoundDescription: "This routine doesn't exist or was removed.",
  archivedToast: (name: string): string => `Archived ${name}`,
  unarchivedToast: (name: string): string => `Restored ${name}`,
  duplicatedToast: (name: string): string => `Duplicated as ${name}`,
  folderRenamedToast: (from: string, to: string): string => `Renamed folder "${from}" to "${to}"`,
  folderMovedToast: (name: string, folder: string): string =>
    folder ? `Moved ${name} to ${folder}` : `Removed ${name} from its folder`,
  unsavedChangesTitle: 'Discard unsaved changes?',
  unsavedChangesBody: 'Your edits to this routine have not been saved yet.',
} as const;

export const PROGRAM_COPY = {
  emptyTitle: 'Pick a template or link your routines into a schedule.',
  emptyDescription:
    'Start from an evidence-based template or combine your own routines into a weekday or rotation plan.',
  chooseStarterProgram: 'Choose a starter program',
  startLiftingTitle: 'Start lifting',
  startLiftingBody: 'Pick a starter program or jump straight into an empty workout.',
  skipDayLabel: 'Skip day',
  skipDayToast: (routineName: string): string =>
    `Skipped ${routineName} for today — you can start it any time.`,
  startsOnDate: (formattedDate: string): string => `Starts ${formattedDate}`,
  upNextWeekday: (weekdayShort: string): string => `Up next · ${weekdayShort}`,
  selectAtLeastOneWeekday: 'Select at least one weekday.',
  selectAtLeastOneRoutine: 'Add at least one routine to this program.',
  nameRequired: 'Program name is required.',
  positiveTrainingMaxRequired: 'Enter a positive Training Max for every lift.',
  positiveStartingLoadRequired: 'Enter a positive starting weight for every T1 and T2 lift.',
  notFoundTitle: 'Program not found',
  notFoundDescription: "This program doesn't exist or was removed.",
  endedToast: (name: string): string => `Ended ${name}`,
  activatedToast: (name: string): string => `Started ${name}`,
  deloadEveryNWeeks: (weeks: number): string => `Every ${String(weeks)} weeks`,
  onboardingTitle: 'Pick a starter program',
  onboardingUseProgram: 'Use this program',
  onboardingNotNow: 'Not now',
  onboardingSummaryLine: (templateName: string): string => `Starter program: ${templateName}`,
  onboardingDefault531Note:
    'Starts from default Training Maxes — you can set yours in the program.',
  onboardingDefaultGzclpNote:
    'Starts from default starting weights — you can set yours in the program.',
  manualPausedBanner: (exerciseName: string): string =>
    `Progression paused for ${exerciseName}. Resume in exercise preferences whenever you're ready.`,
  manualPauseAction: 'Pause progression',
  manualResumeAction: 'Resume progression',
  manualPauseDescription:
    'Hold automatic load and rep progression for this exercise until you resume.',
  manualPausedToast: (exerciseName: string): string => `Progression paused for ${exerciseName}`,
  manualResumedToast: (exerciseName: string): string => `Progression resumed for ${exerciseName}`,
  rpeBackoffApplied: (loadText: string): string =>
    `Adjusted remaining working sets to ${loadText} from logged RPE`,
  programProgressUpdateFailed: (detail?: string): string =>
    detail
      ? `Workout saved, but program progress could not update: ${detail}`
      : 'Workout saved, but program progress could not update.',
  couldNotSkipDay: 'Could not skip day.',
  couldNotStartWorkout: 'Could not start workout.',
} as const;

export const PROGRESSION_RULE_LABELS = {
  double: 'Double progression',
  linear: 'Linear',
  rpe: 'RIR/RPE-based',
  none: 'None',
} as const;

// ----------------------------------------------------------------------------------------------------------
// Readiness check-in, Deload banner & Update routine template copy (B6b-2)
// ----------------------------------------------------------------------------------------------------------

export type ReadinessScore = 1 | 2 | 3 | 4 | 5;

export const READINESS_LEVELS: readonly {
  readonly value: ReadinessScore;
  readonly label: string;
}[] = [
  { value: 1, label: 'Very low' },
  { value: 2, label: 'Low' },
  { value: 3, label: 'Okay' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Great' },
];

export const READINESS_COPY = {
  settingsLabel: 'Readiness check-in at workout start',
  settingsDescription:
    'Ask how ready you feel (1–5) before starting a workout. Feeds deload suggestions.',
  sheetTitle: READINESS_SHEET_TITLE,
  sheetDescription: READINESS_SHEET_DESCRIPTION,
  groupLabel: 'Readiness rating',
  skip: 'Skip',
  loggerBadge: (score: number): string => `Readiness ${String(score)}/5`,
} as const;

export const DELOAD_COPY = {
  startDeload: 'Start deload',
  notThisWeek: 'Not this week',
  deloadBadge: 'Deload week',
  deloadAppliedToast: 'Switched this workout to a deload (−50% sets, −10% load).',
  dismissedToast: 'Deload reminder snoozed for 7 days.',
  startDeloadError: 'Could not start deload workout.',
} as const;

export interface DeloadBannerCopyInput {
  readonly signalCount: number;
  readonly decliningLifts: number;
  readonly avgMatchedRpeChange: number | null;
  readonly lowReadinessSessions: number;
  readonly scheduled: boolean;
}

function joinWithAnd(phrases: readonly string[]): string {
  if (phrases.length === 0) return '';
  if (phrases.length === 1) return phrases[0] ?? '';
  if (phrases.length === 2) return `${phrases[0] ?? ''} and ${phrases[1] ?? ''}`;
  return `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1] ?? ''}`;
}

/**
 * Formats the calm info banner message for PG-5 deload suggestions (`docs/task-specs/B6b-2.md` §2).
 * Fatigue-triggered copy takes precedence when 2+ signals fire; otherwise uses scheduled-cadence copy.
 */
export function formatDeloadBannerMessage(
  signals: DeloadBannerCopyInput,
  deloadEveryWeeks: number | null,
  locale?: string,
): string {
  const fmtInt = (n: number) =>
    formatNumber(n, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) });

  if (signals.signalCount >= PROGRESSION_RULE.requiredSignals) {
    const phrases: string[] = [];
    if (signals.decliningLifts >= PROGRESSION_RULE.fatigueMinLifts) {
      phrases.push(`${fmtInt(signals.decliningLifts)} lifts trending down`);
    }
    if ((signals.avgMatchedRpeChange ?? 0) >= PROGRESSION_RULE.fatigueRpeRise) {
      phrases.push('the same weights feeling harder');
    }
    if (signals.lowReadinessSessions >= PROGRESSION_RULE.lowReadinessSessions) {
      phrases.push(`${fmtInt(signals.lowReadinessSessions)} low-readiness sessions`);
    }
    return `Deload suggested — ${joinWithAnd(phrases)} over the last 2 weeks. Start a deload week (−50% sets, −10% load)?`;
  }

  const weeks = deloadEveryWeeks !== null && deloadEveryWeeks > 0 ? deloadEveryWeeks : 4;
  const cadence = weeks === 1 ? 'every week' : `every ${fmtInt(weeks)} weeks`;
  return `Deload week due — your program plans one ${cadence}. Start a deload week (−50% sets, −10% load)?`;
}

export const UPDATE_ROUTINE_COPY = {
  buttonLabel: 'Update routine template',
  updatedLabel: 'Routine updated',
  gymAdaptNote: 'Gym swaps from this session stay out of the routine.',
  noCompletedWorkingSets: 'Complete at least one working set to update this routine.',
  updatedToast: (name: string): string => `Updated routine "${name}"`,
  restoredToast: (name: string): string => `Restored routine "${name}"`,
} as const;
