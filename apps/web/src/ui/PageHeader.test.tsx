import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import {
  NavBackContext,
  PageHeader,
  safeBackHref,
  type NavBackSource,
  type NavPrevious,
  type PageHeaderProps,
} from './PageHeader';

function renderWithRouter(props: PageHeaderProps, source: NavBackSource | null = null) {
  const rootRoute = createRootRoute({
    component: () => (
      <NavBackContext.Provider value={source}>
        <PageHeader {...props} />
      </NavBackContext.Provider>
    ),
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => null,
  });
  const moreRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/more',
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, moreRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

describe('PageHeader', () => {
  it('renders a single non-truncating h1 with optional subtitle and up to two actions', async () => {
    const longTitle = 'Wednesday, December 23 — Full Body Strength & Nutrition Summary';
    renderWithRouter({
      title: longTitle,
      subtitle: 'Offline-first local log',
      sticky: true,
      actions: (
        <>
          <Button size="sm">Export</Button>
          <Button variant="primary" size="sm">
            Log weigh-in
          </Button>
        </>
      ),
    });

    const h1 = await screen.findByRole('heading', { level: 1, name: longTitle });
    expect(h1).toBeInTheDocument();
    expect(h1.className).not.toContain('truncate');
    expect(h1.className).not.toContain('whitespace-nowrap');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Offline-first local log')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log weigh-in' })).toBeInTheDocument();
  });

  it('renders a 44x44 back link with an accessible name in both icon-only and labelled modes', async () => {
    const { unmount } = renderWithRouter({
      title: 'Account & Sync',
      backLink: { to: '/more', label: 'Back to More', hideOnDesktop: true },
    });

    const iconBack = await screen.findByRole('link', { name: 'Back to More' });
    expect(iconBack).toHaveAttribute('href', '/more');
    expect(iconBack.className).toContain('min-h-[44px]');
    expect(iconBack.className).toContain('min-w-[44px]');
    expect(iconBack.className).toContain('lg:hidden');
    unmount();

    renderWithRouter({
      title: 'Bench Press',
      backLink: { to: '/more', label: 'Exercises', showLabel: true },
    });

    // A labelled link without its own name reads "Back to <label>" (NAV-B: one back-link style).
    const labelledBack = await screen.findByRole('link', { name: 'Back to Exercises' });
    expect(labelledBack).toHaveTextContent('Exercises');
    expect(labelledBack.className).toContain('min-h-[44px]');
    expect(labelledBack.className).toContain('min-w-[44px]');
  });

  it('uses an auto-basis title group so actions wrap instead of crushing whole words (K60)', async () => {
    const { unmount } = renderWithRouter({
      title: 'Programs',
      backLink: { to: '/more', label: 'Train' },
      actions: <Button size="sm">Custom program</Button>,
    });

    const h1 = await screen.findByRole('heading', { level: 1, name: 'Programs' });
    const titleGroup = h1.parentElement?.parentElement;
    expect(titleGroup).not.toBeNull();
    // Auto flex basis lets the wrapping outer row move actions below the title instead of squeezing
    // the title to a 0-basis sliver, while max-w-full + min-w-0 + overflow-wrap:anywhere still let
    // a single word wider than the viewport break cleanly without horizontal overflow.
    expect(titleGroup?.className).toContain('flex-auto');
    expect(titleGroup?.className).toContain('min-w-0');
    expect(titleGroup?.className).toContain('max-w-full');
    expect(titleGroup?.className).not.toContain('flex-1');
    expect(titleGroup?.className).not.toContain('flex-wrap');
    expect(h1.className).toContain('[overflow-wrap:anywhere]');
    unmount();

    // Labelled back links wrap above the title when space is tight, and stacked-mobile / below
    // variants preserve the same title group contract.
    renderWithRouter({
      title: 'Strength score',
      backLink: { to: '/more', label: 'Progress', showLabel: true },
      actionsLayout: 'stacked-mobile',
      actions: <Button size="sm">Share</Button>,
      below: <nav aria-label="Sections" />,
    });

    const stackedH1 = await screen.findByRole('heading', { level: 1, name: 'Strength score' });
    const stackedGroup = stackedH1.parentElement?.parentElement;
    expect(stackedGroup?.className).toContain('flex-auto');
    expect(stackedGroup?.className).toContain('flex-wrap');
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
  });

  it('reserves the action row below 42rem whatever the actions contain, so late actions keep the height (K60 CLS)', async () => {
    const actionBoxOf = async (name: string) => {
      const h1 = await screen.findByRole('heading', { level: 1, name });
      const row = h1.parentElement?.parentElement?.parentElement;
      expect(row?.children).toHaveLength(2);
      return { row, box: row?.children[1] };
    };

    // One small icon action at first paint, then a wide status pill once data loads: same row rule both times.
    const { rerender } = renderWithRouter({
      title: 'Today · Tue, Dec 8',
      actions: <Button size="sm">More</Button>,
    });
    const first = await actionBoxOf('Today · Tue, Dec 8');
    expect(first.row?.className).toContain('@container');
    // Full row by default; beside the title only when the row (a size container) is at least 42rem wide.
    expect(first.box?.className.split(' ')).toEqual(
      expect.arrayContaining(['basis-full', '@2xl:basis-auto']),
    );
    const firstClass = first.box?.className;

    rerender(
      <PageHeader
        title="Today · Tue, Dec 8"
        actions={
          <>
            <Button size="sm">Day complete</Button>
            <Button size="sm">More</Button>
          </>
        }
      />,
    );
    const late = await actionBoxOf('Today · Tue, Dec 8');
    expect(late.box?.className).toBe(firstClass);

    // stacked-mobile keeps its own breakpoint rule and is not a size container.
    renderWithRouter({
      title: 'Today',
      actionsLayout: 'stacked-mobile',
      actions: <Button size="sm">Share</Button>,
    });
    const stacked = await actionBoxOf('Today');
    expect(stacked.row?.className).not.toContain('@container');
    expect(stacked.box?.className).not.toContain('basis-full');
  });

  describe('back navigation (NAV-B)', () => {
    function fakeSource(previous: NavPrevious | null) {
      const back = vi.fn();
      // useSyncExternalStore needs the same snapshot object until something changes.
      const snapshot = { key: 'k1', previous };
      const source: NavBackSource = {
        subscribe: () => () => undefined,
        getSnapshot: () => snapshot,
        back,
        readEntryState: () => undefined,
        writeEntryState: () => undefined,
      };
      return { source, back };
    }

    it('goes to the previous in-app page, names it and pops the history entry', async () => {
      const title = 'Upper body volume block with supersets and accessory finishers';
      const { source, back } = fakeSource({ href: '/more?tab=2', pathname: '/more', title });
      renderWithRouter(
        { title: 'Bench Press', backLink: { to: '/', label: 'Exercises', showLabel: true } },
        source,
      );
      const link = await screen.findByRole('link', { name: `Back to ${title}` });
      expect(link).toHaveAttribute('href', '/more?tab=2');
      expect(link).toHaveAttribute('data-back-source', 'stack');
      // A long name truncates visibly; the accessible name keeps all of it.
      expect(link.querySelector('span')?.className).toContain('truncate');
      expect(link).toHaveTextContent(title);
      fireEvent.click(link);
      expect(back).toHaveBeenCalledTimes(1);
      // A modified click is left to the browser (new tab), with no pop.
      fireEvent.click(link, { metaKey: true });
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('uses the fixed parent at the first entry and never pops', async () => {
      const { source, back } = fakeSource(null);
      renderWithRouter(
        { title: 'Bench Press', backLink: { to: '/more', label: 'Exercises', showLabel: true } },
        source,
      );
      const link = await screen.findByRole('link', { name: 'Back to Exercises' });
      expect(link).toHaveAttribute('href', '/more');
      expect(link).toHaveAttribute('data-back-source', 'fallback');
      fireEvent.click(link);
      expect(back).not.toHaveBeenCalled();
    });

    it('accepts only the given route as a back target', () => {
      const path = '/train/history';
      expect(safeBackHref(path, path)).toBe(path);
      expect(safeBackHref(`${path}?program=p1&month=2026-12`, path)).toBe(
        `${path}?program=p1&month=2026-12`,
      );
      for (const bad of [
        undefined,
        42,
        '',
        'https://example.com/train/history',
        '//example.com/train/history',
        '/\\example.com',
        '/train/historyx',
        '/train/exercises',
        `${path}?q=a b`,
        `${path}?q=1#top`,
        `${path}?next=//evil`,
        `${path}?q=${'x'.repeat(600)}`,
        `${path}\u0000`,
        'javascript:alert(1)',
      ]) {
        expect(safeBackHref(bad, path)).toBeNull();
      }
    });
  });
});
