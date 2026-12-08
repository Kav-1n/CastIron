import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button, IconButton } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { Switch } from '@/ui/Switch';
import { CUSTOMIZE_TODAY_COPY } from './copy.sheet';
import { isTodayNoticeCard, type ResolvedTodayCard } from './todayCardsStorage';

export interface CustomizeTodaySheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly opener?: HTMLElement | null;
  readonly cards: readonly ResolvedTodayCard[];
  readonly onMove: (id: string, direction: 'up' | 'down') => void;
  readonly onToggleVisible: (id: string, visible: boolean) => void;
  readonly onReset: () => void;
}

/**
 * Today Customize sheet (PRD TD-1, D1 `screens/today.md`):
 * Accessible show/hide switches and Move up / Move down controls (never drag-only).
 */
export function CustomizeTodaySheet({
  isOpen,
  onOpenChange,
  opener,
  cards,
  onMove,
  onToggleVisible,
  onReset,
}: CustomizeTodaySheetProps) {
  const firstMovableIndex = cards.findIndex((entry) => !isTodayNoticeCard(entry.card));

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      {...(opener !== undefined ? { opener } : {})}
      title={CUSTOMIZE_TODAY_COPY.title}
      description={CUSTOMIZE_TODAY_COPY.description}
      footer={
        <>
          <Button variant="ghost" size="sm" onPress={onReset}>
            {CUSTOMIZE_TODAY_COPY.reset}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onPress={() => {
              onOpenChange(false);
            }}
          >
            {CUSTOMIZE_TODAY_COPY.done}
          </Button>
        </>
      }
    >
      {cards.length === 0 ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {CUSTOMIZE_TODAY_COPY.empty}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {cards.map(({ card, hidden }, index) => {
            const isNotice = isTodayNoticeCard(card);
            return (
              <li
                key={card.id}
                data-ui="card"
                className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <Switch
                    isSelected={!hidden}
                    {...(isNotice ? { description: CUSTOMIZE_TODAY_COPY.noticeDescription } : {})}
                    onChange={(visible) => {
                      onToggleVisible(card.id, visible);
                    }}
                  >
                    {card.title}
                  </Switch>
                </div>
                {!isNotice ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      variant="secondary"
                      aria-label={CUSTOMIZE_TODAY_COPY.moveUp(card.title)}
                      isDisabled={index === firstMovableIndex}
                      onPress={() => {
                        onMove(card.id, 'up');
                      }}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      variant="secondary"
                      aria-label={CUSTOMIZE_TODAY_COPY.moveDown(card.title)}
                      isDisabled={index === cards.length - 1}
                      onPress={() => {
                        onMove(card.id, 'down');
                      }}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
