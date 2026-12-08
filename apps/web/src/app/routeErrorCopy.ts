/** Calm, user-facing copy for the TanStack Router default error screen (never exposes error text or stacks). */
export const ROUTE_ERROR_COPY = {
  pageHeading: 'Page unavailable',
  chunkTitle: "Couldn't load this page",
  chunkDescription:
    'Check your connection and try again, or reload Castiron. Your local data is safe.',
  genericTitle: 'Something went wrong',
  genericDescription: 'This page ran into an unexpected error. Your local data is safe.',
  reloadLabel: 'Reload',
} as const;
