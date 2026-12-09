import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { useState } from 'react';
import { RouterProvider } from '@tanstack/react-router';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { Droplets, Dumbbell } from 'lucide-react';
import type { Workbox } from 'workbox-window';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { deleteDatabase, ensureMeta, fillBootSnapshot, getSettings, openDb, put } from '@/db';
import { errorCopy } from '@/features/account';
import { pendingLogEntries, resetLog } from '@/lib/log';
import { setUpdateWaiting } from '@/lib/updateStatus';
import { SYNC_ATTENTION_CODES, resetSyncStatusForTests, setSyncStatus } from '@/sync';
import { STATUS_ATTENTION_CODES, STATUS_COPY } from '@/sync/engine';
import { ModalDialog } from '@/ui/Dialog';
import { resetToastsForTests } from '@/ui/Toast';
import { ErrorBoundary, setDiagnosticsLogger } from './ErrorBoundary';
import {
  applyUpdate,
  isUpdateDeferred,
  resetUpdateStateForTests,
  setServiceWorkerRegistrationForTests,
} from './pwa';
import { ALL_FEATURE_CONTRIBUTIONS, RegistryContext, buildRegistry } from './registry';
import { createTestRouter } from './router';
import { originTab, setShellLazyLoadersForTests } from './Shell';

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
    // Pre-warm lazy shell and overlay modules so Vite transform time never races hook or findBy timeouts under host load.
    await Promise.all([
      import('@/ui/Dialog'),
      import('@/ui/Switch'),
      import('./CommandOverlays'),
      import('./MoreHub'),
      import('./SettingsHost'),
      import('@/features/today/CustomizeTodaySheet'),
    ]);
  }, 60_000);

  afterEach(() => {
    window.localStorage.clear();
    resetSyncStatusForTests();
    resetToastsForTests();
    resetUpdateStateForTests();
    resetLog();
    setDiagnosticsLogger(null);
    setShellLazyLoadersForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('redirects `/` to `/today`, renders one main landmark, skip link, and empty Today hub', async () => {
    // A returning user: the first-run redirect (B7a1) sends a fresh database to /welcome instead.
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta();
    await put('settings', { ...(await getSettings()), onboardingCompletedAt: 1_700_000_000_000 });
    await fillBootSnapshot(db);
    // The empty hub is what the shell shows when no feature contributes a Today card, so the fixture keeps every
    // feature's routes but drops their cards (a feature that adds a card must not turn this shell test red).
    const registry = buildRegistry(
      ALL_FEATURE_CONTRIBUTIONS.map((contribution) => ({ ...contribution, todayCards: [] })),
    );
    const router = createTestRouter('/', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );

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

    // Open Customize sheet, verify axe-core clean (all impacts), move Nutrition up, and hide Today's workout
    await user.click(screen.getByRole('button', { name: 'Customize' }));
    expect(
      await screen.findByRole('heading', { name: 'Customize Today' }, { timeout: 15_000 }),
    ).toBeInTheDocument();

    const sheetAxe = await axe.run(document.body, {
      rules: {
        // jsdom has no layout/CSS cascade; colour contrast is verified by D1's checker and E2E pages.
        'color-contrast': { enabled: false },
      },
    });
    expect(
      sheetAxe.violations.map((v) => `${v.impact ?? 'unknown'}:${v.id}: ${v.help}`),
      JSON.stringify(sheetAxe.violations, null, 2),
    ).toEqual([]);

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
    expect(
      within(main).getByRole('link', { name: /^Settings\s*Units, diary and training$/ }),
    ).toHaveAttribute('href', '/settings');
    // NAV-A P8: the phone title row has a Settings gear and a sync badge that links to Account & Sync.
    const header = within(main).getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings',
    );
    expect(
      within(header).getByRole('link', {
        name: 'Sync status: Offline · 2 saved, Account and Sync',
      }),
    ).toHaveAttribute('href', '/account');
    expect(within(header).queryByRole('button', { name: /^Sync status/ })).toBeNull();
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
            Component: () => <p>Diary settings panel content</p>,
          },
          {
            id: 'general',
            title: 'Units & Display',
            description: 'Units, energy and shortcuts',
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
    // Sorted strictly by canonical `SETTINGS_SECTION_IDS` order (`general` before `diary`)
    expect(navLinks[0]).toHaveTextContent('Units & Display');
    expect(navLinks[1]).toHaveTextContent('Food Diary');

    await user.click(navLinks[0] as HTMLElement);
    expect(await screen.findByText('General settings panel content')).toBeInTheDocument();
    // NAV-B: the back link goes to the previous in-app page (here Settings itself) and reads "Back to <page>".
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: /^Back to Settings/ }),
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
        // jsdom has no layout/CSS cascade; colour contrast is verified by D1's checker and E2E pages.
        'color-contrast': { enabled: false },
      },
    });
    expect(
      results.violations.map((v) => `${v.impact ?? 'unknown'}:${v.id}: ${v.help}`),
      JSON.stringify(results.violations, null, 2),
    ).toEqual([]);
  });

  it('marks the iPhone More tab active on /more, /settings, /settings/general, and contributed moreLinks routes', async () => {
    stubDesktopMatchMedia(false);
    const registry = buildRegistry([
      {
        settingsSections: [
          {
            id: 'general',
            title: 'Units & Display',
            Component: () => <p>General section</p>,
          },
        ],
        moreLinks: [
          {
            id: 'more.custom-hub',
            group: 'tracking',
            title: 'Custom Hub',
            to: '/custom-more-route',
            order: 99,
          },
        ],
      },
    ]);

    for (const path of ['/more', '/settings', '/settings/general', '/custom-more-route']) {
      const router = createTestRouter(path, registry);
      const { unmount } = render(
        <RegistryContext.Provider value={registry}>
          <RouterProvider router={router} />
        </RegistryContext.Provider>,
      );

      await waitFor(() => {
        const bottomNav = screen.getByRole('navigation', { name: 'Bottom navigation' });
        const moreTab = within(bottomNav).getByRole('link', { name: 'More' });
        expect(moreTab).toHaveAttribute('aria-current', 'page');
      });
      unmount();
    }
  });

  it('falls back focus to <main> when a modal opener is removed before the dialog closes', async () => {
    const user = userEvent.setup();

    function DisappearingOpenerHarness() {
      const [showOpener, setShowOpener] = useState(true);
      const [open, setOpen] = useState(false);
      const [opener, setOpener] = useState<HTMLElement | null>(null);

      return (
        <main id="main-content" tabIndex={-1}>
          {showOpener ? (
            <button
              type="button"
              onClick={(e) => {
                setOpener(e.currentTarget);
                setOpen(true);
                setShowOpener(false);
              }}
            >
              Temporary opener
            </button>
          ) : null}
          <ModalDialog isOpen={open} onOpenChange={setOpen} opener={opener} title="Confirm action">
            <p>Modal body</p>
          </ModalDialog>
        </main>
      );
    }

    render(<DisappearingOpenerHarness />);
    await user.click(screen.getByRole('button', { name: 'Temporary opener' }));
    expect(await screen.findByRole('heading', { name: 'Confirm action' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close Confirm action' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('main'));
    });
  });

  it('moves focus to <main> after a navigating Command Palette command, and returns focus to opener for non-navigating commands', async () => {
    const user = userEvent.setup();
    const nonNavAction = vi.fn();
    const registry = buildRegistry([
      {
        quickActions: [
          { id: 'water', label: '+250 ml water', icon: Droplets, order: 1, run: nonNavAction },
        ],
      },
    ]);

    const router = createTestRouter('/today', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: /Today/i })).toBeInTheDocument();
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar navigation' });
    const addBtn = within(sidebar).getByRole('button', { name: /Add/i });

    // 1. Non-navigating command from focused Add button returns focus to Add button
    addBtn.focus();
    expect(document.activeElement).toBe(addBtn);
    fireEvent.keyDown(addBtn, { key: 'k', ctrlKey: true });
    const search1 = await screen.findByLabelText('Search commands and actions');
    await user.type(search1, '250 ml');
    await user.click(await screen.findByRole('option', { name: /\+250 ml water/i }));
    expect(nonNavAction).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(document.activeElement).toBe(addBtn);
    });

    // 2. Navigating command ("Go to Settings") from focused Add button leaves focus on <main>
    addBtn.focus();
    expect(document.activeElement).toBe(addBtn);
    fireEvent.keyDown(addBtn, { key: 'k', ctrlKey: true });
    const search2 = await screen.findByLabelText('Search commands and actions');
    await user.type(search2, 'Go to Settings');
    await user.click(await screen.findByRole('option', { name: /Go to Settings/i }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('main'));
    });
    // Deferred focus restoration (nested requestAnimationFrame) must not steal focus back.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(document.activeElement).toBe(screen.getByRole('main'));
  }, 20_000);

  it('renders NotFound with top safe-area padding for unknown URLs and unknown /settings/$section slugs', async () => {
    const router = createTestRouter('/settings/does-not-exist');
    render(<RouterProvider router={router} />);

    const heading = await screen.findByRole('heading', { level: 1, name: 'Page not found' });
    expect(heading).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/today');
    expect(screen.getByRole('link', { name: 'Open Food Diary' })).toHaveAttribute('href', '/food');
    const wrapper = screen.getByRole('main').firstElementChild;
    expect(wrapper?.className).toContain('pt-[calc(var(--space-12)+var(--safe-top))]');
  });

  it('places shell banner slots in .shell-banners directly before <main> (empty when null) and drops theme from More', async () => {
    // 1. Populated banner slot precedes <main> so `.shell-banners:not(:empty) + main` zeroes nested --safe-top.
    const withBannerRegistry = buildRegistry([
      {
        shellSlots: [
          {
            id: 'test.offlineBanner',
            area: 'banner',
            Component: () => (
              <div role="status" data-ui="banner">
                Offline notice
              </div>
            ),
          },
        ],
      },
    ]);
    const bannerRouter = createTestRouter('/more', withBannerRegistry);
    const { container, unmount } = render(
      <RegistryContext.Provider value={withBannerRegistry}>
        <RouterProvider router={bannerRouter} />
      </RegistryContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeVisible();
    const bannerRegion = container.querySelector('[data-shell-banners]');
    expect(bannerRegion).not.toBeNull();
    expect(bannerRegion?.className).toContain('shell-banners');
    expect(bannerRegion?.textContent).toContain('Offline notice');
    expect(bannerRegion?.nextElementSibling?.tagName).toBe('MAIN');
    // More hub Settings subtitle no longer mentions theme.
    const settingsLink = within(screen.getByRole('main')).getByRole('link', {
      name: /^Settings\s*Units, diary and training$/,
    });
    expect(settingsLink.textContent).not.toMatch(/theme/i);
    unmount();

    // 2. When a registered banner slot renders null, .shell-banners stays :empty so CSS collapses it.
    const nullBannerRegistry = buildRegistry([
      {
        shellSlots: [
          {
            id: 'test.hiddenBanner',
            area: 'banner',
            Component: () => null,
          },
        ],
      },
    ]);
    const nullRouter = createTestRouter('/today', nullBannerRegistry);
    const { container: nullContainer } = render(
      <RegistryContext.Provider value={nullBannerRegistry}>
        <RouterProvider router={nullRouter} />
      </RegistryContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    const emptyRegion = nullContainer.querySelector('[data-shell-banners]');
    expect(emptyRegion).not.toBeNull();
    expect(emptyRegion?.childNodes.length).toBe(0);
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

  it('defers the Restart toast while loadUpdateDeferral is pending, shows it on null, suppresses with polite announcement on a message, and never blocks on a rejected loader', async () => {
    const messageSkipWaiting = vi.fn();
    setServiceWorkerRegistrationForTests(
      {
        waiting: null,
        update: vi.fn().mockResolvedValue(undefined),
      } as unknown as ServiceWorkerRegistration,
      { messageSkipWaiting } as unknown as Workbox,
    );

    // 1. Pending loader: not called while updateWaiting is false; once waiting, suppresses toast and applyUpdate().
    let resolveLoader!: (hook: () => string | null) => void;
    const loaderSpy = vi.fn(
      () =>
        new Promise<() => string | null>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    let activeReason: string | null = 'Update installs after your workout';
    const listeners = new Set<() => void>();
    function useControllableDeferral(): string | null {
      const [, setTick] = useState(0);
      useState(() => {
        const cb = () => {
          setTick((n) => n + 1);
        };
        listeners.add(cb);
        return undefined;
      });
      return activeReason;
    }

    const registry1 = buildRegistry([{ loadUpdateDeferral: loaderSpy }]);
    const router1 = createTestRouter('/more', registry1);
    const view1 = render(
      <RegistryContext.Provider value={registry1}>
        <RouterProvider router={router1} />
      </RegistryContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeInTheDocument();
    expect(loaderSpy).not.toHaveBeenCalled();

    act(() => {
      setUpdateWaiting(true);
    });

    await waitFor(() => {
      expect(loaderSpy).toHaveBeenCalledTimes(1);
    });
    // Still pending: no toast and applyUpdate() is a no-op.
    expect(screen.queryByRole('button', { name: 'Restart' })).not.toBeInTheDocument();
    applyUpdate();
    expect(messageSkipWaiting).not.toHaveBeenCalled();

    // 2. Resolved hook returning a message: suppresses toast and announces politely once.
    act(() => {
      resolveLoader(useControllableDeferral);
    });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Update installs after your workout');
    });
    expect(screen.queryByRole('button', { name: 'Restart' })).not.toBeInTheDocument();
    applyUpdate();
    expect(messageSkipWaiting).not.toHaveBeenCalled();

    // 3. Once the hook resolves to null (workout finished), shows the Update ready toast and enables Restart.
    act(() => {
      activeReason = null;
      for (const cb of listeners) cb();
    });
    const region1 = await screen.findByRole('region', { name: 'Notifications' });
    expect(within(region1).getByText('Update ready')).toBeInTheDocument();
    expect(within(region1).getByRole('button', { name: 'Restart' })).toBeInTheDocument();
    applyUpdate();
    expect(messageSkipWaiting).toHaveBeenCalledTimes(1);
    view1.unmount();

    // 4. Loader resolving immediately to () => null shows the toast directly.
    resetToastsForTests();
    resetUpdateStateForTests();
    const nullRegistry = buildRegistry([{ loadUpdateDeferral: () => Promise.resolve(() => null) }]);
    const router2 = createTestRouter('/more', nullRegistry);
    const view2 = render(
      <RegistryContext.Provider value={nullRegistry}>
        <RouterProvider router={router2} />
      </RegistryContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeInTheDocument();
    act(() => {
      setUpdateWaiting(true);
    });
    const region2 = await screen.findByRole('region', { name: 'Notifications' });
    expect(within(region2).getByText('Update ready')).toBeInTheDocument();
    expect(within(region2).getByRole('button', { name: 'Restart' })).toBeInTheDocument();
    view2.unmount();

    // 5. Rejected import logs an error and does not block updates.
    resetToastsForTests();
    resetUpdateStateForTests();
    resetLog();
    const rejectRegistry = buildRegistry([
      {
        loadUpdateDeferral: () => Promise.reject(new TypeError('ChunkLoadError')),
      },
    ]);
    const router3 = createTestRouter('/more', rejectRegistry);
    const view3 = render(
      <RegistryContext.Provider value={rejectRegistry}>
        <RouterProvider router={router3} />
      </RegistryContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeInTheDocument();
    act(() => {
      setUpdateWaiting(true);
    });
    const region3 = await screen.findByRole('region', { name: 'Notifications' }, { timeout: 4000 });
    expect(within(region3).getByText('Update ready')).toBeInTheDocument();
    expect(within(region3).getByRole('button', { name: 'Restart' })).toBeInTheDocument();
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'error',
        area: 'pwa',
        code: 'deferral.loadFailed',
        data: { error: 'TypeError' },
      }),
    );
    view3.unmount();
  });

  it('loads the lazy sidebar SyncBadge only at lg+ (min-width: 1024px) and keeps ui/SyncBadge.tsx out of the initial-route module list', async () => {
    setSyncStatus({
      state: 'upToDate',
      pending: 0,
      lastSyncAt: Date.now() - 10_000,
      message: null,
    });
    const loadSidebarSpy = vi.fn(() => import('./SidebarSyncBadge'));
    setShellLazyLoadersForTests({ loadSidebarBadge: loadSidebarSpy });

    // Below 1024px (iPhone): SidebarSyncBadge is never imported.
    stubDesktopMatchMedia(false);
    const registryMobile = buildRegistry([]);
    const routerMobile = createTestRouter('/today', registryMobile);
    const mobileView = render(
      <RegistryContext.Provider value={registryMobile}>
        <RouterProvider router={routerMobile} />
      </RegistryContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(loadSidebarSpy).not.toHaveBeenCalled();
    mobileView.unmount();

    // At 1024px+ (desktop): SidebarSyncBadge loads and renders inside the sidebar.
    stubDesktopMatchMedia(true);
    const registry = buildRegistry([]);
    const router = createTestRouter('/today', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );

    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar navigation' });
    const badge = await within(sidebar).findByRole('button', {
      name: 'Sync status: Synced just now',
    });
    expect(badge).toBeInTheDocument();
    expect(loadSidebarSpy).toHaveBeenCalledTimes(1);

    // 1. Source static-import graph from main.tsx must never reach ui/SyncBadge.tsx.
    const webSrcDir = resolve(import.meta.dirname, '..');
    const resolveLocal = (baseDir: string, spec: string): string | null => {
      const base = spec.startsWith('@/')
        ? resolve(webSrcDir, spec.slice(2))
        : spec.startsWith('.')
          ? resolve(baseDir, spec)
          : null;
      if (!base) return null;
      for (const cand of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        resolve(base, 'index.ts'),
        resolve(base, 'index.tsx'),
      ]) {
        if (existsSync(cand) && !cand.endsWith('/src') && /\.(ts|tsx)$/.test(cand)) return cand;
      }
      return null;
    };
    const visited = new Set<string>();
    const queue = [resolve(webSrcDir, 'main.tsx')];
    const staticImportRe =
      /\b(?:import|export)\s+(?!type\b)(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || visited.has(current)) continue;
      visited.add(current);
      const code = readFileSync(current, 'utf8');
      for (const m of code.matchAll(staticImportRe)) {
        const spec = m[1];
        if (!spec) continue;
        const next = resolveLocal(dirname(current), spec);
        if (next && !visited.has(next)) queue.push(next);
      }
    }
    const syncBadgeFile = resolve(webSrcDir, 'ui/SyncBadge.tsx');
    expect(visited.has(syncBadgeFile)).toBe(false);

    // 2. When a production build is present, verify chunk-modules.json's initial-route module list too.
    const distDir = resolve(webSrcDir, '../dist');
    const indexHtmlPath = resolve(distDir, 'index.html');
    const chunkReportPath = resolve(webSrcDir, '../node_modules/.vite/chunk-modules.json');
    if (existsSync(indexHtmlPath) && existsSync(chunkReportPath)) {
      const html = readFileSync(indexHtmlPath, 'utf8');
      const report = JSON.parse(readFileSync(chunkReportPath, 'utf8')) as {
        readonly chunks: Readonly<Record<string, Readonly<Record<string, number>>>>;
      };
      const seenChunks = new Set<string>();
      const chunkQueue = [...html.matchAll(/(?:src|href)=["']\/(assets\/[^"']+\.js)["']/g)].map(
        (m) => m[1] ?? '',
      );
      while (chunkQueue.length > 0) {
        const chunk = chunkQueue.shift();
        if (!chunk || seenChunks.has(chunk)) continue;
        seenChunks.add(chunk);
        const chunkFile = resolve(distDir, chunk);
        if (!existsSync(chunkFile)) continue;
        const js = readFileSync(chunkFile, 'utf8');
        for (const m of js.matchAll(
          /\b(?:import|export)\b[^;{}]*?(?:\{[^}]*\})?[^;]*?\bfrom\s*["'](\.[^"']+\.js)["']|\bimport\s*["'](\.[^"']+\.js)["']/g,
        )) {
          const rel = m[1] ?? m[2];
          if (rel) chunkQueue.push(`assets/${rel.replace(/^\.\//, '')}`);
        }
      }
      const initialModuleIds = new Set<string>();
      for (const chunk of seenChunks) {
        for (const id of Object.keys(report.chunks[chunk] ?? {})) {
          initialModuleIds.add(id);
        }
      }
      expect(initialModuleIds.has('apps/web/src/ui/SyncBadge.tsx')).toBe(false);
    }
  });

  it('survives rejected SidebarSyncBadge and UpdateDeferralHost imports, logs warn once each, and releases deferral so Update ready toast shows', async () => {
    stubDesktopMatchMedia(true);
    const messageSkipWaiting = vi.fn();
    setServiceWorkerRegistrationForTests(
      {
        waiting: null,
        update: vi.fn().mockResolvedValue(undefined),
      } as unknown as ServiceWorkerRegistration,
      { messageSkipWaiting } as unknown as Workbox,
    );

    setShellLazyLoadersForTests({
      loadSidebarBadge: () =>
        Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
      loadUpdateDeferralHost: () =>
        Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    });

    const registry = buildRegistry([
      {
        loadUpdateDeferral: () => Promise.resolve(() => 'Update installs after your workout'),
      },
    ]);
    const router = createTestRouter('/today', registry);
    render(
      <RegistryContext.Provider value={registry}>
        <RouterProvider router={router} />
      </RegistryContext.Provider>,
    );

    // Sidebar navigation and Today heading remain intact with no error screen or toast.
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar navigation' });
    expect(within(sidebar).getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    expect(within(sidebar).getByRole('navigation', { name: 'Secondary navigation' })).toBeVisible();
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/unexpected error/i)).not.toBeInTheDocument();

    await waitFor(
      () => {
        const sidebarLogs = pendingLogEntries().filter(
          (e) =>
            e.level === 'warn' &&
            e.area === 'app' &&
            e.code === 'lazy_chunk_failed' &&
            (e.data as { readonly chunk?: string } | undefined)?.chunk === 'SidebarSyncBadge',
        );
        expect(sidebarLogs).toHaveLength(1);
      },
      { timeout: 4000 },
    );

    // Triggering an update while UpdateDeferralHost fails releases deferral and shows the Update ready toast.
    act(() => {
      setUpdateWaiting(true);
    });

    const notifRegion = await screen.findByRole(
      'region',
      { name: 'Notifications' },
      { timeout: 4000 },
    );
    expect(
      await within(notifRegion).findByText('Update ready', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(within(notifRegion).getByRole('button', { name: 'Restart' })).toBeInTheDocument();
    expect(isUpdateDeferred()).toBe(false);
    applyUpdate();
    expect(messageSkipWaiting).toHaveBeenCalledTimes(1);

    const hostLogs = pendingLogEntries().filter(
      (e) =>
        e.level === 'warn' &&
        e.area === 'app' &&
        e.code === 'lazy_chunk_failed' &&
        (e.data as { readonly chunk?: string } | undefined)?.chunk === 'UpdateDeferralHost',
    );
    expect(hostLogs).toHaveLength(1);

    // M5: clearing the first waiting update and triggering a second update after UpdateDeferralHost
    // failed must NOT re-set update deferral.
    act(() => {
      setUpdateWaiting(false);
    });
    expect(isUpdateDeferred()).toBe(false);

    act(() => {
      setUpdateWaiting(true);
    });
    expect(isUpdateDeferred()).toBe(false);
    const notifRegion2 = await screen.findByRole('region', { name: 'Notifications' });
    expect(await within(notifRegion2).findByText('Update ready')).toBeInTheDocument();
    applyUpdate();
    expect(messageSkipWaiting).toHaveBeenCalledTimes(2);
  });

  it('catches render-time SidebarSyncBadge and UpdateDeferralHost errors in InertBoundary, shows fallback, keeps Shell up, and logs warn without message text', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      stubDesktopMatchMedia(true);
      const messageSkipWaiting = vi.fn();
      setServiceWorkerRegistrationForTests(
        {
          waiting: null,
          update: vi.fn().mockResolvedValue(undefined),
        } as unknown as ServiceWorkerRegistration,
        { messageSkipWaiting } as unknown as Workbox,
      );

      setShellLazyLoadersForTests({
        loadSidebarBadge: () =>
          Promise.resolve({
            SidebarSyncBadge: () => {
              throw new RangeError('secret_sidebar_canary_render_failure');
            },
          }),
        loadUpdateDeferralHost: () =>
          Promise.resolve({
            UpdateDeferralHost: () => {
              throw new URIError('secret_host_canary_render_failure');
            },
          }),
      });

      const registry = buildRegistry([
        {
          loadUpdateDeferral: () => Promise.resolve(() => 'Update installs after your workout'),
        },
      ]);
      const router = createTestRouter('/today', registry);
      render(
        <RegistryContext.Provider value={registry}>
          <RouterProvider router={router} />
        </RegistryContext.Provider>,
      );

      const sidebar = await screen.findByRole('complementary', { name: 'Sidebar navigation' });
      await waitFor(() => {
        const sidebarRenderLogs = pendingLogEntries().filter(
          (e) =>
            e.area === 'app' &&
            e.code === 'lazy_render_failed' &&
            (e.data as { readonly chunk?: string } | undefined)?.chunk === 'SidebarSyncBadge',
        );
        expect(sidebarRenderLogs).toEqual([
          expect.objectContaining({
            level: 'warn',
            area: 'app',
            code: 'lazy_render_failed',
            data: { chunk: 'SidebarSyncBadge', error: 'RangeError' },
          }),
        ]);
      });
      expect(within(sidebar).getByTestId('sidebar-sync-badge-placeholder')).toBeInTheDocument();
      expect(within(sidebar).getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
      expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument();

      // Trigger first update -> UpdateDeferralHost throws at render time -> fallback releases deferral and shows toast.
      act(() => {
        setUpdateWaiting(true);
      });
      await waitFor(() => {
        const hostRenderLogs = pendingLogEntries().filter(
          (e) =>
            e.area === 'app' &&
            e.code === 'lazy_render_failed' &&
            (e.data as { readonly chunk?: string } | undefined)?.chunk === 'UpdateDeferralHost',
        );
        expect(hostRenderLogs).toEqual([
          expect.objectContaining({
            level: 'warn',
            area: 'app',
            code: 'lazy_render_failed',
            data: { chunk: 'UpdateDeferralHost', error: 'URIError' },
          }),
        ]);
      });
      expect(isUpdateDeferred()).toBe(false);
      const notifRegion = await screen.findByRole('region', { name: 'Notifications' });
      expect(await within(notifRegion).findByText('Update ready')).toBeInTheDocument();

      // Second update after render-time host failure also stays undeferred.
      act(() => {
        setUpdateWaiting(false);
      });
      act(() => {
        setUpdateWaiting(true);
      });
      expect(isUpdateDeferred()).toBe(false);

      const serializedLogs = JSON.stringify(pendingLogEntries());
      expect(serializedLogs).not.toContain('secret_sidebar_canary_render_failure');
      expect(serializedLogs).not.toContain('secret_host_canary_render_failure');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('pairs every sync/engine STATUS_COPY entry with a typed attentionCode and stays aligned with account errorCopy', async () => {
    const copyKeys = Object.keys(STATUS_COPY).sort();
    const codeKeys = Object.keys(STATUS_ATTENTION_CODES).sort();
    expect(copyKeys.length).toBeGreaterThanOrEqual(6);
    expect(codeKeys).toEqual(copyKeys);

    for (const key of copyKeys as (keyof typeof STATUS_COPY)[]) {
      const code = STATUS_ATTENTION_CODES[key];
      expect(SYNC_ATTENTION_CODES).toContain(code);
      expect(code).not.toBe('other');
      expect(STATUS_COPY[key].length).toBeGreaterThan(0);
    }

    // Wire error codes shared with account errorCopy keep identical user-facing text and typed codes.
    const wirePairs = [
      ['staleKey', 'stale_key'],
      ['quota', 'quota_exceeded'],
      ['tooLarge', 'payload_too_large'],
      ['badRequest', 'bad_request'],
      ['forbidden', 'forbidden'],
    ] as const;
    for (const [statusKey, wireCode] of wirePairs) {
      expect(STATUS_ATTENTION_CODES[statusKey]).toBe(wireCode);
      expect(await errorCopy(wireCode)).toBe(STATUS_COPY[statusKey]);
    }
  });
});

describe('originTab (NAV-B P6)', () => {
  it('keeps check-in under Today and Targets under Progress when opened from there', () => {
    expect(originTab('/check-in', '/today', 'phone')).toBe('/today');
    expect(originTab('/check-in', '/', 'desktop')).toBe('/today');
    expect(originTab('/targets', '/progress', 'phone')).toBe('/progress');
    expect(originTab('/targets', '/progress/strength', 'phone')).toBe('/progress');
  });

  it('uses the usual mapping otherwise', () => {
    // The desktop sidebar lists Targets itself.
    expect(originTab('/targets', '/progress', 'desktop')).toBeNull();
    expect(originTab('/check-in', '/more', 'phone')).toBeNull();
    expect(originTab('/targets', '/today', 'phone')).toBeNull();
    // Nothing kept (a new tab, a relaunch).
    expect(originTab('/check-in', null, 'phone')).toBeNull();
  });
});
