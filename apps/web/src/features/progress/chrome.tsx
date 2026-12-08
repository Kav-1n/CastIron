/**
 * Shared chrome for the Progress screens: the page shell with its section links, the per-card error boundary with
 * Retry and a diagnostics link, a derived-value gate, and router-aware links. Nothing here touches `@/db` data.
 */
import {
  Component,
  createContext,
  useContext,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { AlertTriangle } from 'lucide-react';
import type { DerivedState } from '@/db';
import { todayDay, type Day } from '@/lib/dates';
import { Button } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';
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

/** Today's `Day`, fixed for the life of the page (a page left open past midnight refreshes on its next visit). */
export function useToday(): Day {
  const [today] = useState(() => todayDay());
  return today;
}

// --- sub-navigation and page shell ---------------------------------------------------------------------------

export type ProgressSection = 'overview' | 'strength' | 'volume' | 'nutrition';

const SECTIONS: readonly { id: ProgressSection; to: string; label: string }[] = [
  { id: 'overview', to: '/progress', label: COPY.nav.overview },
  { id: 'strength', to: '/progress/strength', label: COPY.nav.strength },
  { id: 'volume', to: '/progress/volume', label: COPY.nav.volume },
  { id: 'nutrition', to: '/progress/nutrition', label: COPY.nav.nutrition },
];

const NAV_LINK =
  'inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium no-underline outline-none focus-visible:ring-2 focus-visible:ring-focus';

/** Links between the Progress screens, plus Targets. `aria-current` marks the screen you are on. */
export function SectionNav({ active }: { readonly active: ProgressSection | null }) {
  return (
    <nav aria-label={COPY.subNavLabel} data-testid="progress-nav">
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
        {SECTIONS.map((section) => {
          const current = section.id === active;
          return (
            <li key={section.id}>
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
        <li>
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
  readonly children: ReactNode;
}

export function PageShell({ title, active, testId, back, actions, children }: PageShellProps) {
  return (
    <div className="flex flex-col" data-testid={testId}>
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-col gap-1 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-2 lg:px-6 lg:pt-5 lg:pb-3">
        {back ? (
          <RouterLink
            to={back.to}
            className={`${STANDALONE_LINK_CLASS} self-start text-[length:var(--text-sm)]`}
          >
            {back.label}
          </RouterLink>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <h1 className="m-0 min-w-0 break-words text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            {title}
          </h1>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
        <SectionNav active={active} />
      </header>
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
