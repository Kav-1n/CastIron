import type { FeatureContributions } from '@/app/contributions';
import { NAV_COPY } from './copy.nav';
import { progressRoutes } from './routes';
import { preloadProgressCard, TodayCardEntry } from './TodayCardEntry';

// Metadata only: every screen, the data hooks and the UI kit load lazily per route (ARCHITECTURE §3).
export const contributions: FeatureContributions = {
  routes: progressRoutes,
  todayCards: [
    {
      id: 'progress-summary',
      title: NAV_COPY.todayCardTitle,
      order: 50,
      awaitsData: true,
      Component: TodayCardEntry,
      preload: preloadProgressCard,
    },
  ],
  commands: [
    {
      id: 'progress.overview',
      label: NAV_COPY.commands.overview,
      scope: 'global',
      run: (ctx) => ctx.navigate('/progress'),
    },
    {
      id: 'progress.strength',
      label: NAV_COPY.commands.strength,
      scope: 'global',
      run: (ctx) => ctx.navigate('/progress/strength'),
    },
    {
      id: 'progress.volume',
      label: NAV_COPY.commands.volume,
      scope: 'global',
      run: (ctx) => ctx.navigate('/progress/volume'),
    },
    {
      id: 'progress.freshness',
      label: NAV_COPY.commands.freshness,
      scope: 'global',
      run: (ctx) => ctx.navigate('/progress/volume?mode=freshness'),
    },
    {
      id: 'progress.nutrition',
      label: NAV_COPY.commands.nutrition,
      scope: 'global',
      run: (ctx) => ctx.navigate('/progress/nutrition'),
    },
  ],
};
