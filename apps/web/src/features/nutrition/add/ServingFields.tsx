/**
 * Amount and unit for one food: quantity (typed in the user's locale), quick multiples, unit or named portion, and
 * a live preview. The serving picker (Add Food) and the entry edit sheet share it, so both rescale the same way:
 * from the food (or, for a logged entry, from its snapshot alone, offline; see `snapshotLoggable`).
 */
import { useMemo, useState } from 'react';
import {
  buildSnapshot,
  servingOptionsFor,
  type LoggableFood,
  type ServingChoice,
  type ServingOption,
} from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { entryEnergy, formatQty, macroLine } from '../format';
import { formatInputNumber, readDecimal } from '../numbers';

export const SERVING_MULTIPLES = [0.5, 1, 1.5, 2] as const;
/** Largest quantity accepted in the picker. */
export const SERVING_QTY_MAX = 100_000;

export const QTY_ERROR_TEXT = 'Amount must be greater than 0 (for example, 150 g or 1.5 cups).';
export const UNIT_ERROR_TEXT = "This amount can't be worked out for this food. Pick another unit.";

/** A stable key for a unit option: "g", "serving" or "portion:1 cup". */
export function optionKey(option: Pick<ServingOption, 'unit' | 'portionLabel'>): string {
  return option.unit === 'portion' ? `portion:${option.portionLabel ?? ''}` : option.unit;
}

function optionFromKey(key: string): ServingOption {
  if (key.startsWith('portion:'))
    return { unit: 'portion', portionLabel: key.slice('portion:'.length) };
  return { unit: key as ServingOption['unit'], portionLabel: null };
}

/** What a unit option reads as: "g", "fl oz", "serving", or the portion's label with its gram/ml weight (Q3-2-23). */
export function optionLabel(option: ServingOption, food?: LoggableFood): string {
  switch (option.unit) {
    case 'floz':
      return 'fl oz';
    case 'portion': {
      const label = option.portionLabel ?? 'portion';
      if (!food || (food.per.unit !== 'g' && food.per.unit !== 'ml')) return label;
      if (/\b\d+(?:\.\d+)?\s*(?:g|ml)\b/iu.test(label)) return label;
      const portion = food.portions.find((item) => item.label === option.portionLabel);
      if (!portion || !Number.isFinite(portion.amount) || portion.amount <= 0) return label;
      return `${label} (${formatQty(Math.round(portion.amount))} ${food.per.unit})`;
    }
    default:
      return option.unit;
  }
}

function isCountable(option: Pick<ServingOption, 'unit'>): boolean {
  return option.unit === 'serving' || option.unit === 'portion';
}

function roundQty(qty: number, option: ServingOption): number {
  if (!isCountable(option) && qty >= 10) return Math.round(qty);
  return Math.round(qty * 100) / 100;
}

/** The amount of `to` that equals `from` for this food (switching units keeps the amount). */
export function equivalentQty(food: LoggableFood, from: ServingChoice, to: ServingOption): number {
  const fallback = isCountable(to) ? 1 : food.per.amount;
  const current = buildSnapshot(food, from);
  const one = buildSnapshot(food, { qty: 1, unit: to.unit, portionLabel: to.portionLabel });
  if (
    !current ||
    current.resolvedQty == null ||
    !one ||
    one.resolvedQty == null ||
    one.resolvedQty <= 0
  ) {
    return fallback;
  }
  const qty = roundQty(current.resolvedQty / one.resolvedQty, to);
  return qty > 0 ? qty : fallback;
}

export interface ServingDraft {
  readonly food: LoggableFood;
  readonly options: readonly ServingOption[];
  readonly qtyText: string;
  readonly setQtyText: (text: string) => void;
  readonly option: ServingOption;
  readonly setOption: (key: string) => void;
  /** The reference amount the multiples scale (1 for countable units). */
  readonly reference: number;
  readonly choice: ServingChoice | null;
  readonly snapshot: NutritionSnapshot | null;
  readonly qtyError: string | null;
}

/** Draft state for {@link ServingFields}, starting at `initial` (or the food's usual serving). */
export function useServingDraft(
  food: LoggableFood,
  initial: ServingChoice,
  locale?: string,
): ServingDraft {
  const options = useMemo(() => servingOptionsFor(food), [food]);
  const [qtyText, setQtyText] = useState(() => formatInputNumber(initial.qty, locale));
  const [key, setKey] = useState(() => optionKey(initial));
  const option = useMemo(() => {
    const found = options.find((item) => optionKey(item) === key);
    return found ?? options[0] ?? optionFromKey(key);
  }, [options, key]);
  const [reference, setReference] = useState(() => (isCountable(initial) ? 1 : initial.qty));
  const read = readDecimal(qtyText, {
    positive: true,
    max: SERVING_QTY_MAX,
    ...(locale ? { locale } : {}),
  });
  const choice: ServingChoice | null = read.ok
    ? { qty: read.value, unit: option.unit, portionLabel: option.portionLabel }
    : null;
  const snapshot = choice ? buildSnapshot(food, choice) : null;
  const qtyError = read.ok ? (snapshot ? null : UNIT_ERROR_TEXT) : QTY_ERROR_TEXT;

  const setOption = (next: string): void => {
    const to = optionFromKey(next);
    const qty = choice ? equivalentQty(food, choice, to) : isCountable(to) ? 1 : food.per.amount;
    setKey(next);
    setQtyText(formatInputNumber(qty, locale));
    setReference(isCountable(to) ? 1 : qty);
  };
  return {
    food,
    options,
    qtyText,
    setQtyText,
    option,
    setOption,
    reference,
    choice,
    snapshot,
    qtyError,
  };
}

export interface ServingFieldsProps {
  readonly draft: ServingDraft;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly locale?: string;
  /** Shows the quantity error (after a submit attempt, or once edited). */
  readonly showErrors: boolean;
}

/** "297 kcal · P 26 g · C 0 g · F 3 g" for the preview; numbers-light drops energy. */
export function previewText(
  snapshot: NutritionSnapshot,
  energyUnit: EnergyUnit,
  numbersLight: boolean,
): string {
  const macros = macroLine(snapshot.totals, true);
  if (numbersLight) return macros === '' ? 'No macro data for this food' : macros;
  const energy = entryEnergy(snapshot, energyUnit)?.text;
  return [energy, macros].filter((part) => part !== undefined && part !== '').join(' · ');
}

export function ServingFields({
  draft,
  energyUnit,
  numbersLight,
  locale,
  showErrors,
}: ServingFieldsProps) {
  const { option, reference } = draft;
  const countable = isCountable(option);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <TextField
          label="Amount"
          inputMode="decimal"
          value={draft.qtyText}
          onChange={draft.setQtyText}
          isInvalid={showErrors && draft.qtyError !== null}
          {...(showErrors && draft.qtyError ? { errorMessage: draft.qtyError } : {})}
        />
        <Select
          label="Unit"
          options={draft.options.map((item) => ({
            id: optionKey(item),
            label: optionLabel(item, draft.food),
          }))}
          selectedKey={optionKey(option)}
          onSelectionChange={draft.setOption}
        />
      </div>
      <div role="group" aria-label="Quick amounts" className="flex flex-wrap gap-2">
        {SERVING_MULTIPLES.map((multiple) => {
          const qty = roundQty(multiple * reference, option);
          const text = countable ? formatQty(multiple) : `${formatQty(qty)} ${optionLabel(option)}`;
          return (
            <Button
              key={multiple}
              size="sm"
              variant="secondary"
              aria-label={countable ? `${formatQty(multiple)} × ${optionLabel(option)}` : text}
              onPress={() => {
                draft.setQtyText(formatInputNumber(qty, locale));
              }}
            >
              {text}
            </Button>
          );
        })}
      </div>
      <p data-testid="serving-preview" className="text-[length:var(--text-sm)] text-fg-muted">
        {draft.snapshot ? previewText(draft.snapshot, energyUnit, numbersLight) : '—'}
      </p>
    </div>
  );
}
