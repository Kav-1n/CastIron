/**
 * One table of route titles (NAV-B fix round, n-2). The navigation stack uses it to name the page a back link returns
 * to, and the shell uses it for the document title, so the two cannot drift apart. The first matching row wins.
 */

const APP_NAME = 'Castiron';

interface RouteTitle {
  readonly pattern: RegExp;
  /** The back-link name: used when the page's heading cannot be read, and always on curated pages. */
  readonly back: string;
  /** The document title's section when it differs from `back`. */
  readonly document?: string;
  /**
   * The page's heading is a date, a greeting, a long description or the shared library heading, so the back label
   * uses `back` instead: it stays short and says where it goes.
   */
  readonly curated?: true;
}

const ROUTE_TITLES: readonly RouteTitle[] = [
  { pattern: /^\/(?:today)?$/, back: 'Today', curated: true },
  { pattern: /^\/food\/[^/]+\/add(?:\/|$)/, back: 'Add food', document: 'Food', curated: true },
  // On desktop Ask your AI sits in the diary's pane (with an h2) and the scanner opens as a dialog over the diary: the
  // diary's h1 comes first in `main`, so the heading the stack reads is the diary's (B16-CI-FIX item 3).
  { pattern: /^\/food\/[^/]+\/ask-ai$/, back: 'Ask your AI', document: 'Food', curated: true },
  { pattern: /^\/food\/[^/]+\/scan$/, back: 'Scan barcode', document: 'Food', curated: true },
  { pattern: /^\/food\/library\/foods$/, back: 'Custom foods', document: 'Food', curated: true },
  { pattern: /^\/food\/library\/recipes$/, back: 'Recipes', document: 'Food', curated: true },
  { pattern: /^\/food\/library\/meals$/, back: 'Saved meals', document: 'Food', curated: true },
  { pattern: /^\/food\/library$/, back: 'Food Library', document: 'Food', curated: true },
  { pattern: /^\/food\/library\//, back: 'Food Library', document: 'Food' },
  { pattern: /^\/food(?:\/[^/]+)?$/, back: 'Food', curated: true },
  { pattern: /^\/food\//, back: 'Food' },
  { pattern: /^\/train\/history$/, back: 'History', document: 'Train' },
  { pattern: /^\/train$/, back: 'Train', curated: true },
  { pattern: /^\/train\//, back: 'Train' },
  { pattern: /^\/progress$/, back: 'Progress', curated: true },
  { pattern: /^\/progress\//, back: 'Progress' },
  { pattern: /^\/body(?:\/|$)/, back: 'Body' },
  { pattern: /^\/targets(?:\/|$)/, back: 'Targets' },
  { pattern: /^\/check-in(?:\/|$)/, back: 'Check-in' },
  { pattern: /^\/settings(?:\/|$)/, back: 'Settings' },
  { pattern: /^\/more$/, back: 'More', curated: true },
  { pattern: /^\/account(?:\/|$)/, back: 'Account' },
  { pattern: /^\/data(?:\/|$)/, back: 'Data', document: 'Export & Import' },
  { pattern: /^\/about(?:\/|$)/, back: 'About' },
  { pattern: /^\/diagnostics(?:\/|$)/, back: 'Diagnostics' },
];

function routeTitle(pathname: string): RouteTitle | undefined {
  return ROUTE_TITLES.find((row) => row.pattern.test(pathname));
}

/** The section a path belongs to, used when a page's heading could not be read. */
export function sectionTitle(pathname: string): string {
  return routeTitle(pathname)?.back ?? 'previous page';
}

/** Whether a page's back label is its section name rather than its heading. */
export function isCuratedTitle(pathname: string): boolean {
  return routeTitle(pathname)?.curated === true;
}

/** The browser tab title for a path, for example "Food · Castiron"; pages outside the table get the app name. */
export function documentTitle(pathname: string): string {
  const row = routeTitle(pathname);
  if (row === undefined) return APP_NAME;
  return `${row.document ?? row.back} · ${APP_NAME}`;
}
