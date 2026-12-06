import type { MoreLinkContribution } from './contributions';

/**
 * Static route prefixes owned by the iPhone `More` tab.
 * This list mirrors `docs/design/ia.md` §1.2 (including B7c's `/check-in`) and is kept in a tiny
 * icon-free module so `Shell.tsx` can determine mobile tab active state without eagerly importing
 * `MoreHub.tsx` into the initial shell bundle. Feature routes belonging to the More tab must either
 * be registered as a `moreLinks` destination (prefix-matched automatically) or added here in that
 * feature's task.
 */
export const MORE_STATIC_PATHS: readonly string[] = [
  '/more',
  '/body',
  '/targets',
  '/check-in',
  '/food/library',
  '/account',
  '/data',
  '/settings',
  '/about',
  '/diagnostics',
];

function normalizeRoutePrefix(path: string): string {
  const withoutQuery = path.split(/[?#]/, 1)[0] ?? path;
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
}

function matchesPrefix(pathname: string, target: string): boolean {
  const normalizedTarget = normalizeRoutePrefix(target);
  if (!normalizedTarget || normalizedTarget === '/') return pathname === '/';
  return pathname === normalizedTarget || pathname.startsWith(`${normalizedTarget}/`);
}

/**
 * Returns `true` when `pathname` is `/more`, `/settings` (or any `/settings/*` section),
 * any static More-hub route, or any feature-contributed `moreLinks` destination.
 */
export function isMoreTabPath(
  pathname: string,
  moreLinks: readonly MoreLinkContribution[],
): boolean {
  for (const staticPath of MORE_STATIC_PATHS) {
    if (matchesPrefix(pathname, staticPath)) return true;
  }
  for (const link of moreLinks) {
    if (matchesPrefix(pathname, link.to)) return true;
  }
  return false;
}
