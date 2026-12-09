import {
  Component,
  Suspense,
  // eslint-disable-next-line no-restricted-syntax -- the loader is already wrapped in quietChunk (K57), so a pagehide-time rejection never reaches a boundary
  lazy,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, Outlet, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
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
import { quietChunk } from '@/lib/quietLazy';
import { useIsDesktop } from '@/lib/useIsDesktop';
import { BrandMark } from '@/ui/BrandMark';
import { Button } from '@/ui/Button';
import { PhoneAddSlotContext } from '@/ui/PhoneAddSlot';
import { NavBackContext, useNavPrevious } from '@/ui/PageHeader';
import { ToastRegion, dismissToast, pushToast } from '@/ui/Toast';
import { CommandProvider, isMacPlatform, useCommandsOverlay } from './commands';
import { ErrorBoundary } from './ErrorBoundary';
import { isMoreTabPath } from './morePaths';
import { PHONE_ADD_MENU } from './PhoneAddMenu';
import { navStackFor, type NavStack } from './navStack';
import { applyUpdate, setUpdateDeferred, useUpdateAvailable } from './pwa';
import { useAppRegistry } from './registry';
import { documentTitle } from './routeTitles';
import type { SidebarSyncBadgeProps } from './SidebarSyncBadge';
import type { UpdateDeferralHostProps } from './UpdateDeferralHost';

function SidebarSyncBadgeFallback() {
  return (
    <div
      aria-hidden="true"
      data-testid="sidebar-sync-badge-placeholder"
      className="flex min-h-[44px] w-full items-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken"
    />
  );
}

interface InertBoundaryProps {
  readonly chunk: 'SidebarSyncBadge' | 'UpdateDeferralHost';
  readonly onCatch?: () => void;
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}

class InertBoundary extends Component<InertBoundaryProps, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown): void {
    log('warn', 'app', 'lazy_render_failed', {
      chunk: this.props.chunk,
      error: errorCode(error),
    });
    this.props.onCatch?.();
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function UpdateDeferralFallback({ updateAvailable }: UpdateDeferralHostProps) {
  useLayoutEffect(() => {
    setUpdateDeferred(false);
  }, [updateAvailable]);

  useEffect(() => {
    if (!updateAvailable) {
      dismissToast('castiron.sw.update');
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
  }, [updateAvailable]);

  return null;
}

type SidebarBadgeLoader = () => Promise<{
  readonly SidebarSyncBadge: (props: SidebarSyncBadgeProps) => ReactNode;
}>;
type UpdateDeferralHostLoader = () => Promise<{
  readonly UpdateDeferralHost: (props: UpdateDeferralHostProps) => ReactNode;
}>;

const defaultSidebarBadgeLoader: SidebarBadgeLoader = () => import('./SidebarSyncBadge');
const defaultUpdateDeferralHostLoader: UpdateDeferralHostLoader = () =>
  import('./UpdateDeferralHost');

let sidebarBadgeFailedLogged = false;
let deferralHostFailedLogged = false;
let updateDeferralHostFailed = false;

function buildLazySidebarSyncBadge(loader: SidebarBadgeLoader) {
  const safeLoad = quietChunk(loader);
  return lazy(() =>
    safeLoad()
      .then((mod) => ({ default: mod.SidebarSyncBadge }))
      .catch((err: unknown) => {
        if (!sidebarBadgeFailedLogged) {
          sidebarBadgeFailedLogged = true;
          log('warn', 'app', 'lazy_chunk_failed', {
            chunk: 'SidebarSyncBadge',
            error: errorCode(err),
          });
        }
        return { default: SidebarSyncBadgeFallback };
      }),
  );
}

function buildLazyUpdateDeferralHost(loader: UpdateDeferralHostLoader) {
  const safeLoad = quietChunk(loader);
  return lazy(() =>
    safeLoad()
      .then((mod) => ({ default: mod.UpdateDeferralHost }))
      .catch((err: unknown) => {
        updateDeferralHostFailed = true;
        if (!deferralHostFailedLogged) {
          deferralHostFailedLogged = true;
          log('warn', 'app', 'lazy_chunk_failed', {
            chunk: 'UpdateDeferralHost',
            error: errorCode(err),
          });
        }
        return { default: UpdateDeferralFallback };
      }),
  );
}

let LazySidebarSyncBadge = buildLazySidebarSyncBadge(defaultSidebarBadgeLoader);
let LazyUpdateDeferralHost = buildLazyUpdateDeferralHost(defaultUpdateDeferralHostLoader);

/** Test hook: overrides lazy shell chunk loaders and resets single-log flags. */
export function setShellLazyLoadersForTests(overrides?: {
  readonly loadSidebarBadge?: SidebarBadgeLoader;
  readonly loadUpdateDeferralHost?: UpdateDeferralHostLoader;
}): void {
  sidebarBadgeFailedLogged = false;
  deferralHostFailedLogged = false;
  updateDeferralHostFailed = false;
  LazySidebarSyncBadge = buildLazySidebarSyncBadge(
    overrides?.loadSidebarBadge ?? defaultSidebarBadgeLoader,
  );
  LazyUpdateDeferralHost = buildLazyUpdateDeferralHost(
    overrides?.loadUpdateDeferralHost ?? defaultUpdateDeferralHostLoader,
  );
}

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

/**
 * The tab or sidebar item a page sits under because of where it was opened from (NAV-B P6), or null for the fixed
 * mapping. On the phone, Check-in opened from Today sits under Today and Targets opened from Progress under Progress
 * (both sit under More otherwise). The desktop sidebar has its own Targets item, so only Check-in moves there.
 */
export function originTab(
  pathname: string,
  previousPathname: string | null,
  surface: 'phone' | 'desktop',
): string | null {
  if (previousPathname === null) return null;
  if (
    isPathActive(pathname, '/check-in') &&
    (previousPathname === '/today' || previousPathname === '/')
  ) {
    return '/today';
  }
  if (
    surface === 'phone' &&
    isPathActive(pathname, '/targets') &&
    isPathActive(previousPathname, '/progress')
  ) {
    return '/progress';
  }
  return null;
}

const NUMPAD_FLAG = 'numpadOpen';

function subscribeNumpadFlag(listener: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => undefined;
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-numpad-open'],
  });
  return () => {
    observer.disconnect();
  };
}

/** True while the workout number pad is open (the logger sets `data-numpad-open` on `<html>`). */
function useNumpadOpen(): boolean {
  return useSyncExternalStore(
    subscribeNumpadFlag,
    () => document.documentElement.dataset[NUMPAD_FLAG] === 'true',
    () => false,
  );
}

/** Space between the end of a phone page and the top of the floating workout bar (K84). */
const FLOATING_GAP_PX = 8;

function shouldHideChrome(pathname: string): boolean {
  return (
    pathname === '/welcome' ||
    pathname.startsWith('/onboarding') ||
    /^\/food\/[^/]+\/scan$/.test(pathname)
  );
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
        className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-6 shadow-[var(--shadow-sm)]"
      >
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-[length:var(--text-2xl)] font-bold tracking-[var(--tracking-tight)] text-fg">
            Page not found
          </h1>
          <p className="m-0 text-[length:var(--text-base)] text-fg-muted">
            There&apos;s nothing at this address.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            to="/today"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-accent px-4 text-[length:var(--text-base)] font-semibold text-fg-on-accent no-underline motion-safe:transition-colors hover:bg-accent-hover"
          >
            Back to Today
          </Link>
          <ShellLink
            to="/food"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] border border-line-control bg-surface-interactive px-4 text-[length:var(--text-base)] font-semibold text-fg no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover"
          >
            Open Food Diary
          </ShellLink>
        </div>
      </div>
    </div>
  );
}

function DesktopSidebar({
  pathname,
  previousPathname,
}: {
  readonly pathname: string;
  readonly previousPathname: string | null;
}) {
  const { openPalette, openShortcuts } = useCommandsOverlay();
  const origin = originTab(pathname, previousPathname, 'desktop');
  const isMac = isMacPlatform();
  const isDesktop = useIsDesktop();

  return (
    <aside
      aria-label="Sidebar navigation"
      className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[var(--sidebar-w)] lg:shrink-0 lg:flex-col lg:border-r lg:border-line-subtle lg:bg-surface-sunken"
    >
      <div className="flex flex-col gap-4 p-4">
        <Link
          to="/today"
          className="flex min-h-[44px] items-center gap-2.5 rounded-[8px] px-1 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg no-underline"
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
            const active = origin === null ? isPathActive(pathname, item.to) : item.to === origin;
            return (
              <ShellLink
                key={item.to}
                to={item.to}
                active={active}
                className={`flex min-h-[44px] items-center gap-3 rounded-[8px] border-l-[3px] pr-3 pl-2.5 text-[length:var(--text-base)] no-underline motion-safe:transition-colors duration-[var(--duration-fast)] ${active ? 'border-l-accent bg-surface-selected font-bold text-accent-text' : 'border-l-transparent font-medium text-fg-muted hover:bg-surface-interactive-hover hover:text-fg'}`}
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
                className={`flex min-h-[44px] items-center gap-3 rounded-[8px] border-l-[3px] pr-3 pl-2.5 text-[length:var(--text-sm)] no-underline motion-safe:transition-colors duration-[var(--duration-fast)] ${active ? 'border-l-accent bg-surface-selected font-bold text-accent-text' : 'border-l-transparent font-medium text-fg-muted hover:bg-surface-interactive-hover hover:text-fg forced-colors:border-l-[Canvas]'}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </ShellLink>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-2 border-t border-line-subtle p-3">
        {isDesktop ? (
          <InertBoundary chunk="SidebarSyncBadge" fallback={<SidebarSyncBadgeFallback />}>
            <Suspense fallback={<SidebarSyncBadgeFallback />}>
              <LazySidebarSyncBadge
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
            </Suspense>
          </InertBoundary>
        ) : (
          <SidebarSyncBadgeFallback />
        )}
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
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-fg-muted no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover hover:text-fg"
          >
            <Stethoscope className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Diagnostics</span>
          </ShellLink>
        </div>
      </div>
    </aside>
  );
}

function MobileTabBar({
  pathname,
  previousPathname,
}: {
  readonly pathname: string;
  readonly previousPathname: string | null;
}) {
  const registry = useAppRegistry();
  const origin = originTab(pathname, previousPathname, 'phone');
  // While the workout number pad is open the tab bar sits under it: inert, so it is neither focusable nor tappable
  // through the pad's edges (NAV-B P7).
  const numpadOpen = useNumpadOpen();

  return (
    <nav
      aria-label="Bottom navigation"
      inert={numpadOpen}
      data-inert={numpadOpen ? 'true' : undefined}
      className="fixed right-0 bottom-0 left-0 z-[var(--z-nav)] flex min-h-[calc(var(--tabbar-h)+var(--safe-bottom))] overflow-x-auto border-t border-line bg-surface-raised pr-[var(--safe-right)] pb-[var(--safe-bottom)] pl-[var(--safe-left)] lg:hidden"
    >
      {MOBILE_TABS.map((item) => {
        const Icon = item.icon;
        const active =
          origin !== null
            ? item.to === origin
            : item.to === '/more'
              ? isMoreTabPath(pathname, registry.moreLinks)
              : isPathActive(pathname, item.to);
        return (
          <ShellLink
            key={item.to}
            to={item.to}
            active={active}
            className={`@container flex min-h-[var(--tabbar-h)] min-w-[max(20%,44px)] flex-1 shrink-0 flex-col items-center justify-center gap-0.5 border-t-[3px] px-[4px] py-1 text-[length:var(--text-xs)] whitespace-nowrap no-underline motion-safe:transition-colors duration-[var(--duration-fast)] ${active ? 'border-t-accent font-bold text-accent-text' : 'border-t-transparent font-medium text-fg-muted hover:text-fg forced-colors:border-t-[Canvas]'}`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            {/* The label keeps the caption size while it fits the tab and shrinks with the tab's width, never below
                11 px, so large text never makes neighbours collide (Q3-1-4). The divisor is the em width of the
                longest label ("Progress" in bold) plus a margin. The side padding is in px, not rem: at 200% text a
                rem padding took 16 px of a 64 px tab at 320 px, and the 11 px floor then let "Progress" fill the
                whole tab, touching its neighbours (K56). */}
            <span className="max-w-full text-[length:max(11px,min(var(--text-xs),calc(100cqi/4.8)))]">
              {item.label}
            </span>
          </ShellLink>
        );
      })}
    </nav>
  );
}

function ShellFrame({ stack }: { readonly stack: NavStack }) {
  const location = useLocation();
  const { previous } = useNavPrevious();
  const previousPathname = previous?.pathname ?? null;
  const entryKey = useSyncExternalStore(
    stack.subscribe,
    () => stack.getSnapshot().key,
    () => stack.getSnapshot().key,
  );
  const lastPathnameRef = useRef(location.pathname);
  const registry = useAppRegistry();
  const updateAvailable = useUpdateAvailable();
  const mainRef = useRef<HTMLElement | null>(null);
  const initialMountRef = useRef(true);
  const keyboardOpenRef = useRef(false);

  const pathname = location.pathname;
  const hideChrome = shouldHideChrome(pathname);
  const shouldMountDeferralHost = updateAvailable || registry.updateDeferrals.length > 0;

  // Keep updates deferred while LazyUpdateDeferralHost resolves on first update arrival,
  // unless the host chunk itself failed to load (in which case UpdateDeferralFallback releases it).
  useLayoutEffect(() => {
    if (updateAvailable) {
      if (!updateDeferralHostFailed) {
        setUpdateDeferred(true);
      }
    } else {
      setUpdateDeferred(false);
      dismissToast('castiron.sw.update');
    }
  }, [updateAvailable]);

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

  // Update the document title; on a forward navigation to another page move focus to the main landmark and scroll to
  // the top. Back and Forward onto a kept entry leave both to the navigation stack, which puts the scroll position
  // and the focused element back once the page's data is drawn (NAV-B P3 b).
  useEffect(() => {
    document.title = documentTitle(pathname);
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    const pathChanged = lastPathnameRef.current !== pathname;
    lastPathnameRef.current = pathname;
    if (stack.pendingRestore()?.key === entryKey) return;
    if (!pathChanged) return;
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, entryKey, stack]);

  const bannerSlots = registry.shellSlots.filter((slot) => slot.area === 'banner');
  const floatingSlots = registry.shellSlots.filter((slot) => slot.area === 'floating');
  const hasFloatingSlots = floatingSlots.length > 0;

  // Phone `main` keeps room for whatever floats above the tab bar (the workout bar, its error card), so the last
  // control on a page can be scrolled clear of it (ia.md §4, Q3-1-7). Measured, because the height changes with
  // the text size and with which slot is showing; nothing is reserved while nothing shows.
  // K84: the room is set in px straight on `main` when the slot draws. A MutationObserver runs before the next paint;
  // the ResizeObserver and the `--floating-room` calc alone came up to 1.4 s late on WebKit, leaving Create under the
  // bar. `main` has no transition: with Reduce Motion the global 0.01 ms transition (styles.css) still held the old
  // padding for a frame or more on WebKit. A reader already at the bottom stays at the bottom. The room ends 8 px
  // above the bar instead of 32 px plus the bar's 8 px offset. `--floating-room` stays set for the layout specs.
  const floatingRef = useRef<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();
  useLayoutEffect(() => {
    const aside = floatingRef.current;
    const main = mainRef.current;
    if (!aside || !main || hideChrome) return undefined;
    let last = '';
    const update = () => {
      const height = aside.offsetHeight;
      const bottom = Number.parseFloat(getComputedStyle(aside).bottom) || 0;
      const key = `${String(height)}|${String(bottom)}`;
      if (key === last) return;
      last = key;
      const root = document.documentElement;
      const atBottom =
        window.scrollY > 0 && root.scrollHeight - window.innerHeight - window.scrollY <= 2;
      main.style.setProperty('--floating-room', `${String(height)}px`);
      if (height === 0 || isDesktop) main.style.removeProperty('padding-bottom');
      else main.style.paddingBottom = `${String(Math.ceil(bottom + height + FLOATING_GAP_PX))}px`;
      if (atBottom) window.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
    };
    update();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resize?.observe(aside);
    const mutation = new MutationObserver(update);
    mutation.observe(aside, { childList: true, subtree: true });
    window.addEventListener('resize', update);
    return () => {
      resize?.disconnect();
      mutation.disconnect();
      window.removeEventListener('resize', update);
      main.style.removeProperty('--floating-room');
      main.style.removeProperty('padding-bottom');
    };
  }, [hasFloatingSlots, hideChrome, isDesktop]);

  return (
    <div className="min-h-dvh bg-surface text-fg">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="mx-auto flex min-h-dvh max-w-[var(--shell-max-w)]">
        {!hideChrome ? (
          <DesktopSidebar pathname={pathname} previousPathname={previousPathname} />
        ) : null}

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
            className={`min-w-0 flex-1 transition-none pr-[var(--safe-right)] pl-[var(--safe-left)] ${hideChrome ? 'pb-[var(--safe-bottom)]' : 'pb-[calc(var(--tabbar-h)+var(--safe-bottom)+32px+var(--floating-room,0px))] lg:pb-8'}`}
          >
            <ErrorBoundary area="route">
              <PhoneAddSlotContext.Provider value={PHONE_ADD_MENU}>
                <Outlet />
              </PhoneAddSlotContext.Provider>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      {hasFloatingSlots ? (
        <aside
          ref={floatingRef}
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

      {!hideChrome ? (
        <MobileTabBar pathname={pathname} previousPathname={previousPathname} />
      ) : null}

      {shouldMountDeferralHost ? (
        <InertBoundary
          chunk="UpdateDeferralHost"
          onCatch={() => {
            updateDeferralHostFailed = true;
          }}
          fallback={
            <UpdateDeferralFallback
              updateAvailable={updateAvailable}
              updateDeferrals={registry.updateDeferrals}
              updateDeferralLoaders={registry.updateDeferralLoaders}
            />
          }
        >
          <Suspense fallback={null}>
            <LazyUpdateDeferralHost
              updateAvailable={updateAvailable}
              updateDeferrals={registry.updateDeferrals}
              updateDeferralLoaders={registry.updateDeferralLoaders}
            />
          </Suspense>
        </InertBoundary>
      ) : null}

      <ToastRegion />
    </div>
  );
}

/** App shell: persistent responsive frame, keyboard command engine, and live regions. */
export function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const stack = navStackFor(useRouter());

  const handleNavigate = (to: string) => navigate({ href: to });

  return (
    <NavBackContext.Provider value={stack}>
      <CommandProvider pathname={location.pathname} navigate={handleNavigate}>
        <ShellFrame stack={stack} />
      </CommandProvider>
    </NavBackContext.Provider>
  );
}
