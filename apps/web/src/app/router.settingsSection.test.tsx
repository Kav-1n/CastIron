import { RouterProvider, createRoute, type AnyRoute } from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_FEATURE_CONTRIBUTIONS, RegistryContext, buildRegistry } from './registry';
import { createTestRouter } from './router';

/**
 * `/settings/$section` keeps its own section while the router loads the next route (B15B-AXE286, batch 15b
 * `axe.spec.ts:286`). TanStack Router moves `location` to the next URL when a navigation starts and commits the next
 * matches only once they have loaded, so the section route still renders during that wait. A slug read from the URL
 * dropped to `undefined` there, and the `/settings` index heading replaced `NotFound` until the next route committed.
 */

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Every `<h1>` text the document shows from now until `stop()`, in order, without repeats in a row. */
function recordHeadings(): { readonly seen: string[]; readonly stop: () => void } {
  const seen: string[] = [];
  const take = (): void => {
    for (const h1 of document.querySelectorAll('h1')) {
      const text = h1.textContent.trim();
      if (seen.at(-1) !== text) seen.push(text);
    }
  };
  take();
  const observer = new MutationObserver(take);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return {
    seen,
    stop: () => {
      take();
      observer.disconnect();
    },
  };
}

describe('router: /settings/$section while the next route loads (B15B-AXE286)', () => {
  beforeAll(async () => {
    // Load the lazy host before the test so the section route renders without waiting for its chunk.
    await import('./SettingsHost');
  }, 60_000);

  it('keeps NotFound for an unknown section while the next route loads; never the Settings index', async () => {
    const held = deferred();
    const slowRoutes = (parent: AnyRoute): readonly AnyRoute[] => [
      createRoute({
        getParentRoute: () => parent,
        path: '/b15b-slow-route',
        // Stands in for a lazy route whose chunk is still downloading: the navigation stays pending until it resolves.
        loader: () => held.promise,
        component: () => <h1>Slow route</h1>,
      }),
    ];
    const registry = buildRegistry([...ALL_FEATURE_CONTRIBUTIONS, { routes: slowRoutes }]);
    const router = createTestRouter('/settings/unknown-section', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();

    const headings = recordHeadings();
    let navigation: Promise<void> = Promise.resolve();
    act(() => {
      navigation = router.navigate({ to: '/b15b-slow-route' });
    });
    // The navigation has started: the URL is the next route's, the section route is still the committed match.
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(router.state.status).toBe('pending');
    expect(router.state.location.pathname).toBe('/b15b-slow-route');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Settings' })).toBeNull();

    await act(async () => {
      held.resolve();
      await navigation;
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Slow route' }),
    ).toBeInTheDocument();
    headings.stop();
    expect(headings.seen).not.toContain('Settings');
    expect(headings.seen.at(-1)).toBe('Slow route');
  });

  it('decodes the section param only once: /settings/%2567eneral is not the General section', async () => {
    const registry = buildRegistry(ALL_FEATURE_CONTRIBUTIONS);
    const router = createTestRouter('/settings/%2567eneral', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(router.state.matches.at(-1)?.params).toEqual({ section: '%67eneral' });
  });
});
