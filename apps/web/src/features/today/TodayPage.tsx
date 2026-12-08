import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { QuickActionContribution, TodayCardContribution } from '@/app/contributions';
import { formatDayHeading, todayDay, type Day } from '@/lib/dates';
import { errorCode, log } from '@/lib/log';
import { useIsDesktop } from '@/lib/useIsDesktop';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Feedback';
import {
  moveTodayCard,
  readTodayCardsPreference,
  resetTodayCardsPreference,
  resolveTodayCards,
  subscribeTodayCardsPreference,
  toggleTodayCardHidden,
  writeTodayCardsPreference,
  type TodayCardsPreference,
} from './todayCardsStorage';

const LazyCustomizeTodaySheet = lazy(() =>
  import('./CustomizeTodaySheet').then((mod) => ({ default: mod.CustomizeTodaySheet })),
);

/**
 * 44×44 px circular placeholder matching the icon-only `<TodaySyncBadge />` box so the phone Today
 * header neither shifts nor announces while the chunk loads or if it fails.
 */
function TodaySyncBadgeFallback() {
  return (
    <span
      aria-hidden="true"
      data-testid="today-sync-badge-placeholder"
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken select-none"
    />
  );
}

class InertBadgeBoundary extends Component<
  { readonly fallback: ReactNode; readonly children: ReactNode },
  { readonly failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown): void {
    log('warn', 'today', 'lazy_render_failed', {
      chunk: 'TodaySyncBadge',
      error: errorCode(error),
    });
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type TodayBadgeLoader = () => Promise<{ readonly TodaySyncBadge: () => ReactNode }>;
const defaultTodayBadgeLoader: TodayBadgeLoader = () => import('./TodaySyncBadge');
let todayBadgeFailedLogged = false;

function buildLazyTodaySyncBadge(loader: TodayBadgeLoader) {
  return lazy(() =>
    loader()
      .then((mod) => ({ default: mod.TodaySyncBadge }))
      .catch((err: unknown) => {
        if (!todayBadgeFailedLogged) {
          todayBadgeFailedLogged = true;
          log('warn', 'today', 'lazy_chunk_failed', {
            chunk: 'TodaySyncBadge',
            error: errorCode(err),
          });
        }
        return { default: TodaySyncBadgeFallback };
      }),
  );
}

let LazyTodaySyncBadge = buildLazyTodaySyncBadge(defaultTodayBadgeLoader);

/** Test hook: overrides the lazy TodaySyncBadge loader and resets the single-log guard. */
export function setTodaySyncBadgeLoaderForTests(loader?: TodayBadgeLoader): void {
  todayBadgeFailedLogged = false;
  LazyTodaySyncBadge = buildLazyTodaySyncBadge(loader ?? defaultTodayBadgeLoader);
}

export interface TodayPageProps {
  readonly todayCards: readonly TodayCardContribution[];
  readonly quickActions: readonly QuickActionContribution[];
  readonly onNavigate: (to: string) => void | Promise<void>;
  readonly renderCardWrapper?: (cardId: string, children: ReactNode) => ReactNode;
}

/**
 * Tracks the local calendar day and refreshes it at local midnight (accounting for DST via
 * `new Date(y, m, d + 1, 0, 0, 0, 50)`) and whenever the tab becomes visible or regains focus.
 */
function useCurrentDay(): Day {
  const [today, setToday] = useState<Day>(() => todayDay());

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const syncDay = () => {
      const next = todayDay();
      setToday((prev) => (prev === next ? prev : next));
    };

    const scheduleNextMidnight = () => {
      if (timerId !== undefined) clearTimeout(timerId);
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        50,
      );
      const delayMs = Math.max(50, nextMidnight.getTime() - now.getTime());
      timerId = setTimeout(() => {
        syncDay();
        scheduleNextMidnight();
      }, delayMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      syncDay();
      scheduleNextMidnight();
    };

    const handleFocus = () => {
      syncDay();
      scheduleNextMidnight();
    };

    scheduleNextMidnight();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      if (timerId !== undefined) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return today;
}

/**
 * Today hub (`/today`, PRD TD-1 & TD-2, D1 `screens/today.md`):
 * Renders contributed quick actions and ordered Today cards with device-local customization.
 */
export function TodayPage({
  todayCards,
  quickActions,
  onNavigate,
  renderCardWrapper,
}: TodayPageProps) {
  const isDesktop = useIsDesktop();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeOpener, setCustomizeOpener] = useState<HTMLElement | null>(null);
  const [pref, setPref] = useState<TodayCardsPreference>(() => readTodayCardsPreference());

  useEffect(() => {
    return subscribeTodayCardsPreference(() => {
      setPref(readTodayCardsPreference());
    });
  }, []);

  const today = useCurrentDay();
  const headingShort = formatDayHeading(today, { today, style: 'short' });
  const headingLong = formatDayHeading(today, { today, style: 'long' });

  const openCustomize = useCallback((explicitOpener?: HTMLElement | null) => {
    const active = document.activeElement;
    setCustomizeOpener(explicitOpener ?? (active instanceof HTMLElement ? active : null));
    setCustomizeOpen(true);
  }, []);

  const resolvedCards = useMemo(() => resolveTodayCards(todayCards, pref), [todayCards, pref]);
  const visibleCards = useMemo(
    () => resolvedCards.filter((entry) => !entry.hidden),
    [resolvedCards],
  );

  const currentOrder = useMemo(() => resolvedCards.map((entry) => entry.card.id), [resolvedCards]);

  const currentHidden = useMemo(
    () => resolvedCards.filter((entry) => entry.hidden).map((entry) => entry.card.id),
    [resolvedCards],
  );

  const handleMove = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const nextOrder = moveTodayCard(currentOrder, id, direction);
      const nextPref: TodayCardsPreference = { order: nextOrder, hidden: currentHidden };
      writeTodayCardsPreference(nextPref);
      setPref(nextPref);
    },
    [currentHidden, currentOrder],
  );

  const handleToggleVisible = useCallback(
    (id: string, visible: boolean) => {
      const nextHidden = toggleTodayCardHidden(currentHidden, id, visible);
      const nextPref: TodayCardsPreference = { order: currentOrder, hidden: nextHidden };
      writeTodayCardsPreference(nextPref);
      setPref(nextPref);
    },
    [currentHidden, currentOrder],
  );

  const handleReset = useCallback(() => {
    resetTodayCardsPreference();
    setPref({ order: [], hidden: [] });
  }, []);

  const runQuickAction = (action: QuickActionContribution) => {
    if (action.run) {
      void action.run({ navigate: onNavigate });
    } else if (action.to) {
      void onNavigate(action.to);
    }
  };

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-col gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:flex-row lg:items-center lg:justify-between lg:gap-3 lg:px-6 lg:pt-5 lg:pb-4">
        <h1 className="m-0 min-w-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
          <span className="lg:hidden">{headingShort}</span>
          <span className="hidden lg:inline">{headingLong}</span>
        </h1>
        {todayCards.length > 0 || !isDesktop ? (
          <div className="flex shrink-0 items-center justify-between gap-2 lg:justify-end">
            {!isDesktop ? (
              <div className="flex items-center">
                <InertBadgeBoundary fallback={<TodaySyncBadgeFallback />}>
                  <Suspense fallback={<TodaySyncBadgeFallback />}>
                    <LazyTodaySyncBadge />
                  </Suspense>
                </InertBadgeBoundary>
              </div>
            ) : null}
            {todayCards.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
                onPress={(event) => {
                  openCustomize(event.target instanceof HTMLElement ? event.target : null);
                }}
                className="ml-auto"
              >
                Customize
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="flex flex-col gap-5 p-4 lg:p-6">
        {quickActions.length > 0 ? (
          <div
            role="group"
            aria-label="Quick actions"
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
          >
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Button
                  key={action.id}
                  variant={action.variant === 'primary' ? 'primary' : 'secondary'}
                  size="md"
                  leadingIcon={<Icon className="h-4 w-4" />}
                  onPress={() => {
                    runQuickAction(action);
                  }}
                  className="w-full"
                >
                  {action.label}
                </Button>
              );
            })}
          </div>
        ) : null}

        {visibleCards.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
            {visibleCards.map(({ card }) => {
              const CardComponent = card.Component;
              const element = <CardComponent />;
              return (
                <div key={card.id} className="min-w-0">
                  {renderCardWrapper ? renderCardWrapper(card.id, element) : element}
                </div>
              );
            })}
          </div>
        ) : todayCards.length > 0 ? (
          <EmptyState
            title="All Today cards are hidden"
            description="Show one or more cards to see your daily training and nutrition summary here."
            action={
              <Button
                variant="secondary"
                size="sm"
                onPress={(event) => {
                  openCustomize(event.target instanceof HTMLElement ? event.target : null);
                }}
              >
                Customize Today
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="Your daily hub is ready"
            description="Your nutrition totals, scheduled workout, body weight trend, and weekly check-ins will appear here as you log locally on this device."
          />
        )}
      </div>

      {customizeOpen ? (
        <Suspense fallback={null}>
          <LazyCustomizeTodaySheet
            isOpen={customizeOpen}
            onOpenChange={setCustomizeOpen}
            opener={customizeOpener}
            cards={resolvedCards}
            onMove={handleMove}
            onToggleVisible={handleToggleVisible}
            onReset={handleReset}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
