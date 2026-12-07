/**
 * The ingredients of a recipe or the items of a saved meal: one row per item with its amount and nutrition, and
 * buttons to move it up or down, change its amount and remove it. Reordering is by buttons, not drag, so it works with
 * a keyboard and a screen reader: each move is announced ("Rice moved to position 1 of 3") and focus stays on the
 * button that was pressed, following the item.
 */
import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Pencil, X } from 'lucide-react';
import type { EnergyUnit, SnapshotItem } from '@castiron/core/schema';
import { IconButton } from '@/ui/Button';
import { DEFAULT_UNDO_DURATION_MS, announcePolite, pushToast } from '@/ui/Toast';
import { foodDetail } from '../components/FoodRow';
import { ProvenancePill } from '../components/ProvenancePill';
import { LIBRARY_COPY } from './copy';
import { pickedFromItem } from './ItemPicker';

export type ItemsUpdate = (
  update: (items: readonly SnapshotItem[]) => readonly SnapshotItem[],
) => void;

export interface ItemListProps {
  readonly label: string;
  readonly items: readonly SnapshotItem[];
  readonly onChange: ItemsUpdate;
  readonly onEdit: (index: number, opener: HTMLElement | null) => void;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
}

interface FocusRequest {
  readonly index: number;
  readonly direction: 'up' | 'down';
}

export function ItemList({
  label,
  items,
  onChange,
  onEdit,
  energyUnit,
  numbersLight,
}: ItemListProps) {
  const host = useRef<HTMLUListElement | null>(null);
  const focus = useRef<FocusRequest | null>(null);

  // After a move, focus the same direction's button on the item's new row (or the other one at either end).
  useEffect(() => {
    const request = focus.current;
    if (!request || !host.current) return;
    focus.current = null;
    const row = host.current.children.item(request.index);
    const wanted = row?.querySelector<HTMLButtonElement>(`[data-move="${request.direction}"]`);
    const other = row?.querySelector<HTMLButtonElement>(
      `[data-move="${request.direction === 'up' ? 'down' : 'up'}"]`,
    );
    (wanted && !wanted.disabled ? wanted : other)?.focus();
  });

  const move = (index: number, direction: 'up' | 'down'): void => {
    const target = direction === 'up' ? index - 1 : index + 1;
    const name = items[index]?.name;
    if (name === undefined || target < 0 || target >= items.length) return;
    focus.current = { index: target, direction };
    onChange((current) => {
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (moved === undefined) return current;
      next.splice(target, 0, moved);
      return next;
    });
    announcePolite(LIBRARY_COPY.movedTo(name, target + 1, items.length));
  };

  const remove = (index: number): void => {
    const item = items[index];
    if (item === undefined) return;
    onChange((current) => current.filter((_, at) => at !== index));
    pushToast({
      message: LIBRARY_COPY.removedItem(item.name),
      variant: 'undo',
      durationMs: DEFAULT_UNDO_DURATION_MS,
      action: {
        label: 'Undo',
        onAction: () => {
          onChange((current) => {
            const next = [...current];
            next.splice(Math.min(index, next.length), 0, item);
            return next;
          });
        },
      },
    });
  };

  return (
    <ul
      ref={host}
      aria-label={label}
      className="m-0 flex list-none flex-col divide-y divide-line-subtle rounded-[var(--radius-md)] border border-line-subtle p-0"
    >
      {items.map((item, index) => (
        // Rows have no stable identity of their own (the same food can appear twice), so the position is the key;
        // focus follows an item by index after a move.
        <li
          key={`${String(index)}-${item.name}`}
          className="flex items-center gap-1 py-1 pr-1 pl-3"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="break-words font-medium text-fg">{item.name}</span>
              <ProvenancePill source={item.source} />
            </span>
            <span className="text-[length:var(--text-sm)] text-fg-muted">
              {foodDetail(item, energyUnit, numbersLight)}
            </span>
          </div>
          <div className="flex shrink-0 items-center">
            <IconButton
              aria-label={LIBRARY_COPY.moveUp(item.name)}
              data-move="up"
              isDisabled={index === 0}
              onPress={() => {
                move(index, 'up');
              }}
            >
              <ArrowUp aria-hidden="true" className="size-5" />
            </IconButton>
            <IconButton
              aria-label={LIBRARY_COPY.moveDown(item.name)}
              data-move="down"
              isDisabled={index === items.length - 1}
              onPress={() => {
                move(index, 'down');
              }}
            >
              <ArrowDown aria-hidden="true" className="size-5" />
            </IconButton>
            {pickedFromItem(item) ? (
              <IconButton
                aria-label={LIBRARY_COPY.editItem(item.name)}
                onPress={() => {
                  onEdit(
                    index,
                    document.activeElement instanceof HTMLElement ? document.activeElement : null,
                  );
                }}
              >
                <Pencil aria-hidden="true" className="size-5" />
              </IconButton>
            ) : null}
            <IconButton
              aria-label={LIBRARY_COPY.removeItem(item.name)}
              onPress={() => {
                remove(index);
              }}
            >
              <X aria-hidden="true" className="size-5" />
            </IconButton>
          </div>
        </li>
      ))}
    </ul>
  );
}
