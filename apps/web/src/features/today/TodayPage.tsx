import {
  Component,
  Suspense,
  // eslint-disable-next-line no-restricted-syntax -- the loader is already wrapped in quietChunk (K57), so a pagehide-time rejection never reaches a boundary
  lazy,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { QuickActionContribution, TodayCardContribution } from '@/app/contributions';
import { formatDayHeading } from '@/lib/dates';
import { errorCode, log } from '@/lib/log';
import {
  LazySlotReleaseContext,
  quietChunk,
  retryableLazy,
  TodayCardReadyContext,
} from '@/lib/quietLazy';
import { useCurrentDay } from '@/lib/useCurrentDay';
import { useIsDesktop } from '@/lib/useIsDesktop';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { TODAY_COPY } from './copy';
import { partitionTodayCards, useIsRail } from './layout';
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
import { useCardsReveal } from './useCardsReveal';

const LazyCustomizeTodaySheet = retryableLazy(() =>
  import('./CustomizeTodaySheet').then((mod) => ({ default: mod.CustomizeTodaySheet })),
);

const EMPTY_COLLAPSE_CLS = 'min-w-0 empty:hidden';
const NOTICE_BASE_CLS = 'min-w-0 empty:rounded-[var(--radius-md)] empty:bg-surface-sunken';
const LOW_INTAKE_SLOT_CLS = `${NOTICE_BASE_CLS} empty:min-h-[268px] lg:empty:min-h-[208px]`;
const DEFAULT_NOTICE_SLOT_CLS = `${NOTICE_BASE_CLS} empty:min-h-[150px]`;
/** A card not yet shown: a grey box of its own size, its content neither seen, heard nor pressed. */
const UNSHOWN_CLS =
  'motion-safe:animate-pulse rounded-[var(--radius-md)] bg-surface-sunken [&>*]:invisible';

interface NoticeSlotProps {
  readonly id: string;
  readonly reserve: boolean;
  readonly slotClass: string;
  readonly onRelease: (id: string) => void;
  readonly unshown: boolean;
  readonly children: ReactNode;
}

/**
 * Stable slot wrapper for Today notice cards: holds a stable ref callback (N8) so re-renders
 * never restart the MutationObserver or safety timer, and provides `LazySlotReleaseContext` so
 * null-rendering cards release the reserved height at once (N7) while failed chunks hold the
 * reserve until `CardErrorBoundary` mounts the error card (N12).
 */
function NoticeSlot({ id, reserve, slotClass, onRelease, unshown, children }: NoticeSlotProps) {
  const release = useCallback(() => {
    onRelease(id);
  }, [id, onRelease]);

  const slotRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!reserve || !el) return;
      if (el.childElementCount > 0) {
        release();
        return;
      }
      // Last-resort safety fallback if a hinted notice never mounts or reports empty.
      const timer = setTimeout(() => {
        if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
          performance.mark('castiron:notice-safety-timeout');
        }
        release();
      }, 6000);
      const obs = new MutationObserver(() => {
        if (el.childElementCount > 0) release();
      });
      obs.observe(el, { childList: true });
      return () => {
        obs.disconnect();
        clearTimeout(timer);
      };
    },
    [reserve, release],
  );

  return (
    <div
      ref={reserve ? slotRef : undefined}
      className={`${reserve ? slotClass : EMPTY_COLLAPSE_CLS}${unshown ? ` ${UNSHOWN_CLS}` : ''}`}
      onClickCapture={reserve ? release : undefined}
    >
      <LazySlotReleaseContext.Provider value={reserve ? release : null}>
        {children}
      </LazySlotReleaseContext.Provider>
    </div>
  );
}

/** Lets one card report to Today that its first reads are done. */
function ReadyReporter({
  id,
  onReady,
  children,
}: {
  readonly id: string;
  readonly onReady: (id: string) => void;
  readonly children: ReactNode;
}) {
  const report = useCallback(() => {
    onReady(id);
  }, [id, onReady]);
  return <TodayCardReadyContext.Provider value={report}>{children}</TodayCardReadyContext.Provider>;
}

/** One Today quick action. Its own component so an action's `useLabel` hook runs once per button (Q3-1-9). */
function QuickActionButton({
  action,
  size,
  onRun,
}: {
  readonly action: QuickActionContribution;
  readonly size: 'sm' | 'md';
  readonly onRun: (action: QuickActionContribution) => void;
}) {
  const Icon = action.icon;
  // `useLabel` is fixed for an action, and the button is keyed by the action's ID, so the hook order is stable.
  const label = action.useLabel?.() ?? action.label;
  return (
    <Button
      variant={action.variant === 'primary' ? 'primary' : 'secondary'}
      size={size}
      leadingIcon={<Icon className="h-4 w-4" />}
      onPress={() => {
        onRun(action);
      }}
      className="w-full lg:w-auto"
    >
      {label}
    </Button>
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
      className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken select-none"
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

let readyTodaySyncBadge: (() => ReactNode) | null = null;

/** Fetches the phone header's sync badge ahead of the first render (PERF-START). Never rejects. */
export function preloadTodaySyncBadge(): Promise<void> {
  return defaultTodayBadgeLoader().then(
    (mod) => {
      readyTodaySyncBadge = mod.TodaySyncBadge;
    },
    () => undefined,
  );
}

/** Test hook: overrides the lazy TodaySyncBadge loader and resets the single-log guard. */
export function setTodaySyncBadgeLoaderForTests(loader?: TodayBadgeLoader): void {
  todayBadgeFailedLogged = false;
  readyTodaySyncBadge = null;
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
  const [TodaySyncBadge] = useState(() => readyTodaySyncBadge ?? LazyTodaySyncBadge);
  const isRail = useIsRail();
  const railHeadingId = useId();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeOpener, setCustomizeOpener] = useState<HTMLElement | null>(null);
  const [pref, setPref] = useState<TodayCardsPreference>(() => readTodayCardsPreference());
  const [reserved, setReserved] = useState<ReadonlySet<string> | null>(() =>
    noticeHints?.size ? new Set(noticeHints) : null,
  );

  const releaseHint = useCallback((id: string) => {
    setReserved((prev) => {
      if (!prev?.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next.size ? next : null;
    });
  }, []);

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
    () => (isRail ? partitionTodayCards(visibleCards) : { main: visibleCards, rail: [] }),
    [isRail, visibleCards],
  );

  const reveal = useCardsReveal(mainCards);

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

  const renderCardEntry = (card: TodayCardContribution, unshown: boolean) => {
    const CardComponent = card.Component;
    const element = <CardComponent />;
    const wrapped = (
      <ReadyReporter id={card.id} onReady={reveal.onReady}>
        {renderCardWrapper ? renderCardWrapper(card.id, element) : element}
      </ReadyReporter>
    );
    if (isTodayNoticeCard(card)) {
      const slotClass =
        card.id === 'targets.lowIntake' ? LOW_INTAKE_SLOT_CLS : DEFAULT_NOTICE_SLOT_CLS;
      return (
        <NoticeSlot
          key={card.id}
          id={card.id}
          reserve={reserved?.has(card.id) === true}
          slotClass={slotClass}
          onRelease={releaseHint}
          unshown={unshown}
        >
          {wrapped}
        </NoticeSlot>
      );
    }
    return (
      <div key={card.id} className={`${EMPTY_COLLAPSE_CLS}${unshown ? ` ${UNSHOWN_CLS}` : ''}`}>
        {wrapped}
      </div>
    );
  };

  /* Phone only: the icon-only sync badge sits on the title row in the header's reserved status slot (Q3-1-6). */
  const headerStatus = isDesktop ? undefined : (
    <InertBadgeBoundary fallback={<TodaySyncBadgeFallback />}>
      <Suspense fallback={<TodaySyncBadgeFallback />}>
        <TodaySyncBadge />
      </Suspense>
    </InertBadgeBoundary>
  );

  const headerActions =
    todayCards.length > 0 ? (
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
        status={headerStatus}
        statusHideOnDesktop
        actions={headerActions}
      />

      <div className="flex flex-col gap-4 p-4 lg:gap-5 lg:p-6">
        {quickActions.length > 0 ? (
          <div
            role="group"
            aria-label={TODAY_COPY.quickActionsLabel}
            className="grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2 lg:flex lg:flex-wrap lg:items-center"
          >
            {quickActions.map((action) => (
              <QuickActionButton
                key={action.id}
                action={action}
                size={isDesktop ? 'sm' : 'md'}
                onRun={runQuickAction}
              />
            ))}
          </div>
        ) : null}

        {visibleCards.length > 0 ? (
          <div
            className={`grid grid-cols-1 gap-3 lg:gap-4 ${railCards.length > 0 ? 'rail:grid-cols-[minmax(0,1fr)_336px] rail:items-start rail:gap-5' : ''}`.trim()}
          >
            {mainCards.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
                {reveal.shown ? null : (
                  <div role="status" aria-label={TODAY_COPY.loadingCards} className="sr-only" />
                )}
                {reveal.cards.map(({ card }) => renderCardEntry(card, !reveal.shown))}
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
                {railCards.map(({ card }) => renderCardEntry(card, false))}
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
