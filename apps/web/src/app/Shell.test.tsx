import { RouterProvider } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { Droplets, Dumbbell } from 'lucide-react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { resetSyncStatusForTests, setSyncStatus } from '@/sync';
import { resetToastsForTests } from '@/ui/Toast';
import { ErrorBoundary, setDiagnosticsLogger } from './ErrorBoundary';
import { resetUpdateStateForTests } from './pwa';
import { RegistryContext, buildRegistry } from './registry';
import { createTestRouter } from './router';

function stubDesktopMatchMedia(isDesktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('1024px') ? isDesktop : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

describe('app shell, Today, More, and SettingsHost', () => {
  beforeAll(async () => {
    // Pre-warm lazy overlay modules so Vite transform time never races Testing Library's findBy timeout under load.
    await Promise.all([import('@/ui/Dialog'), import('@/ui/Switch')]);
  });

  afterEach(() => {
    window.localStorage.clear();
    resetSyncStatusForTests();
    resetToastsForTests();
    resetUpdateStateForTests();
    setDiagnosticsLogger(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('redirects `/` to `/today`, renders one main landmark, skip link, and empty Today hub', async () => {
    const router = createTestRouter('/');
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', { level: 1, name: /Today/i })).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByText('Your daily hub is ready')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/today');
  });

  it('supports the typed initialRouteRedirect hook for B7 onboarding', async () => {
    const registry = buildRegistry([
      {
        initialRouteRedirect: () => '/more',
      },
    ]);
    const router = createTestRouter('/', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/more');
  });

  it('renders Today quick actions, cards in order, and Customize sheet (show/hide/reorder, ignoring unknown ids)', async () => {
    const user = userEvent.setup();
    const waterAction = vi.fn();

    // Pre-seed storage with an unknown id and only one known id; missing card must append by contributed order.
    window.localStorage.setItem(
      'castiron.today.cards',
      JSON.stringify({ order: ['unknown.stale', 'card.workout'], hidden: ['unknown.hidden'] }),
    );

    const registry = buildRegistry([
      {
        quickActions: [
          { id: 'water', label: '+250 ml', icon: Droplets, order: 1, run: waterAction },
          { id: 'train', label: 'Start workout', icon: Dumbbell, order: 2, to: '/more' },
        ],
        todayCards: [
          {
            id: 'card.nutrition',
            title: 'Nutrition',
            order: 20,
            Component: () => <section data-testid="today-card">Nutrition card body</section>,
          },
          {
            id: 'card.workout',
            title: "Today's workout",
            order: 30,
            Component: () => <section data-testid="today-card">Workout card body</section>,
          },
        ],
        shellSlots: [
          {
            id: 'slot.active',
            area: 'floating',
            Component: () => <div data-testid="floating-slot">Upper A · 12:00</div>,
          },
        ],
      },
    ]);

    const router = createTestRouter('/today', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );

    // Quick action fires in 1 tap
    await user.click(await screen.findByRole('button', { name: '+250 ml' }));
    expect(waterAction).toHaveBeenCalledTimes(1);

    // Floating shellSlot rendered
    expect(screen.getByTestId('floating-slot')).toHaveTextContent('Upper A · 12:00');

    // Cards resolved in order: card.workout first (saved), card.nutrition second (missing from order -> appended)
    const initialCards = screen.getAllByTestId('today-card');
    expect(initialCards.map((el) => el.textContent)).toEqual([
      'Workout card body',
      'Nutrition card body',
    ]);

    // Open Customize sheet, move Nutrition up, and hide Today's workout
    await user.click(screen.getByRole('button', { name: 'Customize' }));
    expect(
      await screen.findByRole('heading', { name: 'Customize Today' }, { timeout: 15_000 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Move Nutrition up' }));
    await user.click(screen.getByRole('switch', { name: "Today's workout" }));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    const updatedCards = screen.getAllByTestId('today-card');
    expect(updatedCards.map((el) => el.textContent)).toEqual(['Nutrition card body']);

    const saved = JSON.parse(window.localStorage.getItem('castiron.today.cards') ?? '{}') as {
      order: string[];
      hidden: string[];
    };
    expect(saved.order).toEqual(['card.nutrition', 'card.workout']);
    expect(saved.hidden).toEqual(['card.workout']);
  }, 20_000);

  it('renders /more with all grouped destinations and live sync subtitle', async () => {
    setSyncStatus({ state: 'offline', pending: 2, lastSyncAt: null, message: null });
    const router = createTestRouter('/more');
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByText('Tracking & Library')).toBeInTheDocument();
    expect(within(main).getByText('Account & Data')).toBeInTheDocument();
    expect(within(main).getByText('App')).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: /Account & Sync/i })).toHaveTextContent(
      'Offline · 2 saved',
    );
    expect(within(main).getByRole('link', { name: /Settings/i })).toHaveAttribute(
      'href',
      '/settings',
    );
  });

  it('renders populated /settings on iPhone (list-to-section flow) and desktop (SplitPane + axe clean)', async () => {
    const user = userEvent.setup();
    const registry = buildRegistry([
      {
        settingsSections: [
          {
            id: 'diary',
            title: 'Food Diary',
            description: 'Meal sections and water presets',
            order: 20,
            Component: () => <p>Diary settings panel content</p>,
          },
          {
            id: 'general',
            title: 'Units & Display',
            description: 'Units, energy, theme and shortcuts',
            order: 10,
            Component: () => <p>General settings panel content</p>,
          },
        ],
      },
    ]);

    // 1. iPhone (< 1024px): list-to-section flow
    stubDesktopMatchMedia(false);
    const mobileRouter = createTestRouter('/settings', registry);
    const { unmount } = render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={mobileRouter} />
      </RegistryContext.Provider>,
    );

    const navLinks = await screen.findAllByRole('link', { name: /Units & Display|Food Diary/i });
    // Sorted by contributed `order` (10 before 20)
    expect(navLinks[0]).toHaveTextContent('Units & Display');
    expect(navLinks[1]).toHaveTextContent('Food Diary');

    await user.click(navLinks[0] as HTMLElement);
    expect(await screen.findByText('General settings panel content')).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Settings' }),
    ).toHaveAttribute('href', '/settings');
    unmount();

    // 2. Desktop (>= 1024px): SplitPane markup + active section mounted + axe-core clean
    stubDesktopMatchMedia(true);
    const desktopRouter = createTestRouter('/settings/diary', registry);
    const { container } = render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={desktopRouter} />
      </RegistryContext.Provider>,
    );

    expect(await screen.findByText('Diary settings panel content')).toBeInTheDocument();
    expect(container.querySelector('[data-split-pane="sidebar-detail"]')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: {
        'color-contrast': { enabled: false },
      },
    });
    expect(
      results.violations.map((v) => `${v.id}: ${v.help}`),
      JSON.stringify(results.violations, null, 2),
    ).toEqual([]);
  });

  it('renders NotFound for unknown URLs and unknown /settings/$section slugs', async () => {
    const router = createTestRouter('/settings/does-not-exist');
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/today');
    expect(screen.getByRole('link', { name: 'Open Food Diary' })).toHaveAttribute('href', '/food');
  });

  it('catches render errors in ErrorBoundary, logs via DiagnosticsLogger, and recovers', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const logSpy = vi.fn();
    setDiagnosticsLogger({ log: logSpy });

    let shouldThrow = true;
    function Flaky() {
      if (shouldThrow) throw new Error('boom');
      return <p>Recovered content</p>;
    }

    render(
      <ErrorBoundary area="test">
        <Flaky />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(logSpy).toHaveBeenCalledWith('error', 'test', 'react_error_boundary', { name: 'Error' });

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByText('Recovered content')).toBeInTheDocument();
    });
  });
});
