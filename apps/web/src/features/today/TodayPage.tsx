import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { QuickActionContribution, TodayCardContribution } from '@/app/contributions';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { useSyncStatus } from '@/sync';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Feedback';
import { SyncBadge } from '@/ui/SyncBadge';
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

export interface TodayPageProps {
  readonly todayCards: readonly TodayCardContribution[];
  readonly quickActions: readonly QuickActionContribution[];
  readonly onNavigate: (to: string) => void | Promise<void>;
  readonly renderCardWrapper?: (cardId: string, children: ReactNode) => ReactNode;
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
  const syncStatus = useSyncStatus();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [pref, setPref] = useState<TodayCardsPreference>(() => readTodayCardsPreference());

  useEffect(() => {
    return subscribeTodayCardsPreference(() => {
      setPref(readTodayCardsPreference());
    });
  }, []);

  const today = todayDay();
  const headingShort = formatDayHeading(today, { today, style: 'short' });
  const headingLong = formatDayHeading(today, { today, style: 'long' });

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
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center justify-between gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <h1 className="m-0 min-w-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
          <span className="lg:hidden">{headingShort}</span>
          <span className="hidden lg:inline">{headingLong}</span>
        </h1>
        <div className="flex shrink-0 items-center gap-2">
          {todayCards.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
              onPress={() => {
                setCustomizeOpen(true);
              }}
            >
              Customize
            </Button>
          ) : null}
          <div className="lg:hidden">
            <SyncBadge status={syncStatus} compact />
          </div>
        </div>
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
                onPress={() => {
                  setCustomizeOpen(true);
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
