import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button, IconButton } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { Switch } from '@/ui/Switch';
import { TODAY_COPY } from './copy';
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
      title={TODAY_COPY.customizeSheetTitle}
      description={TODAY_COPY.customizeSheetDescription}
      footer={
        <>
          <Button variant="ghost" size="sm" onPress={onReset}>
            {TODAY_COPY.customizeReset}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onPress={() => {
              onOpenChange(false);
            }}
          >
            {TODAY_COPY.customizeDone}
          </Button>
        </>
      }
    >
      {cards.length === 0 ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {TODAY_COPY.customizeEmpty}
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
                    {...(isNotice ? { description: TODAY_COPY.customizeNoticeDescription } : {})}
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
                      aria-label={TODAY_COPY.moveCardUp(card.title)}
                      isDisabled={index === firstMovableIndex}
                      onPress={() => {
                        onMove(card.id, 'up');
                      }}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      variant="secondary"
                      aria-label={TODAY_COPY.moveCardDown(card.title)}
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
