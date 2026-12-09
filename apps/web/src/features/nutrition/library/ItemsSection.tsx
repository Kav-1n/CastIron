/**
 * The ingredient list of a recipe or the item list of a saved meal, with its "+ Add" button and picker. Owns the
 * size rules of a growing list: the add button is disabled (with calm copy) at the item limit or when the record
 * would no longer fit in one sync record, and a pick that would not fit is refused with a message, so a write never
 * fails on size.
 */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { EnergyUnit, NutritionSnapshot, SnapshotItem } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { pushToast } from '@/ui/Toast';
import { ItemList, type ItemsUpdate } from './ItemList';
import { ItemPicker } from './ItemPicker';

export interface ItemsSectionProps {
  readonly heading: string;
  readonly headingLevel?: 2 | 3;
  readonly items: readonly SnapshotItem[];
  readonly onChange: ItemsUpdate;
  readonly max: number;
  readonly addLabel: string;
  readonly pickerTitle: string;
  readonly emptyText: string;
  readonly fullText: string;
  readonly tooLargeText: string;
  /** True when a record holding exactly these items still fits in one sync record. */
  readonly fits: (items: readonly SnapshotItem[]) => boolean;
  readonly excludeKeys?: readonly string[];
  readonly error?: string | undefined;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
}

interface PickerState {
  readonly index: number | null;
  readonly opener: HTMLElement | null;
}

const active = (): HTMLElement | null =>
  document.activeElement instanceof HTMLElement ? document.activeElement : null;

export function ItemsSection({
  heading,
  headingLevel = 3,
  items,
  onChange,
  max,
  addLabel,
  pickerTitle,
  emptyText,
  fullText,
  tooLargeText,
  fits,
  excludeKeys,
  error,
  energyUnit,
  numbersLight,
}: ItemsSectionProps) {
  const [picker, setPicker] = useState<PickerState | null>(null);
  const full = items.length >= max;
  const tooLarge = !fits(items);
  const blocked = full || tooLarge;

  const submit = (snapshot: NutritionSnapshot): void => {
    const index = picker?.index ?? null;
    const item: SnapshotItem = {
      ...snapshot,
      id: (index === null ? undefined : items[index]?.id) ?? crypto.randomUUID(),
    };
    const next =
      index === null
        ? [...items, item]
        : items.map((existing, at) => (at === index ? item : existing));
    if (!fits(next)) {
      pushToast({ message: tooLargeText, variant: 'error' });
      return;
    }
    onChange(() => next);
  };

  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className="flex flex-col gap-3" aria-label={heading}>
      <Heading className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
        {heading}
      </Heading>
      {items.length === 0 ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{emptyText}</p>
      ) : (
        <ItemList
          label={heading}
          items={items}
          onChange={onChange}
          onEdit={(index, opener) => {
            setPicker({ index, opener });
          }}
          energyUnit={energyUnit}
          numbersLight={numbersLight}
        />
      )}
      {error ? (
        <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col items-start gap-1">
        <Button
          variant="secondary"
          leadingIcon={<Plus aria-hidden="true" className="size-5" />}
          isDisabled={blocked}
          onPress={() => {
            setPicker({ index: null, opener: active() });
          }}
        >
          {addLabel.replace(/^\+\s*/u, '')}
        </Button>
        {blocked ? (
          <div className="flex flex-col gap-1" data-testid="items-limit">
            {full ? (
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{fullText}</p>
            ) : null}
            {tooLarge ? (
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{tooLargeText}</p>
            ) : null}
          </div>
        ) : null}
      </div>
      <ItemPicker
        isOpen={picker !== null}
        onOpenChange={(open) => {
          if (!open) setPicker(null);
        }}
        title={pickerTitle}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        {...(excludeKeys ? { excludeKeys } : {})}
        editing={picker?.index != null ? (items[picker.index] ?? null) : null}
        opener={picker?.opener ?? null}
        onSubmit={submit}
      />
    </section>
  );
}
