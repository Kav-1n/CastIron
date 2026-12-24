import { Scale } from 'lucide-react';
import type { FeatureContributions } from '@/app/contributions';
import { preloadTodayWeightCard, TodayCardEntry } from './TodayCardEntry';
import { bodyRoutes } from './routes';

// Metadata only. Every screen, the data hooks and the UI kit load lazily per route (ARCHITECTURE §3).
export { getWeightTrend, useWeightTrend } from './data';
export type { TrendPoint, WeightTrend, WeightTrendValue } from './data';

export const contributions: FeatureContributions = {
  routes: bodyRoutes,
  todayCards: [
    {
      id: 'body.weightTrend',
      title: 'Weight trend',
      order: 40,
      awaitsData: true,
      Component: TodayCardEntry,
      preload: preloadTodayWeightCard,
    },
  ],
  quickActions: [
    { id: 'body.logWeight', label: 'Log weight', icon: Scale, order: 40, to: '/body?sheet=weight' },
  ],
  commands: [
    {
      id: 'body.logWeight',
      label: 'Log weight',
      scope: 'global',
      run: (ctx) => ctx.navigate('/body?sheet=weight'),
    },
    {
      id: 'body.logMeasurement',
      label: 'Log measurement',
      scope: 'global',
      run: (ctx) => ctx.navigate('/body?sheet=measure'),
    },
    {
      id: 'body.progressPhotos',
      label: 'Progress photos',
      scope: 'global',
      run: (ctx) => ctx.navigate('/body/photos'),
    },
  ],
};
