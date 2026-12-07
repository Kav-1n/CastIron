/**
 * The copy the initial route needs: command-palette labels, the Today card's title and the lazy-chunk failure
 * text. Everything else lives in `copy.ts`, which re-exports this file. Eager code (the route table, the Today
 * card wrapper, `index.ts`) imports only this file, so the rest of the copy stays in the lazy chunks.
 */
export const NAV_COPY = {
  todayCardTitle: 'Progress',
  commands: {
    overview: 'Progress overview',
    strength: 'Strength Score',
    volume: 'Weekly volume',
    freshness: 'Muscle freshness',
    nutrition: 'Nutrition trends',
  },
  chunkError: {
    title: "Progress couldn't load",
    description: 'Your data is still stored on this device. Check your connection and try again.',
    retry: 'Retry',
    diagnostics: 'Open diagnostics',
  },
} as const;
