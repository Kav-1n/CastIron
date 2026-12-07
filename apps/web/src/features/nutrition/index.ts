/**
 * Nutrition feature (B5a): the food diary, Add Food, food search and water.
 *
 * This module is in the initial bundle, so it holds metadata and lazy wrappers only: routes load their pages lazily
 * (`routes.tsx`), Today cards and the settings section load inside their own Suspense (`lazy.tsx`), and the + Water
 * action imports the write API when it runs.
 */
import { GlassWater, Utensils, Zap } from 'lucide-react';
import type { FeatureContributions } from '@/app/contributions';
import { todayDay } from '@/lib/dates';
import { nutritionCommands } from './commands';
import { DiarySettings, NutritionTodayCard, WaterTodayCard } from './lazy';
import { nutritionRoutes } from './routes';

export const contributions: FeatureContributions = {
  routes: nutritionRoutes,
  todayCards: [
    { id: 'nutrition.today', title: 'Nutrition', order: 20, Component: NutritionTodayCard },
    { id: 'nutrition.water', title: 'Water', order: 21, Component: WaterTodayCard },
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
  ],
  commands: nutritionCommands,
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
export {
  LazyFoodRow,
  LazyMultiAdd,
  LazyQuickAddForm,
  LazyServingPicker,
  loadDiaryData,
} from './lazy';
export type { ServingPickerProps } from './add/ServingPicker';
export type { QuickAddFormProps, QuickAddSubmit } from './add/QuickAddForm';
export type { MultiAddProps, ReviewLine } from './add/MultiAddPanel';
export type { FoodRowProps } from './components/FoodRow';
export type { DiaryEntryRecord, DiarySection, EntryFlags, EntryPlacement } from './data';
