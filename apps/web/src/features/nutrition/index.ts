/**
 * Nutrition feature (B5a): the food diary, Add Food, food search and water.
 *
 * This module is in the initial bundle, so it holds metadata, lazy wrappers and pure re-exports only: routes load
 * their pages lazily (`routes.tsx`), Today cards and the settings section load inside their own Suspense (`lazy.tsx`),
 * and the + Water action imports the write API when it runs.
 */
import { GlassWater, Utensils, Zap } from 'lucide-react';
import type { FeatureContributions } from '@/app/contributions';
import { todayDay } from '@/lib/dates';
import { nutritionCommands } from './commands';
import { libraryCommands } from './library/contributions';
import { libraryRoutes } from './library/routes';
import {
  DiarySettings,
  NutritionTodayCard,
  preloadNutritionCard,
  preloadWaterCard,
  WaterTodayCard,
} from './lazy';
import { nutritionRoutes } from './routes';
import { scanQuickAction } from './scan/contributions';

export const contributions: FeatureContributions = {
  routes: (parent) => [...nutritionRoutes(parent), ...libraryRoutes(parent)],
  todayCards: [
    {
      id: 'nutrition.today',
      title: 'Nutrition',
      order: 20,
      awaitsData: true,
      Component: NutritionTodayCard,
      preload: preloadNutritionCard,
    },
    {
      id: 'nutrition.water',
      title: 'Water',
      order: 21,
      awaitsData: true,
      Component: WaterTodayCard,
      preload: preloadWaterCard,
    },
  ],
  quickActions: [
    {
      id: 'nutrition.logFood',
      label: 'Log food',
      icon: Utensils,
      order: 10,
      variant: 'primary',
      run: ({ navigate }) => navigate(`/food/${todayDay()}/add?tab=recent`),
    },
    {
      id: 'nutrition.quickAdd',
      label: 'Quick add',
      icon: Zap,
      order: 11,
      shortcut: 'q',
      run: ({ navigate }) => navigate(`/food/${todayDay()}/add?tab=quick`),
    },
    {
      id: 'nutrition.water',
      label: '+ Water',
      icon: GlassWater,
      order: 12,
      shortcut: 'w',
      run: async ({ navigate }) => {
        const { logDefaultWater } = await import('./data');
        await logDefaultWater(todayDay(), navigate);
      },
    },
    scanQuickAction,
  ],
  commands: [...nutritionCommands, ...libraryCommands],
  settingsSections: [
    {
      id: 'diary',
      title: 'Diary',
      description: 'Sections, view, micronutrients and water presets',
      Component: DiarySettings,
    },
  ],
};

export {
  DAY_CHILD_ROUTES,
  FOOD_ROUTES,
  type RouteFactory,
  type AddFoodSearch,
  type AddTab,
} from './routes';
// Exports for other features. Pure re-exports: the entry uses none of them, so none is in the initial bundle (apps/web
// declares sideEffects). Import them only from code that is itself loaded lazily.
export { MacroSummary, type MacroSummaryProps } from './components/MacroSummary';
export { FoodRow, type FoodRowProps } from './components/FoodRow';
export { ProvenancePill, type ProvenancePillProps } from './components/ProvenancePill';
export { ServingPicker, type ServingPickerProps } from './add/ServingPicker';
export { QuickAddForm, type QuickAddFormProps, type QuickAddSubmit } from './add/QuickAddForm';
export { MultiAdd, type MultiAddProps, type ReviewLine } from './add/MultiAddPanel';
export {
  entryInput,
  logEntries,
  type DiaryEntryRecord,
  type DiarySection,
  type EntryFlags,
  type EntryPlacement,
} from './data';
