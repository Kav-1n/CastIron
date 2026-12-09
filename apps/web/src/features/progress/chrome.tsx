/**
 * Shared chrome for the Progress screens: the page shell with its section links, the per-card error boundary with
 * Retry and a diagnostics link, a derived-value gate, and router-aware links. Nothing here touches `@/db` data.
 */
import {
  Component,
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type FocusEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { AlertTriangle } from 'lucide-react';
import type { DerivedState } from '@/db';
import { Button } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { COPY } from './copy';

export interface RouterLinkProps {
  readonly to: string;
  readonly className?: string;
  readonly 'aria-current'?: 'page' | undefined;
  readonly 'aria-label'?: string;
  readonly children: ReactNode;
}

/** Router-aware anchor that keeps middle-click and Cmd/Ctrl-click (same approach as the shell's links). */
export function RouterLink({ to, className, children, ...rest }: RouterLinkProps) {
  const navigate = useNavigate();
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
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
    <a href={to} onClick={onClick} className={className} {...rest}>
      {children}
    </a>
  );
}

/** Class list that makes an anchor look like the shared secondary button (min 44 px high). */
export const LINK_BUTTON_CLASS =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-md)] border border-line-control px-4 text-[length:var(--text-base)] font-medium text-fg no-underline outline-none hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-focus';

/** Class list for an in-text link. */
export const TEXT_LINK_CLASS =
  'rounded-sm text-accent-text underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-focus';

/** A link that stands on its own line (not inside a sentence): at least 44 px high. */
export const STANDALONE_LINK_CLASS = `inline-flex min-h-[44px] items-center ${TEXT_LINK_CLASS}`;

export const MUTED_CLASS = 'm-0 text-[length:var(--text-sm)] text-fg-muted';

/** The device locale used for number and date formatting. */
export function deviceLocale(): string {
  if (typeof navigator === 'undefined') return 'en-US';
  const first = navigator.languages[0];
  return first && first.length > 0 ? first : navigator.language || 'en-US';
}

export function useLocale(): string {
  return useMemo(() => deviceLocale(), []);
}

/** Today's `Day`, refreshing at local midnight and on tab wake-up via the shared hook. */
export { useCurrentDay as useToday } from '@/lib/useCurrentDay';

// --- sub-navigation and page shell ---------------------------------------------------------------------------

export type ProgressSection = 'overview' | 'strength' | 'volume' | 'nutrition';

const SECTIONS: readonly { id: ProgressSection; to: string; label: string }[] = [
  { id: 'overview', to: '/progress', label: COPY.nav.overview },
  { id: 'strength', to: '/progress/strength', label: COPY.nav.strength },
  { id: 'volume', to: '/progress/volume', label: COPY.nav.volumePill },
  { id: 'nutrition', to: '/progress/nutrition', label: COPY.nav.nutrition },
];

const NAV_LINK =
  'inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium no-underline outline-none focus-visible:ring-2 focus-visible:ring-focus';
/** The width of `NAV_LINK`'s focus ring (`ring-2`), drawn outside the link. */
const NAV_RING_PX = 2;

/**
 * Scrolls the row so `link` is whole, with `ring` px to spare on its right (its start keeps the row's 2px scroll
 * padding). It scrolls to the link's start, which is also its snap point, so WebKit's `snap-x` keeps it there
 * (scrolling to its end snapped back to the first tab), and a link wider than the row shows its start. Only the row
 * scrolls, never the page, and only when the link is not already whole. Instant: nothing sets smooth scrolling.
 */
function revealLink(list: HTMLElement, link: HTMLElement, ring = 0): void {
  const pad = Number.parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0;
  const box = link.getBoundingClientRect();
  const start = box.left - list.getBoundingClientRect().left + list.scrollLeft - pad;
  const end = start + pad + box.width + ring;
  if (Math.abs(list.scrollLeft - start) < 1) return;
  if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) list.scrollLeft = start;
}

/**
 * A link reached by keyboard (Tab) scrolls wholly into the row with its focus ring (r2). The browser's own focus
 * scroll stops at the nearest snap point and could leave it cut off. Pointer focus is left alone, since moving the
 * link under a pressed mouse button would lose the click.
 */
function revealFocused(event: FocusEvent<HTMLUListElement>): void {
  const link = event.target instanceof HTMLElement ? event.target.closest('a') : null;
  if (!link) return;
  let keyboard = true;
  try {
    keyboard = link.matches(':focus-visible');
  } catch {
    // A browser without :focus-visible: reveal on every focus.
  }
  if (!keyboard) return;
  const list = event.currentTarget;
  revealLink(list, link, NAV_RING_PX);
  // WebKit runs its own focus scroll after this event and, with `snap-x`, can land back on the first tab; check
  // again on the next frame.
  requestAnimationFrame(() => {
    revealLink(list, link, NAV_RING_PX);
  });
}

/** Links between the Progress screens, plus Targets. `aria-current` marks the screen you are on. */
export function SectionNav({ active }: { readonly active: ProgressSection | null }) {
  const listRef = useRef<HTMLUListElement>(null);
  // On a phone the row scrolls: bring the current screen's link into view, so "Strength Score" is never cut off at
  // the edge (`revealLink`). It runs again when the link or the row changes size (the web font arriving, the text
  // size changing, or the window narrowing); a link that has focus then wins, so the late resize never scrolls a
  // keyboard user's link back out of view.
  useLayoutEffect(() => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !link) return;
    const reveal = () => {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused !== link && list.contains(focused)) {
        revealLink(list, focused, NAV_RING_PX);
      } else {
        revealLink(list, link);
      }
    };
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(link);
    observer.observe(list);
    return () => {
      observer.disconnect();
    };
  }, [active]);
  return (
    <nav aria-label={COPY.subNavLabel} data-testid="progress-nav">
      {/* Q3-3-28: one row that scrolls sideways on a phone instead of wrapping onto two. The 2px padding keeps
          each link's focus ring inside the scroller, and the negative margin keeps the first link aligned. */}
      <ul
        ref={listRef}
        onFocus={revealFocused}
        className="-m-0.5 flex list-none snap-x scroll-px-0.5 gap-1 overflow-x-auto p-0.5 [scrollbar-width:thin]"
      >
        {SECTIONS.map((section) => {
          const current = section.id === active;
          return (
            <li key={section.id} className="shrink-0 snap-start">
              <RouterLink
                to={section.to}
                aria-current={current ? 'page' : undefined}
                className={`${NAV_LINK} ${current ? 'bg-surface-sunken text-fg' : 'text-fg-muted hover:bg-surface-raised hover:text-fg'}`}
              >
                {section.label}
              </RouterLink>
            </li>
          );
        })}
        <li className="shrink-0 snap-start">
          <RouterLink
            to="/targets"
            className={`${NAV_LINK} text-fg-muted hover:bg-surface-raised hover:text-fg`}
          >
            {COPY.nav.targets}
          </RouterLink>
        </li>
      </ul>
    </nav>
  );
}

export interface PageShellProps {
  readonly title: string;
  readonly active: ProgressSection | null;
  readonly testId: string;
  /** A link back to the parent screen, shown above the title. */
  readonly back?: { readonly to: string; readonly label: string };
  readonly actions?: ReactNode;
  /**
   * A phone-only control at the trailing end of the title row (the Overview's "+", NAV-A P9). It sits in the page
   * header's status slot, which is hidden from 1024 px.
   */
  readonly status?: ReactNode;
  readonly children: ReactNode;
}

export function PageShell({
  title,
  active,
  testId,
  back,
  actions,
  status,
  children,
}: PageShellProps) {
  return (
    <div className="flex flex-col" data-testid={testId}>
      <PageHeader
        title={title}
        sticky
        {...(back ? { backLink: { to: back.to, label: back.label, showLabel: true } } : {})}
        {...(actions ? { actions } : {})}
        {...(status ? { status, statusHideOnDesktop: true } : {})}
        below={<SectionNav active={active} />}
      />
      <div className="flex flex-col gap-5 p-4 lg:p-6">{children}</div>
    </div>
  );
}

/** The current pathname, for a screen that needs to know which sub-page it sits on. */
export function usePathname(): string {
  return useRouterState({ select: (s) => s.location.pathname });
}

// --- errors --------------------------------------------------------------------------------------------------

interface RetryContextValue {
  readonly retry: () => void;
}
const RetryContext = createContext<RetryContextValue>({ retry: () => undefined });

/** Retries the nearest `CardBoundary`: its children remount, which restarts any derived compute that failed. */
export function useCardRetry(): () => void {
  return useContext(RetryContext).retry;
}

interface BoundaryProps {
  readonly name: string;
  readonly children: ReactNode;
}
interface BoundaryState {
  readonly failed: boolean;
  readonly attempt: number;
}

/**
 * Keeps one failing card from taking the page down: a render error shows this card's own Retry and diagnostics
 * link while the other cards keep rendering. Derived-value failures never throw; they render `CardError` through
 * `DerivedGate`, which uses the same retry.
 */
export class CardBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  private retry = () => {
    this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));
  };

  override render(): ReactNode {
    if (this.state.failed) {
      return <CardError name={this.props.name} onRetry={this.retry} />;
    }
    return (
      <RetryContext.Provider value={{ retry: this.retry }}>
        <div key={this.state.attempt} className="min-w-0">
          {this.props.children}
        </div>
      </RetryContext.Provider>
    );
  }
}

export interface CardErrorProps {
  readonly name: string;
  readonly onRetry: () => void;
}

/** The inline error for one card: what failed, a Retry button and a link to `/diagnostics`. */
export function CardError({ name, onRetry }: CardErrorProps) {
  return (
    <section
      role="alert"
      data-ui="card"
      data-testid="progress-card-error"
      className="flex flex-col items-start gap-3 rounded-[var(--radius-lg)] border border-line-subtle border-l-4 border-l-danger bg-surface-raised p-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger-text" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
            {COPY.cardError.title(name)}
          </h2>
          <p className={`${MUTED_CLASS} max-w-[var(--measure-prose)]`}>
            {COPY.cardError.description}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onPress={onRetry}>
          {COPY.cardError.retry}
        </Button>
        <RouterLink to="/diagnostics" className={STANDALONE_LINK_CLASS}>
          {COPY.cardError.diagnostics}
        </RouterLink>
      </div>
    </section>
  );
}

export interface DerivedGateProps<T> {
  readonly state: DerivedState<T>;
  /** The card's name, for the error title and the loading label. */
  readonly name: string;
  readonly children: (value: T, state: DerivedState<T>) => ReactNode;
}

/**
 * Renders a derived value: the skeleton while it computes, this card's error (with Retry) when the compute failed
 * and there is no value, otherwise the value (stale values show while a recompute runs).
 */
export function DerivedGate<T>({ state, name, children }: DerivedGateProps<T>) {
  const retry = useCardRetry();
  if (state.value !== undefined) return <>{children(state.value, state)}</>;
  if (state.status === 'error') return <CardError name={name} onRetry={retry} />;
  return <LoadingSkeleton lines={3} label={`${COPY.loading}: ${name}`} />;
}
