import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ComponentPropsWithoutRef, MouseEvent, ReactNode, RefObject } from 'react';
import { useNavigate } from '@tanstack/react-router';

// --- Back navigation (NAV-B) --------------------------------------------------------------------------------------

/** The in-app page before the current one, as the app shell's navigation stack (`app/navStack.ts`) knows it. */
export interface NavPrevious {
  readonly href: string;
  readonly pathname: string;
  /** Short page name for the back label, for example "History" or "Upper A". */
  readonly title: string;
}

export interface NavBackSnapshot {
  /** Key of the current history entry ('' without a stack). */
  readonly key: string;
  /** The previous in-app page, or null at the first entry (cold start, deep link, Home Screen launch). */
  readonly previous: NavPrevious | null;
}

/**
 * What the shell provides to back controls. The interface lives here, in `ui/`, because features may not import
 * from `app/`; the shell implements it (`app/navStack.ts`) and provides it through `NavBackContext`.
 */
export interface NavBackSource {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => NavBackSnapshot;
  /** Steps back one history entry. Call it only while `previous` is non-null. */
  readonly back: () => void;
  /** Small per-entry page state (for example how many History rows are loaded), kept for Back and a reload. */
  readonly readEntryState: (name: string) => unknown;
  readonly writeEntryState: (name: string, value: unknown) => void;
}

export const NavBackContext = createContext<NavBackSource | null>(null);

const NO_STACK: NavBackSnapshot = { key: '', previous: null };
const subscribeNothing = () => () => undefined;
const noStackSnapshot = () => NO_STACK;

/** The previous in-app page and a `back()` that pops to it (null previous without a stack or at the first entry). */
export function useNavPrevious(): {
  readonly previous: NavPrevious | null;
  readonly back: () => void;
} {
  const source = useContext(NavBackContext);
  const snapshot = useSyncExternalStore(
    source?.subscribe ?? subscribeNothing,
    source?.getSnapshot ?? noStackSnapshot,
    source?.getSnapshot ?? noStackSnapshot,
  );
  return { previous: snapshot.previous, back: source?.back ?? noop };
}

function noop(): void {
  // No stack: nothing to pop.
}

/** A click the browser should handle itself (new tab, new window, download). */
export function isModifiedClick(event: MouseEvent<HTMLElement>): boolean {
  return (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

export interface BackTarget {
  readonly href: string;
  /** Visible name of the page Back goes to. */
  readonly label: string;
  /** "Back to <label>" (or the fallback's own accessible name). */
  readonly ariaLabel: string;
  /** True when Back pops the history entry (the previous in-app page) instead of going to the fallback. */
  readonly fromStack: boolean;
  readonly onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export interface BackFallback {
  readonly to: string;
  readonly label: string;
  readonly ariaLabel?: string | undefined;
}

/**
 * Where a back control goes (NAV-B P3). With a previous in-app page it pops the history entry, so the history never
 * grows a loop, and names that page. At the first entry (cold start, deep link, a reload with nothing kept) it
 * navigates to the page's fixed fallback and never calls `history.back()`, so it never leaves the app.
 */
export function useBackTarget(fallback: BackFallback): BackTarget {
  const navigate = useNavigate();
  const { previous, back } = useNavPrevious();
  if (previous) {
    return {
      href: previous.href,
      label: previous.title,
      ariaLabel: `Back to ${previous.title}`,
      fromStack: true,
      onClick: (event) => {
        if (isModifiedClick(event)) return;
        event.preventDefault();
        back();
      },
    };
  }
  return {
    href: fallback.to,
    label: fallback.label,
    ariaLabel: fallback.ariaLabel ?? `Back to ${fallback.label}`,
    fromStack: false,
    onClick: (event) => {
      if (isModifiedClick(event)) return;
      event.preventDefault();
      void navigate({ href: fallback.to });
    },
  };
}

/**
 * Page state kept per history entry (NAV-B P3 b): it survives Back, Forward and a reload, and starts from `initial`
 * on a new entry. Without a stack it is plain component state.
 */
export function useNavEntryState<T>(
  name: string,
  initial: T,
  isValid: (value: unknown) => value is T,
): readonly [T, (next: T | ((previous: T) => T)) => void] {
  const source = useContext(NavBackContext);
  const snapshot = useSyncExternalStore(
    source?.subscribe ?? subscribeNothing,
    source?.getSnapshot ?? noStackSnapshot,
    source?.getSnapshot ?? noStackSnapshot,
  );
  const read = (): T => {
    const stored = source?.readEntryState(name);
    return isValid(stored) ? stored : initial;
  };
  const [held, setHeld] = useState(() => ({ key: snapshot.key, value: read() }));
  let value = held.value;
  if (held.key !== snapshot.key) {
    // A new history entry (or a replace that kept this page): take that entry's state.
    value = read();
    setHeld({ key: snapshot.key, value });
  }
  const set = (next: T | ((previous: T) => T)) => {
    setHeld((current) => {
      const resolved =
        typeof next === 'function' ? (next as (previous: T) => T)(current.value) : next;
      source?.writeEntryState(name, resolved);
      return { key: current.key, value: resolved };
    });
  };
  return [value, set] as const;
}

const MAX_BACK_HREF = 512;

/**
 * Validates a `from` search value before it is used as a back target: an in-app path to exactly `pathname`,
 * optionally with a query string. Anything else (an outside or protocol-relative URL, another route, whitespace or
 * control characters, a backslash, an overlong value) gives null, so the caller uses its fixed fallback.
 */
export function safeBackHref(value: unknown, pathname: string): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_BACK_HREF) return null;
  // eslint-disable-next-line no-control-regex -- control characters are exactly what this rejects
  if (/[\s\\\u0000-\u001f\u007f]/.test(value) || value.includes('//')) return null;
  if (value === pathname) return value;
  if (value.startsWith(`${pathname}?`) && !value.includes('#')) return value;
  return null;
}

// --- Page header --------------------------------------------------------------------------------------------------

export interface PageHeaderBackLink {
  /**
   * The fixed parent page: Back goes here when there is no previous in-app page (cold start, deep link, a reload
   * with nothing kept). Otherwise the navigation stack's previous page replaces it (NAV-B P3).
   */
  readonly to: string;
  readonly label: string;
  /**
   * Accessible name for the fixed parent. Defaults to "Back to <label>" with `showLabel`, else to `label`. With a
   * previous in-app page the name is always "Back to <previous page>".
   */
  readonly ariaLabel?: string;
  /** Render visible text beside the chevron (default false: icon-only 44×44 link). */
  readonly showLabel?: boolean;
  /** Hide the back link at desktop width (`>= 1024px`) where the sidebar handles navigation. */
  readonly hideOnDesktop?: boolean;
}

export interface PageHeaderProps {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly backLink?: PageHeaderBackLink;
  /** Up to two header actions (buttons or links). */
  readonly actions?: ReactNode;
  /**
   * A small status control (an icon-only 44 px sync badge) kept on the title row, at its trailing edge, in a slot
   * reserved from the first paint, so its arrival never changes the header height (Q3-1-6). When the whole title
   * does not fit beside it (200% text on a narrow phone), it moves under the title, right-aligned.
   */
  readonly status?: ReactNode;
  /** Hide the status slot at desktop width (`>= 1024px`), where the sidebar shows the sync state. */
  readonly statusHideOnDesktop?: boolean;
  /** Optional secondary bar rendered inside the header beneath the title row (e.g. DateStrip, SectionNav). */
  readonly below?: ReactNode;
  /** Optional attributes forwarded to the `<h1>` element (e.g. `tabIndex`, `data-*`). */
  readonly headingProps?: Omit<ComponentPropsWithoutRef<'h1'>, 'className' | 'children'> &
    Readonly<Record<`data-${string}`, string | boolean | undefined>>;
  /**
   * Stick to the top of `<main>` with surface background, bottom hairline, and safe-area top padding. The header
   * pins only while it is at most a quarter of the viewport height; a taller one (large text, a short or landscape
   * screen) scrolls away with the page so it never covers the content (Q3-1-1).
   */
  readonly sticky?: boolean;
  /**
   * `'inline'` (default): when the header row is at least 42rem wide, title and actions share one row (the actions
   * wrap below a title that does not fit beside them). Narrower rows (phones, or large text) always give the actions
   * their own row under the title, so actions that render late (a status pill once data loads) never change the
   * header height after the first paint (K60 CLS).
   * `'stacked-mobile'`: below 1024 px, actions sit in a dedicated row under the title so changing
   * status pills on the left never shift a trailing action button on the right.
   */
  readonly actionsLayout?: 'inline' | 'stacked-mobile';
  readonly className?: string;
}

/** The pinned header's look; it stays the same when the pin is dropped, so dropping it never moves anything. */
const STICKY_FRAME =
  'border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4';
const PIN = 'sticky top-0 z-[var(--z-sticky)]';

/** Largest share of the viewport height a pinned header may cover (Q3-1-1). */
export const PIN_MAX_VIEWPORT_SHARE = 0.25;
/**
 * Share an unpinned header must fit again before it re-pins. The gap keeps a borderline header from flipping
 * between pinned and unpinned when iOS Safari collapses or expands its toolbar mid-scroll and resizes the
 * viewport by about 80-110 px (Q3F-1 n-1).
 */
export const PIN_REPIN_VIEWPORT_SHARE = 0.22;

/**
 * Measures the header against the viewport and reports whether it may stay pinned. Text size (200% sets the root
 * font size, which rem media queries do not see), wrapping titles and late `below` content all change the header
 * height, so this measures rather than guesses. Pinning does not change the header's size, so there is no loop.
 */
function usePinGuard(ref: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [pinned, setPinned] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
    const update = () => {
      const height = el.offsetHeight;
      const vh = window.innerHeight;
      setPinned((was) =>
        was ? height <= vh * PIN_MAX_VIEWPORT_SHARE : height <= vh * PIN_REPIN_VIEWPORT_SHARE,
      );
    };
    update();
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [ref, enabled]);
  return pinned;
}
const BACK =
  'inline-flex min-h-[44px] min-w-[44px] max-w-full shrink-0 items-center justify-center gap-1 rounded-[var(--radius-sm)] text-[length:var(--text-sm)] font-medium text-fg-muted no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover hover:text-fg';

/**
 * The visible back label truncates with an ellipsis instead of crowding the title; the full page name stays in the
 * accessible name ("Back to <page>"). In vw so 200% text does not double the cap.
 */
export const BACK_LABEL = 'min-w-0 max-w-[min(14rem,55vw)] truncate';

function HeaderBackLink({ backLink }: { readonly backLink: PageHeaderBackLink }) {
  const target = useBackTarget({
    to: backLink.to,
    label: backLink.label,
    ariaLabel: backLink.ariaLabel ?? (backLink.showLabel ? undefined : backLink.label),
  });
  return (
    <a
      href={target.href}
      onClick={target.onClick}
      aria-label={target.ariaLabel}
      data-back-source={target.fromStack ? 'stack' : 'fallback'}
      className={`${BACK} ${backLink.showLabel ? 'px-2.5' : ''} ${backLink.hideOnDesktop ? 'lg:hidden' : ''}`.trim()}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="m15 18-6-6 6-6" />
      </svg>
      {backLink.showLabel ? <span className={BACK_LABEL}>{target.label}</span> : null}
    </a>
  );
}

/**
 * Inline layout rule (K60 CLS). The row is a size container; below 42rem (Tailwind `@2xl`, in rem so it scales with
 * text size) the actions take a full row of their own, whatever they contain, so the line count never depends on
 * action content that arrives after the first paint. At 42rem and wider the actions sit beside the title when they
 * fit.
 */
const INLINE_ACTIONS_ROW = 'max-w-full basis-full @2xl:basis-auto';

/**
 * Shared page header (`UI-refresh` A2).
 * Renders a single `<h1>` that wraps rather than truncates, an optional subtitle, an optional
 * 44×44 back link with an accessible name, and up to two actions.
 */
export function PageHeader({
  title,
  subtitle,
  backLink,
  actions,
  status,
  statusHideOnDesktop,
  below,
  headingProps,
  sticky = false,
  actionsLayout,
  className = '',
}: PageHeaderProps) {
  const stacked = actionsLayout === 'stacked-mobile';
  const headerRef = useRef<HTMLElement>(null);
  const pinned = usePinGuard(headerRef, sticky);
  const titleText = (
    <div
      className={`flex min-w-0 flex-col gap-0.5 ${status === undefined ? '' : 'flex-auto'}`.trim()}
    >
      <h1
        {...headingProps}
        className="m-0 min-w-0 text-[length:var(--text-xl)] font-bold leading-tight tracking-[var(--tracking-tight)] text-fg outline-none [overflow-wrap:anywhere] lg:text-[length:var(--text-2xl)]"
      >
        {title}
      </h1>
      {subtitle ? (
        <p className="m-0 min-w-0 text-[length:var(--text-sm)] text-fg-muted">{subtitle}</p>
      ) : null}
    </div>
  );
  return (
    <header
      ref={headerRef}
      data-pinned={sticky ? String(pinned) : undefined}
      className={`${sticky ? STICKY_FRAME : ''} ${sticky && pinned ? PIN : ''} ${below ? 'flex flex-col gap-2.5' : ''} ${className}`.trim()}
    >
      <div
        className={`flex min-w-0 justify-between ${stacked ? 'flex-col gap-2 lg:flex-row lg:items-center lg:gap-3' : '@container flex-wrap items-center gap-x-2 gap-y-2'}`}
      >
        <div
          className={`flex min-w-0 max-w-full flex-auto items-center gap-x-2 gap-y-1 ${backLink?.showLabel ? 'flex-wrap' : ''}`.trim()}
        >
          {backLink ? <HeaderBackLink backLink={backLink} /> : null}
          {status === undefined ? (
            titleText
          ) : (
            /* Title and status share a wrapping row: the status sits beside the title while the whole title fits
               next to it, and moves under it (right-aligned) only when it does not, such as 200% text on a 320 px
               phone, so the title never breaks inside a word (Q3-1-6). The slot is sized in px, like the back link,
               so large text does not double it. Headers without a status keep their K60 structure unchanged. */
            <div className="flex min-w-0 flex-auto flex-wrap items-center gap-x-2 gap-y-1">
              {titleText}
              <div
                data-header-status=""
                className={`ml-auto flex h-[44px] min-w-[44px] shrink-0 items-center justify-end ${statusHideOnDesktop ? 'lg:hidden' : ''}`.trim()}
              >
                {status}
              </div>
            </div>
          )}
        </div>
        {actions ? (
          <div
            className={`flex flex-wrap items-center gap-2 ${stacked ? 'min-w-0 justify-between lg:justify-end' : INLINE_ACTIONS_ROW}`}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {below}
    </header>
  );
}
