import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { QuickActionContribution, TodayCardContribution } from '@/app/contributions';
import { formatDayHeading } from '@/lib/dates';
import { errorCode, log } from '@/lib/log';
import { quietChunk, retryableLazy } from '@/lib/quietLazy';
import { useCurrentDay } from '@/lib/useCurrentDay';
import { useIsDesktop } from '@/lib/useIsDesktop';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { TODAY_COPY } from './copy';
import { partitionTodayCards } from './layout';
import {
  isTodayNoticeCard,
  moveTodayCard,
  readTodayCardsPreference,
  resetTodayCardsPreference,
  resolveTodayCards,
  subscribeTodayCardsPreference,
  toggleTodayCardHidden,
  writeTodayCardsPreference,
  type TodayCardsPreference,
} from './todayCardsStorage';

const LazyCustomizeTodaySheet = retryableLazy(() =>
  import('./CustomizeTodaySheet').then((mod) => ({ default: mod.CustomizeTodaySheet })),
);

const NOTICE_RESERVED_HEIGHT: Readonly<Record<string, string>> = {
  'targets.setup': 'min-h-[144px] lg:min-h-[120px]',
  'targets.checkInDue': 'min-h-[148px] lg:min-h-[164px]',
  'settings.install': 'min-h-[164px] lg:min-h-[172px]',
  'account.kitCheck': 'min-h-[148px] lg:min-h-[164px]',
  'targets.lowIntake': 'min-h-[180px] lg:min-h-[172px]',
};

/**
 * Reserves the predicted height of a due Today notice card (`order < 20`) until its lazy chunk
 * and live query mount real content, preventing downward CLS on regular Today cards (A5).
 * Once populated, the reservation releases so dismissing the notice collapses smoothly.
 */
function NoticeHeightReservation({
  cardId,
  reserved,
  children,
}: {
  readonly cardId: string;
  readonly reserved: boolean;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [settled, setSettled] = useState(!reserved);

  useEffect(() => {
    if (!reserved || settled) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    const check = () => {
      if (el.firstElementChild !== null) {
        setSettled(true);
      }
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(el, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, [reserved, settled]);

  const heightClass = !settled ? (NOTICE_RESERVED_HEIGHT[cardId] ?? 'min-h-[148px]') : '';
  return (
    <div ref={ref} className={`min-w-0 ${heightClass}`.trim()}>
      {children}
    </div>
  );
}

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
  const safeLoad = quietChunk(loader);
  return lazy(() =>
    safeLoad()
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
  /** Notice card IDs (`order < 20`) predicted to render on this boot so their heights are reserved (A5). */
  readonly noticeHints?: ReadonlySet<string>;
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
  noticeHints,
}: TodayPageProps) {
  const isDesktop = useIsDesktop();
  const railHeadingId = useId();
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
  const { main: mainCards, rail: railCards } = useMemo(
    () => partitionTodayCards(visibleCards),
    [visibleCards],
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

  const renderCardEntry = (card: TodayCardContribution) => {
    const CardComponent = card.Component;
    const element = <CardComponent />;
    const wrapped = renderCardWrapper ? renderCardWrapper(card.id, element) : element;
    if (isTodayNoticeCard(card)) {
      return (
        <NoticeHeightReservation
          key={card.id}
          cardId={card.id}
          reserved={noticeHints?.has(card.id) === true}
        >
          {wrapped}
        </NoticeHeightReservation>
      );
    }
    return (
      <div key={card.id} className="min-w-0">
        {wrapped}
      </div>
    );
  };

  const headerActions =
    todayCards.length > 0 || !isDesktop ? (
      <>
        {!isDesktop ? (
          <div className="flex min-w-0 items-center">
            <InertBadgeBoundary fallback={<TodaySyncBadgeFallback />}>
              <Suspense fallback={<TodaySyncBadgeFallback />}>
                <LazyTodaySyncBadge />
              </Suspense>
            </InertBadgeBoundary>
          </div>
        ) : null}
        {todayCards.length > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
            onPress={(event) => {
              openCustomize(event.target instanceof HTMLElement ? event.target : null);
            }}
            className="ml-auto shrink-0"
          >
            {TODAY_COPY.customizeButton}
          </Button>
        ) : null}
      </>
    ) : undefined;

  return (
    <div className="flex flex-col">
      <PageHeader
        sticky
        actionsLayout="stacked-mobile"
        title={
          <>
            <span className="lg:hidden">{headingShort}</span>
            <span className="hidden lg:inline">{headingLong}</span>
          </>
        }
        actions={headerActions}
      />

      <div className="flex flex-col gap-4 p-4 lg:gap-5 lg:p-6">
        {quickActions.length > 0 ? (
          <div
            role="group"
            aria-label={TODAY_COPY.quickActionsLabel}
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center"
          >
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Button
                  key={action.id}
                  variant={action.variant === 'primary' ? 'primary' : 'secondary'}
                  size={isDesktop ? 'sm' : 'md'}
                  leadingIcon={<Icon className="h-4 w-4" />}
                  onPress={() => {
                    runQuickAction(action);
                  }}
                  className="w-full lg:w-auto"
                >
                  {action.label}
                </Button>
              );
            })}
          </div>
        ) : null}

        {visibleCards.length > 0 ? (
          <div
            className={`grid grid-cols-1 gap-3 lg:gap-4 ${railCards.length > 0 ? 'rail:grid-cols-[minmax(0,1fr)_336px] rail:items-start rail:gap-5' : ''}`.trim()}
          >
            {mainCards.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
                {mainCards.map(({ card }) => renderCardEntry(card))}
              </div>
            ) : null}
            {railCards.length > 0 ? (
              <aside
                aria-labelledby={railHeadingId}
                className="flex min-w-0 flex-col gap-3 lg:gap-4"
              >
                <h2 id={railHeadingId} className="sr-only">
                  {TODAY_COPY.railHeading}
                </h2>
                {railCards.map(({ card }) => renderCardEntry(card))}
              </aside>
            ) : null}
          </div>
        ) : todayCards.length > 0 ? (
          <EmptyState
            title={TODAY_COPY.emptyHiddenTitle}
            description={TODAY_COPY.emptyHiddenDescription}
            action={
              <Button
                variant="secondary"
                size="sm"
                onPress={(event) => {
                  openCustomize(event.target instanceof HTMLElement ? event.target : null);
                }}
              >
                {TODAY_COPY.emptyHiddenAction}
              </Button>
            }
          />
        ) : (
          <EmptyState
            title={TODAY_COPY.emptyReadyTitle}
            description={TODAY_COPY.emptyReadyDescription}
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
