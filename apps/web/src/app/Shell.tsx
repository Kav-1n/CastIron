import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import {
  Activity,
  BookOpen,
  Download,
  Dumbbell,
  HelpCircle,
  Keyboard,
  Menu as MenuIcon,
  Plus,
  Settings,
  Stethoscope,
  Sun,
  Target,
  TrendingUp,
  User,
  Utensils,
} from 'lucide-react';
import { errorCode, log } from '@/lib/log';
import { useSyncStatus } from '@/sync/status';
import { BrandMark } from '@/ui/BrandMark';
import { Button } from '@/ui/Button';
import { SyncBadge } from '@/ui/SyncBadge';
import { ToastRegion, announcePolite, dismissToast, pushToast } from '@/ui/Toast';
import { CommandProvider, isMacPlatform, useCommandsOverlay } from './commands';
import type { UpdateDeferralHook, UpdateDeferralLoader } from './contributions';
import { ErrorBoundary } from './ErrorBoundary';
import { isMoreTabPath } from './morePaths';
import { applyUpdate, setUpdateDeferred, useUpdateAvailable } from './pwa';
import { useAppRegistry } from './registry';

interface NavEntry {
  readonly to: string;
  readonly label: string;
  readonly icon: typeof Sun;
}

const MOBILE_TABS: readonly NavEntry[] = [
  { to: '/today', label: 'Today', icon: Sun },
  { to: '/food', label: 'Food', icon: Utensils },
  { to: '/train', label: 'Train', icon: Dumbbell },
  { to: '/progress', label: 'Progress', icon: TrendingUp },
  { to: '/more', label: 'More', icon: MenuIcon },
];

const SIDEBAR_PRIMARY: readonly NavEntry[] = [
  { to: '/today', label: 'Today', icon: Sun },
  { to: '/food', label: 'Food', icon: Utensils },
  { to: '/train', label: 'Train', icon: Dumbbell },
  { to: '/progress', label: 'Progress', icon: TrendingUp },
  { to: '/body', label: 'Body', icon: Activity },
];

const SIDEBAR_SECONDARY: readonly NavEntry[] = [
  { to: '/targets', label: 'Targets', icon: Target },
  { to: '/food/library/foods', label: 'Food Library', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/account', label: 'Account', icon: User },
  { to: '/data', label: 'Data', icon: Download },
  { to: '/about', label: 'About', icon: HelpCircle },
];

function isPathActive(pathname: string, target: string): boolean {
  if (pathname === target) return true;
  if (target === '/food/library/foods') {
    return pathname.startsWith('/food/library');
  }
  if (target === '/food') {
    return pathname.startsWith('/food/') && !pathname.startsWith('/food/library');
  }
  return pathname.startsWith(`${target}/`);
}

function shouldHideChrome(pathname: string): boolean {
  return (
    pathname === '/welcome' ||
    pathname.startsWith('/onboarding') ||
    /^\/food\/[^/]+\/scan$/.test(pathname)
  );
}

function routeDocumentTitle(pathname: string): string {
  if (pathname === '/today' || pathname === '/') return 'Today · Castiron';
  if (pathname === '/more') return 'More · Castiron';
  if (pathname === '/settings' || pathname.startsWith('/settings/')) return 'Settings · Castiron';
  if (pathname.startsWith('/food')) return 'Food · Castiron';
  if (pathname.startsWith('/train')) return 'Train · Castiron';
  if (pathname.startsWith('/progress')) return 'Progress · Castiron';
  if (pathname.startsWith('/body')) return 'Body · Castiron';
  if (pathname.startsWith('/targets')) return 'Targets · Castiron';
  if (pathname.startsWith('/check-in')) return 'Check-in · Castiron';
  if (pathname.startsWith('/account')) return 'Account · Castiron';
  if (pathname.startsWith('/data')) return 'Export & Import · Castiron';
  if (pathname.startsWith('/about')) return 'About · Castiron';
  if (pathname.startsWith('/diagnostics')) return 'Diagnostics · Castiron';
  return 'Castiron';
}

interface ShellLinkProps {
  readonly to: string;
  readonly active?: boolean;
  readonly className: string;
  readonly children: ReactNode;
}

/**
 * Router-aware anchor for stable ARCH §3.3 paths (works seamlessly before and after B5–B8 register
 * their feature routes, while preserving standard middle-click and Cmd/Ctrl-click browser behaviour).
 */
export function ShellLink({ to, active = false, className, children }: ShellLinkProps) {
  const navigate = useNavigate();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    void navigate({ href: to });
  };

  return (
    <a
      href={to}
      aria-current={active ? 'page' : undefined}
      onClick={handleClick}
      className={className}
    >
      {children}
    </a>
  );
}

/** Accessible fallback for unknown URLs (D1 `screens/account-settings-data.md` Route 7). */
export function NotFound() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-[calc(var(--space-12)+var(--safe-top))] pb-12 lg:px-6">
      <div
        data-ui="card"
        className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-6 shadow-[var(--shadow-sm)]"
      >
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-[length:var(--text-2xl)] font-bold tracking-tight text-fg">
            Page not found
          </h1>
          <p className="m-0 text-[length:var(--text-base)] text-fg-muted">
            There&apos;s nothing at this address.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            to="/today"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-md)] bg-accent px-4 text-[length:var(--text-base)] font-semibold text-fg-on-accent no-underline transition-colors hover:bg-accent-hover"
          >
            Back to Today
          </Link>
          <ShellLink
            to="/food"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-4 text-[length:var(--text-base)] font-semibold text-fg no-underline transition-colors hover:bg-surface-interactive-hover"
          >
            Open Food Diary
          </ShellLink>
        </div>
      </div>
    </div>
  );
}

function DesktopSidebar({ pathname }: { readonly pathname: string }) {
  const syncStatus = useSyncStatus();
  const { openPalette, openShortcuts } = useCommandsOverlay();
  const isMac = isMacPlatform();

  return (
    <aside
      aria-label="Sidebar navigation"
      className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[var(--sidebar-w)] lg:shrink-0 lg:flex-col lg:border-r lg:border-line-subtle lg:bg-surface-sunken"
    >
      <div className="flex flex-col gap-4 p-4">
        <Link
          to="/today"
          className="flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-md)] px-1 text-[length:var(--text-lg)] font-bold tracking-tight text-fg no-underline"
        >
          <BrandMark className="h-7 w-7 rounded-[6px]" />
          <span>Castiron</span>
        </Link>

        <Button
          variant="primary"
          fullWidth
          leadingIcon={<Plus className="h-4 w-4" />}
          onPress={(event) => {
            openPalette(event.target instanceof HTMLElement ? event.target : null);
          }}
          className="justify-between"
          trailingIcon={
            <kbd className="rounded-[var(--radius-xs)] bg-[color-mix(in_srgb,var(--text-on-accent)_18%,transparent)] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] font-medium">
              {isMac ? '⌘K' : 'Ctrl+K'}
            </kbd>
          }
        >
          Add
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 pb-4">
        <nav aria-label="Primary navigation" className="flex flex-col gap-1">
          {SIDEBAR_PRIMARY.map((item) => {
            const Icon = item.icon;
            const active = isPathActive(pathname, item.to);
            return (
              <ShellLink
                key={item.to}
                to={item.to}
                active={active}
                className={`flex min-h-[44px] items-center gap-3 rounded-[var(--radius-md)] px-3 text-[length:var(--text-base)] no-underline transition-colors duration-[var(--duration-fast)] ${active ? 'bg-surface-selected font-semibold text-accent-text' : 'font-medium text-fg-muted hover:bg-surface-interactive hover:text-fg'}`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </ShellLink>
            );
          })}
        </nav>

        <div className="h-px bg-line-subtle" role="separator" />

        <nav aria-label="Secondary navigation" className="flex flex-col gap-1">
          {SIDEBAR_SECONDARY.map((item) => {
            const Icon = item.icon;
            const active = isPathActive(pathname, item.to);
            return (
              <ShellLink
                key={item.to}
                to={item.to}
                active={active}
                className={`flex min-h-[44px] items-center gap-3 rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] no-underline transition-colors duration-[var(--duration-fast)] ${active ? 'bg-surface-selected font-semibold text-accent-text' : 'font-medium text-fg-muted hover:bg-surface-interactive hover:text-fg'}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </ShellLink>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-2 border-t border-line-subtle p-3">
        <SyncBadge
          status={syncStatus}
          className="w-full justify-start"
          popoverFooter={
            <>
              <ShellLink
                to="/account"
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-medium text-accent-text underline"
              >
                Account &amp; Sync
              </ShellLink>
              <ShellLink
                to="/diagnostics"
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-medium text-fg-muted underline"
              >
                Diagnostics
              </ShellLink>
            </>
          }
        />
        <div className="flex items-center justify-between gap-1">
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Keyboard className="h-4 w-4" />}
            onPress={(event) => {
              openShortcuts(event.target instanceof HTMLElement ? event.target : null);
            }}
            aria-label="Keyboard shortcuts"
            className="text-fg-muted"
          >
            Shortcuts
          </Button>
          <ShellLink
            to="/diagnostics"
            active={isPathActive(pathname, '/diagnostics')}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
          >
            <Stethoscope className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Diagnostics</span>
          </ShellLink>
        </div>
      </div>
    </aside>
  );
}

function MobileTabBar({ pathname }: { readonly pathname: string }) {
  const registry = useAppRegistry();

  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed right-0 bottom-0 left-0 z-[var(--z-nav)] grid h-[calc(var(--tabbar-h)+var(--safe-bottom))] grid-cols-5 border-t border-line-subtle bg-surface-raised pr-[var(--safe-right)] pb-[var(--safe-bottom)] pl-[var(--safe-left)] lg:hidden"
    >
      {MOBILE_TABS.map((item) => {
        const Icon = item.icon;
        const active =
          item.to === '/more'
            ? isMoreTabPath(pathname, registry.moreLinks)
            : isPathActive(pathname, item.to);
        return (
          <ShellLink
            key={item.to}
            to={item.to}
            active={active}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[length:var(--text-xs)] no-underline transition-colors duration-[var(--duration-fast)] ${active ? 'font-bold text-accent-text' : 'font-medium text-fg-muted hover:text-fg'}`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </ShellLink>
        );
      })}
    </nav>
  );
}

interface ProbeReport {
  readonly settled: boolean;
  readonly message: string | null;
}

function UpdateDeferralProbe({
  index,
  useHook,
  onReport,
}: {
  readonly index: number;
  readonly useHook: UpdateDeferralHook;
  readonly onReport: (index: number, settled: boolean, message: string | null) => void;
}) {
  const message = useHook();

  useEffect(() => {
    onReport(index, true, message);
  }, [index, message, onReport]);

  useEffect(() => {
    return () => {
      onReport(index, false, null);
    };
  }, [index, onReport]);

  return null;
}

function LazyUpdateDeferralProbe({
  index,
  active,
  loader,
  onReport,
}: {
  readonly index: number;
  readonly active: boolean;
  readonly loader: UpdateDeferralLoader;
  readonly onReport: (index: number, settled: boolean, message: string | null) => void;
}) {
  const [state, setState] = useState<
    | { readonly status: 'idle' }
    | { readonly status: 'resolved'; readonly hook: UpdateDeferralHook }
    | { readonly status: 'failed' }
  >({ status: 'idle' });
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active || state.status !== 'idle' || inFlightRef.current) return;
    inFlightRef.current = true;
    loader()
      .then((hook) => {
        if (!mountedRef.current) return;
        setState({ status: 'resolved', hook });
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return;
        log('error', 'pwa', 'deferral.loadFailed', { error: errorCode(err) });
        setState({ status: 'failed' });
        onReport(index, true, null);
      });
  }, [active, index, loader, onReport, state.status]);

  if (state.status !== 'resolved') return null;
  return <UpdateDeferralProbe index={index} useHook={state.hook} onReport={onReport} />;
}

function ShellFrame() {
  const location = useLocation();
  const registry = useAppRegistry();
  const updateAvailable = useUpdateAvailable();
  const mainRef = useRef<HTMLElement | null>(null);
  const initialMountRef = useRef(true);
  const keyboardOpenRef = useRef(false);
  const announcedWaitingRef = useRef(false);
  const [syncReports, setSyncReports] = useState<Readonly<Record<number, ProbeReport>>>({});
  const [loaderReports, setLoaderReports] = useState<Readonly<Record<number, ProbeReport>>>({});

  const pathname = location.pathname;
  const hideChrome = shouldHideChrome(pathname);

  const handleSyncReport = useCallback(
    (index: number, settled: boolean, message: string | null) => {
      setSyncReports((prev) => {
        const cur = prev[index];
        if (cur && cur.settled === settled && cur.message === message) return prev;
        return { ...prev, [index]: { settled, message } };
      });
    },
    [],
  );

  const handleLoaderReport = useCallback(
    (index: number, settled: boolean, message: string | null) => {
      setLoaderReports((prev) => {
        const cur = prev[index];
        if (cur && cur.settled === settled && cur.message === message) return prev;
        return { ...prev, [index]: { settled, message } };
      });
    },
    [],
  );

  // Track iOS software keyboard inset via visualViewport (ADR-0001, D1 tokens.md §4).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const updateInset = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      document.documentElement.style.setProperty('--keyboard-inset', `${inset}px`);
      keyboardOpenRef.current = inset > 100;
      document.documentElement.dataset.keyboardOpen = inset > 100 ? 'true' : 'false';
    };

    updateInset();
    vv.addEventListener('resize', updateInset);
    vv.addEventListener('scroll', updateInset);
    return () => {
      vv.removeEventListener('resize', updateInset);
      vv.removeEventListener('scroll', updateInset);
      document.documentElement.style.setProperty('--keyboard-inset', '0px');
      delete document.documentElement.dataset.keyboardOpen;
    };
  }, []);

  // Update document title and move focus to main landmark on route navigation.
  useEffect(() => {
    document.title = routeDocumentTitle(pathname);
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);

  const syncPending = registry.updateDeferrals.some((_, index) => !syncReports[index]?.settled);
  const loaderPending =
    updateAvailable &&
    registry.updateDeferralLoaders.some((_, index) => !loaderReports[index]?.settled);

  let deferralMessage: string | null = null;
  for (let i = 0; i < registry.updateDeferrals.length; i += 1) {
    const msg = syncReports[i]?.message ?? null;
    if (msg !== null) {
      deferralMessage = msg;
      break;
    }
  }
  if (deferralMessage === null) {
    for (let i = 0; i < registry.updateDeferralLoaders.length; i += 1) {
      const msg = loaderReports[i]?.message ?? null;
      if (msg !== null) {
        deferralMessage = msg;
        break;
      }
    }
  }

  const updateDeferred = syncPending || loaderPending || deferralMessage !== null;

  useLayoutEffect(() => {
    setUpdateDeferred(updateAvailable && updateDeferred);
    return () => {
      setUpdateDeferred(false);
    };
  }, [updateAvailable, updateDeferred]);

  // Surface prompt-mode service worker update toast (ADR-0001 §5, PRD PL-2),
  // deferring while any registered probe or pending loader suppresses restarts.
  useEffect(() => {
    if (!updateAvailable) {
      announcedWaitingRef.current = false;
      dismissToast('castiron.sw.update');
      return;
    }
    if (updateDeferred) {
      dismissToast('castiron.sw.update');
      if (
        deferralMessage !== null &&
        deferralMessage.trim().length > 0 &&
        !announcedWaitingRef.current
      ) {
        announcedWaitingRef.current = true;
        announcePolite(deferralMessage);
      }
      return;
    }
    pushToast({
      id: 'castiron.sw.update',
      variant: 'update',
      message: 'Update ready',
      durationMs: null,
      action: {
        label: 'Restart',
        onAction: () => {
          applyUpdate();
        },
      },
    });
  }, [deferralMessage, updateAvailable, updateDeferred]);

  const bannerSlots = registry.shellSlots.filter((slot) => slot.area === 'banner');
  const floatingSlots = registry.shellSlots.filter((slot) => slot.area === 'floating');

  return (
    <div className="min-h-dvh bg-surface text-fg">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="mx-auto flex min-h-dvh max-w-[var(--shell-max-w)]">
        {!hideChrome ? <DesktopSidebar pathname={pathname} /> : null}

        <div className="flex min-w-0 flex-1 flex-col">
          {bannerSlots.length > 0 ? (
            <div data-shell-banners="" className="shell-banners">
              {bannerSlots.slice(0, 1).map((slot) => {
                const SlotComponent = slot.Component;
                return <SlotComponent key={slot.id} />;
              })}
            </div>
          ) : null}

          <main
            id="main-content"
            ref={mainRef}
            tabIndex={-1}
            className={`min-w-0 flex-1 pr-[var(--safe-right)] pl-[var(--safe-left)] ${hideChrome ? 'pb-[var(--safe-bottom)]' : 'pb-[calc(var(--tabbar-h)+var(--safe-bottom)+24px)] lg:pb-8'}`}
          >
            <ErrorBoundary area="route">
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>

      {floatingSlots.length > 0 ? (
        <aside
          aria-label="Active session controls"
          className="pointer-events-none fixed right-3 bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+8px)] left-3 z-[var(--z-floating)] flex flex-col gap-2 lg:right-6 lg:bottom-6 lg:left-auto lg:w-[380px]"
        >
          {floatingSlots.map((slot) => {
            const SlotComponent = slot.Component;
            return (
              <div key={slot.id} className="pointer-events-auto">
                <SlotComponent />
              </div>
            );
          })}
        </aside>
      ) : null}

      {!hideChrome ? <MobileTabBar pathname={pathname} /> : null}

      {registry.updateDeferrals.map((useHook, index) => (
        <UpdateDeferralProbe
          key={`deferral-sync-${String(index)}`}
          index={index}
          useHook={useHook}
          onReport={handleSyncReport}
        />
      ))}
      {registry.updateDeferralLoaders.map((loader, index) => (
        <LazyUpdateDeferralProbe
          key={`deferral-lazy-${String(index)}`}
          index={index}
          active={updateAvailable}
          loader={loader}
          onReport={handleLoaderReport}
        />
      ))}

      <ToastRegion />
    </div>
  );
}

/** App shell: persistent responsive frame, keyboard command engine, and live regions. */
export function Shell() {
  const location = useLocation();
  const navigate = useNavigate();

  const handleNavigate = (to: string) => navigate({ href: to });

  return (
    <CommandProvider pathname={location.pathname} navigate={handleNavigate}>
      <ShellFrame />
    </CommandProvider>
  );
}
