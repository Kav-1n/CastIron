/**
 * `/food/$day/ask-ai?section=` (B5c): the Ask your AI screen, one more child of a diary day. It sits in the diary's
 * right-hand pane on desktop and takes the whole screen on iPhone, like Add Food. This file is eager: it holds only the
 * route definition and the search parser, and the page loads lazily.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';

/** Same cap as Add Food's `section` (`SEARCH_PARAM_MAX` in `../routes`, not imported: that file imports this one). */
const SECTION_MAX = 200;

export interface AskAiSearch {
  readonly section?: string | undefined;
}

/**
 * Ask AI's one search param. A longer id, an empty value or anything but text is `undefined`, and every other key is
 * dropped: nothing about the meal travels in the URL.
 */
export function parseAskAiSearch(search: Record<string, unknown>): AskAiSearch {
  const raw = search['section'];
  const text =
    typeof raw === 'boolean' || (typeof raw === 'number' && Number.isFinite(raw))
      ? String(raw)
      : raw;
  return {
    section:
      typeof text === 'string' && text.length > 0 && text.length <= SECTION_MAX ? text : undefined,
  };
}

export function askAiRoute(dayRoute: AnyRoute): AnyRoute {
  return createRoute({
    getParentRoute: () => dayRoute,
    path: 'ask-ai',
    staticData: { foodLayout: 'pane' },
    validateSearch: parseAskAiSearch,
    component: lazyRouteComponent(() => import('./AskAiPage'), 'AskAiRoute'),
  });
}
