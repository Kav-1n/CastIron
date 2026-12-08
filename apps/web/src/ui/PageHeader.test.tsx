import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { PageHeader, type PageHeaderProps } from './PageHeader';

function renderWithRouter(props: PageHeaderProps) {
  const rootRoute = createRootRoute({
    component: () => <PageHeader {...props} />,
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

    const labelledBack = await screen.findByRole('link', { name: 'Exercises' });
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

  it('reserves the action row below 40rem whatever the actions contain, so late actions keep the height (K60 CLS)', async () => {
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
    // Full row by default; beside the title only when the row (a size container) is at least 40rem wide.
    expect(first.box?.className.split(' ')).toEqual(
      expect.arrayContaining(['basis-full', '@min-[40rem]:basis-auto']),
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
});
