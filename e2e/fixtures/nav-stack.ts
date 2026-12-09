import { expect, type Page } from '@playwright/test';

/**
 * The tab's navigation stack (NAV-B P3, `apps/web/src/app/navStack.ts`): the one sessionStorage key the app writes.
 * Any navigation rewrites it (page titles, scroll positions, the button that opened the next page), so storage
 * snapshots that span a navigation compare sessionStorage without it and check it with {@link expectSafeNavStack}.
 */
export const NAV_STACK_KEY = 'castiron.navStack.v1';

/** `session` without the navigation stack key. */
export function withoutNavStack(session: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(session).filter(([key]) => key !== NAV_STACK_KEY));
}

/**
 * The stored stack, if any, has the v1 shape, holds in-app paths only (no other origin, no data: or blob: URL) and
 * none of `forbidden`.
 */
export function expectSafeNavStack(raw: string | undefined, forbidden: readonly string[]): void {
  if (raw === undefined) return;
  const parsed = JSON.parse(raw) as { v?: unknown; entries?: unknown };
  expect(parsed.v).toBe(1);
  expect(typeof parsed.entries).toBe('object');
  const entries = Object.values(
    parsed.entries as Record<string, { href?: unknown; pathname?: unknown }>,
  );
  for (const entry of entries) {
    for (const path of [entry.href, entry.pathname]) {
      expect(typeof path).toBe('string');
      expect(path as string).toMatch(/^\/(?!\/)/);
    }
  }
  for (const text of [...forbidden, 'data:', 'blob:']) expect(raw).not.toContain(text);
}

/** The pages the tab's stored stack remembers, oldest first, or null when nothing is stored. */
export async function readNavStack(
  page: Page,
): Promise<{ pathname: string; title: string | null }[] | null> {
  const raw = await page.evaluate((key) => sessionStorage.getItem(key), NAV_STACK_KEY);
  if (raw === null) return null;
  const parsed = JSON.parse(raw) as {
    entries: Record<string, { pathname: string; title: string | null }>;
  };
  return Object.entries(parsed.entries)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, entry]) => ({ pathname: entry.pathname, title: entry.title }));
}
