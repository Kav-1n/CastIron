/**
 * Centralized copy and label maps for the Training feature (D1 `content.md` §§1, 3, 6, `screens/train.md`,
 * `screens/account-settings-data.md`, `science.md` §13).
 *
 * Sentence case, calm training-partner voice, zero exclamation marks, WB-1/WB-2 compliant.
 */
import type {
  Apparatus,
  Equipment,
  GymEquipment,
  LoadType,
  Muscle,
  RestClass,
  TrackingMode,
} from '@castiron/core/schema';
import type { GymPresetId, MissingKit, SubstituteReason } from '@castiron/core/training';

// ----------------------------------------------------------------------------------------------------------
// Gyms & equipment (D1 `content.md` §6 — verbatim)
// ----------------------------------------------------------------------------------------------------------

export const GYM_COPY = {
  sectionTitle: 'Gyms & equipment',
  defaultGymName: 'Gym',
  activeBadge: 'Active',
  addGym: 'Add gym',
  setAsActive: 'Set as active',
  deleteGym: 'Delete gym',
  startFromPreset: 'Start from a preset',
  nameLabel: 'Gym name',
  emptyNameError: 'Enter a name for this gym.',
  maxGymsDisabled: 'You can keep up to 5 gyms.',
  lastGymDisabled: 'You need at least one gym.',
  bodyweightNote: 'Bodyweight exercises always count.',
  showAllEquipment: 'Show all equipment',
  trainingAt: (gym: string) => `Training at: ${gym}`,
  fitsGym: (gym: string) => `Fits ${gym}`,
  suggestedFor: (gym: string) => `Suggested for ${gym}`,
  deletedGym: (gym: string) => `Deleted ${gym}`,
  noSuggestions: (gym: string, exercise: string) =>
    `Nothing at ${gym} is close to ${exercise}. Search below, or show all equipment.`,
} as const;

export const GYM_PRESET_LABELS: Readonly<Record<GymPresetId, string>> = {
  fullGym: 'Full gym',
  homeGym: 'Home gym',
  dumbbellsBench: 'Dumbbells & bench',
  bodyweight: 'Bodyweight',
};

export const GYM_EQUIPMENT_LABELS: Readonly<Record<GymEquipment, string>> = {
  barbell: 'Barbell',
  ezBar: 'EZ bar',
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebells',
  cable: 'Cable',
  machine: 'Machines',
  smith: 'Smith machine',
  band: 'Bands',
  other: 'Other equipment',
};

export const APPARATUS_LABELS: Readonly<Record<Apparatus, string>> = {
  rack: 'Rack',
  bench: 'Bench',
  pullUpBar: 'Pull-up bar',
  dipBars: 'Dip bars',
};

const EQUIPMENT_NEEDS_PHRASE: Readonly<Record<GymEquipment, string>> = {
  barbell: 'a barbell',
  ezBar: 'an EZ bar',
  dumbbell: 'dumbbells',
  kettlebell: 'a kettlebell',
  cable: 'a cable machine',
  machine: 'a machine',
  smith: 'a Smith machine',
  band: 'a band',
  other: 'other equipment',
};

const APPARATUS_NEEDS_PHRASE: Readonly<Record<Apparatus, string>> = {
  rack: 'a rack',
  bench: 'a bench',
  pullUpBar: 'a pull-up bar',
  dipBars: 'dip bars',
};

/**
 * Formats a "Needs …" line per D1 `content.md` §6.2:
 * equipment items first (canonical order), then apparatus items (canonical order),
 * joined with ", " and a final " and " (no serial comma, no full stop).
 * Returns `''` when nothing is missing.
 */
export function formatNeedsLine(missing: MissingKit): string {
  const phrases: string[] = [
    ...missing.equipment.map((item) => EQUIPMENT_NEEDS_PHRASE[item]),
    ...missing.apparatus.map((item) => APPARATUS_NEEDS_PHRASE[item]),
  ];
  if (phrases.length === 0) return '';
  if (phrases.length === 1) return `Needs ${phrases[0] ?? ''}`;
  const head = phrases.slice(0, -1).join(', ');
  const tail = phrases[phrases.length - 1] ?? '';
  return `Needs ${head} and ${tail}`;
}

export const SUBSTITUTE_REASON_LABELS: Readonly<Record<SubstituteReason | 'chain', string>> = {
  chain: 'Closest match',
  samePattern: 'Same movement',
  sharedPrimary: 'Same main muscles',
};

// ----------------------------------------------------------------------------------------------------------
// Exercise taxonomy labels (plain language per D1)
// ----------------------------------------------------------------------------------------------------------

/**
 * The one equipment map for exercises: filter chips, row meta lines and detail facts all use these singular
 * labels (Q3-3-27). `GYM_EQUIPMENT_LABELS` stays plural because it names what a gym owns.
 */
export const EQUIPMENT_LABELS: Readonly<Record<Equipment, string>> = {
  barbell: 'Barbell',
  ezBar: 'EZ bar',
  dumbbell: 'Dumbbell',
  kettlebell: 'Kettlebell',
  cable: 'Cable',
  machine: 'Machine',
  smith: 'Smith machine',
  band: 'Band',
  other: 'Other',
  bodyweight: 'Bodyweight',
};

export const LOAD_TYPE_LABELS: Readonly<Record<LoadType, string>> = {
  barbell: 'Barbell · total including bar',
  dumbbell: 'Dumbbell · per hand',
  stack: 'Cable or machine stack',
  plateLoaded: 'Plate-loaded machine',
  bodyweight: 'Bodyweight (+ added / − assist)',
  none: 'No external load',
};

export const TRACKING_MODE_LABELS: Readonly<Record<TrackingMode, string>> = {
  weightReps: 'Weight × reps',
  reps: 'Reps only',
  time: 'Duration',
  distanceTime: 'Distance + duration',
  weightTime: 'Weight × duration',
};

export const REST_CLASS_LABELS: Readonly<Record<RestClass, string>> = {
  heavyCompound: 'Heavy compound',
  compound: 'Compound',
  isolation: 'Isolation',
  highRep: 'High-rep',
};

export const MUSCLE_LABELS: Readonly<Record<Muscle, string>> = {
  abdominals: 'Abdominals',
  abductors: 'Abductors',
  adductors: 'Adductors',
  biceps: 'Biceps',
  calves: 'Calves',
  chest: 'Chest',
  forearms: 'Forearms',
  glutes: 'Glutes',
  hamstrings: 'Hamstrings',
  lats: 'Lats',
  'lower-back': 'Lower back',
  'middle-back': 'Middle back',
  neck: 'Neck',
  quadriceps: 'Quadriceps',
  shoulders: 'Shoulders',
  traps: 'Traps',
  triceps: 'Triceps',
};

export const STRENGTH_GROUP_LABELS: Readonly<
  Record<'legs' | 'back' | 'chest' | 'shoulders' | 'arms', string>
> = {
  legs: 'Legs',
  back: 'Back',
  chest: 'Chest',
  shoulders: 'Shoulders',
  arms: 'Arms',
};

export const STRENGTH_LEVEL_LABELS: Readonly<
  Record<'beginner' | 'novice' | 'intermediate' | 'advanced' | 'elite', string>
> = {
  beginner: 'Beginner',
  novice: 'Novice',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  elite: 'Elite',
};

// ----------------------------------------------------------------------------------------------------------
// Training & Logger copy (D1 `screens/train.md`, `components.md`, `science.md` §13)
// ----------------------------------------------------------------------------------------------------------

export const TRAINING_COPY = {
  customExerciseStrengthNote:
    'Custom exercises track full PRs and history; v1 Strength Score uses standard catalog anchors.',
  catalogLoadingNotice: 'Exercise library is loading…',
  restAlertsOpenOnly: 'Alerts stay on while app is open',
  updateAfterWorkout: 'Update installs after your workout',
  painPausedBanner: (exerciseName: string) =>
    `Progression paused for ${exerciseName}. Listen to your body, ease off anything that causes sharp pain, and resume in exercise preferences when ready.`,
  e1rmEstimateNote: 'Estimated 1RM (±5%) — never test a true 1RM without proper preparation.',
  // Size guards (KNOWN_ISSUES K17)
  maxWorkoutExercises: 'This workout has reached the 40-exercise limit.',
  workoutTooLarge:
    'This workout is at the sync size limit. Shorten notes or finish and start a new workout.',
  routineTooManyExercises: 'Routines hold up to 30 exercises.',
  routineTooLarge: 'This workout is too large to save as a single routine. Trim some notes first.',
  writeFailedTitle: 'Could not save your change',
  writeFailedBody:
    'Device storage may be full. Your input is still on screen — export a backup or open Diagnostics to check storage.',
} as const;

/** Exercise library and detail headers (UI-refresh B11). */
export const EXERCISE_LIBRARY_COPY = {
  libraryTitle: 'Exercises',
  backToTrain: 'Back to Train',
  trainLabel: 'Train',
  newCustomExercise: 'Custom exercise',
  newCustomTitle: 'New custom exercise',
  detailFallbackTitle: 'Exercise',
  backToLibraryLabel: 'Exercises',
  backToLibraryAria: 'Back to Exercises',
} as const;

/** Default workout name based on local time of day (D1 calm voice). */
export function defaultWorkoutName(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Morning workout';
  if (hour < 17) return 'Afternoon workout';
  return 'Evening workout';
}
