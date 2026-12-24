/**
 * Public entry and shell contributions for the Training feature (`apps/web/src/features/training/index.ts`).
 *
 * Keeps the initial route bundle within budget (ADR-0002):
 * - Screens load lazily via `lazyRouteComponent` in `routes.tsx`.
 * - Today card, Settings sections, ActiveWorkoutBar, and exported UI widgets load lazily via `React.lazy`.
 * - The write helpers (`writeGyms`, `instantiateProgramTemplate`) dynamically import their implementation.
 * - `searchExercises`, `getExerciseStats`, `exerciseName` and `getSubstitutionLookup` are plain re-exports:
 *   this barrel is eager (`app/registry.ts` imports `contributions`), but their modules (and `MiniSearch`)
 *   only reach the initial bundle if an eager module imports them, which none does (see docs/notes/P2a.md).
 */
import type { GymSettings, ProgramTemplate, TableRecord } from '@castiron/core/schema';
import { Dumbbell } from 'lucide-react';
import type { FeatureContributions } from '@/app/contributions';
import { pushToast } from '@/ui/Toast';
import {
  ActiveWorkoutSlotHost,
  EquipmentSettingsHost,
  ExerciseHistoryPanel,
  GymEquipmentChecklist,
  GymSwitcher,
  MuscleMap,
  preloadTrainingTodayCard,
  TrainingSettingsHost,
  TrainingTodayCardHost,
} from './hosts';
import { dispatchTrainingCommand } from './logger/commands';
import { START_WORKOUT_LABEL, useWorkoutQuickActionLabel } from './quickActionLabel';
import { createTrainingRoutes } from './routes';
import type { InstantiateProgramTemplateOptions } from './programs/actions';

export const contributions: FeatureContributions = {
  routes: createTrainingRoutes,
  todayCards: [
    {
      id: 'training',
      title: "Today's workout",
      order: 30,
      awaitsData: true,
      Component: TrainingTodayCardHost,
      preload: preloadTrainingTodayCard,
    },
  ],
  quickActions: [
    {
      id: 'training.startWorkout',
      label: START_WORKOUT_LABEL,
      useLabel: useWorkoutQuickActionLabel,
      icon: Dumbbell,
      order: 40,
      run: async (ctx) => {
        try {
          const { startOrResumeScheduledWorkout } = await import('./programs/actions');
          const result = await startOrResumeScheduledWorkout({ respectReadinessPrompt: true });
          if (result.kind === 'started') {
            await ctx.navigate(`/train/workout/${result.workout.id}`);
          } else if (result.kind === 'needsReadiness') {
            await ctx.navigate('/train?start=1');
          } else {
            await ctx.navigate('/train');
          }
        } catch (err) {
          const { PROGRAM_COPY } = await import('./progression/copy');
          pushToast({
            variant: 'error',
            message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
          });
        }
      },
    },
  ],
  shellSlots: [
    {
      id: 'training.activeWorkoutBar',
      area: 'floating',
      order: 10,
      Component: ActiveWorkoutSlotHost,
    },
  ],
  commands: [
    {
      id: 'training.addExercise',
      keys: 'a',
      label: 'Add exercise',
      scope: '/train/workout',
      run: () => {
        dispatchTrainingCommand('add-exercise');
      },
    },
    {
      id: 'training.skipRest',
      keys: 'r',
      label: 'Skip rest timer',
      scope: 'global',
      run: () => {
        dispatchTrainingCommand('skip-rest');
      },
    },
    {
      id: 'training.openPlates',
      keys: 'p',
      label: 'Open plate calculator',
      scope: '/train/workout',
      run: () => {
        dispatchTrainingCommand('open-plates');
      },
    },
    {
      id: 'training.completeSet',
      keys: 'Mod+Enter',
      label: 'Complete focused set',
      scope: '/train/workout',
      run: () => {
        dispatchTrainingCommand('complete-set');
      },
    },
  ],
  settingsSections: [
    {
      id: 'training',
      title: 'Training & rest',
      description: 'Effort tracking, rest defaults, wake lock and alerts',
      Component: TrainingSettingsHost,
    },
    {
      id: 'equipment',
      title: 'Gyms & equipment',
      description: 'Gym profiles, bars, plates, collars and dumbbells',
      Component: EquipmentSettingsHost,
    },
  ],
};

// --- Public exports for B6b, B7b, and B8 (B6a deliverable 18) ---

export { searchExercises } from './search';

export async function writeGyms(next: GymSettings): Promise<TableRecord<'settings'>> {
  const mod = await import('./gymWrite');
  return mod.writeGyms(next);
}

export {
  getExerciseStats,
  useExerciseStats,
  EXERCISE_STATS_INPUTS,
  calcVersion as EXERCISE_STATS_CALC_VERSION,
  type ExerciseStatsRecord,
  type ExerciseStatsMap,
  type ExerciseSessionSummary,
  type SessionSetSummary,
} from './stats';

export {
  useExercise,
  exerciseName,
  useActiveWorkout,
  type ExerciseRecord,
  type UseExerciseResult,
} from './data';

export type { ExerciseSearchFilters } from './search';

export { MuscleMap, ExerciseHistoryPanel, GymSwitcher, GymEquipmentChecklist };
export type { MuscleMapProps } from './components/MuscleMap';
export type { ExerciseHistoryPanelProps } from './components/ExerciseHistoryPanel';
export type { GymSwitcherProps } from './components/GymSwitcher';
export type { GymEquipmentChecklistProps } from './components/GymEquipmentChecklist';

export {
  toScoredSets,
  resolveSetLoadKg,
  type ExerciseInfo,
  type SetRecord,
  type ToScoredSetsContext,
  type WorkoutScoreInfo,
  type ExercisePrefRecord,
} from './strength';

export {
  worstCaseWorkoutBytes,
  checkWorkoutSize,
  checkRoutineSize,
  type RoutineDraftForSize,
  type SizeCheckResult,
} from './sizeGuards';

export {
  useGyms,
  prepareGyms,
  useSubstitutionLookup,
  getSubstitutionLookup,
  type UseGymsResult,
} from './gyms';

// --- Public exports for B6b-1, B6b-2, and ON-3 ---

export async function instantiateProgramTemplate(
  templateId: ProgramTemplate,
  options?: InstantiateProgramTemplateOptions,
): Promise<{ readonly programId: string; readonly routineIds: readonly string[] }> {
  const mod = await import('./programs/actions');
  return mod.instantiateProgramTemplate(templateId, options);
}

export {
  programTemplateOps,
  type ProgramTemplateOpsInput,
  type ProgramTemplateOpsResult,
} from './programs/adapt';
export type { InstantiateProgramTemplateOptions } from './programs/actions';

export {
  formatSuggestionReason,
  targetRpeFromPlannedSets,
  READINESS_LEVELS,
  type FormatSuggestionReasonOptions,
  type ReadinessScore,
} from './progression/copy';

export {
  getReadinessTrend,
  useReadinessTrend,
  READINESS_TREND_INPUTS,
  calcVersion as READINESS_TREND_CALC_VERSION,
  type ReadinessTrendEntry,
} from './readinessTrend';

export { ProgramOnboardingStep } from './programs/onboardingHost';
export {
  applyOnboardingProgramPrimary,
  applyOnboardingProgramSecondary,
  commitOnboardingProgram,
  onboardingProgramSummaryLine,
  patchOnboardingProgramSettings,
  type OnboardingProgramDraft,
} from './programs/onboarding';
