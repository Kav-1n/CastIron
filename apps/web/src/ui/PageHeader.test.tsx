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
});
