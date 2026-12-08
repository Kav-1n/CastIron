/**
 * Pre-filling the new-food form (B5b seams): B5b-1's "Check the label" and no-match flows navigate to
 * `/food/library/foods/new` with `location.state.prefillCustomFood = { name, brand, barcode, per, portions, gPerMl }`,
 * and a link may carry `?name=` and `?barcode=`. Router state is untyped input, so it is read as `unknown` and
 * validated here; anything that does not fit is ignored, never trusted.
 *
 * Precedence: a valid `prefillCustomFood` wins; `?barcode`/`?name` only fill fields that are still empty.
 */
import type { Nutrients } from '@castiron/core/schema';
import { NAME_MAX, PORTIONS_MAX, PORTION_LABEL_MAX } from '@castiron/core/schema';
import { formatInputNumber } from '../../numbers';
import { barcodeText, parseBarcode } from './barcode';
import {
  MAIN_KEYS,
  MORE_KEYS,
  PER100_MAX,
  emptyDraft,
  newRowKey,
  round4,
  type FoodDraft,
  type FormContext,
  type FormKey,
} from './foodForm';
import { kcalToKj } from '@castiron/core/units';

export interface Prefill {
  readonly name: string;
  readonly brand: string | null;
  readonly barcode: string | null;
  /** Values per `amount` of `unit` (100 g or 100 ml for a stored food; anything above 0 is scaled to 100). */
  readonly per: {
    readonly amount: number;
    readonly unit: 'g' | 'ml';
    readonly nutrients: Nutrients;
  } | null;
  readonly portions: readonly { readonly label: string; readonly amount: number }[];
  readonly gPerMl: number | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function readNutrients(value: unknown): Nutrients | null {
  if (!isRecord(value)) return null;
  const out: Record<string, number> = {};
  for (const [key, amount] of Object.entries(value)) {
    if (finite(amount) && amount >= 0 && amount <= PER100_MAX) out[key] = amount;
  }
  return out;
}

/** The prefill in `value`, or null when it is missing or not shaped like one. Never throws. */
export function readPrefill(value: unknown): Prefill | null {
  if (!isRecord(value)) return null;
  const name = typeof value['name'] === 'string' ? value['name'].trim().slice(0, NAME_MAX) : '';
  const brand = typeof value['brand'] === 'string' ? value['brand'].trim().slice(0, NAME_MAX) : '';
  const barcodeRead = typeof value['barcode'] === 'string' ? parseBarcode(value['barcode']) : null;
  const rawPer = value['per'];
  let per: Prefill['per'] = null;
  if (isRecord(rawPer)) {
    const nutrients = readNutrients(rawPer['nutrients']);
    const unit = rawPer['unit'];
    const amount = rawPer['amount'];
    if (nutrients && (unit === 'g' || unit === 'ml') && finite(amount) && amount > 0) {
      per = { amount, unit, nutrients };
    }
  }
  const portions: { label: string; amount: number }[] = [];
  if (Array.isArray(value['portions'])) {
    for (const item of value['portions'].slice(0, PORTIONS_MAX) as unknown[]) {
      if (!isRecord(item)) continue;
      const label = typeof item['label'] === 'string' ? item['label'].trim() : '';
      const amount = item['amount'];
      if (label !== '' && label.length <= PORTION_LABEL_MAX && finite(amount) && amount > 0) {
        portions.push({ label, amount });
      }
    }
  }
  const density = value['gPerMl'];
  const prefill: Prefill = {
    name,
    brand: brand === '' ? null : brand,
    barcode: barcodeRead?.ok === true ? barcodeRead.gtin14 : null,
    per,
    portions,
    gPerMl: finite(density) && density > 0 ? density : null,
  };
  const empty =
    prefill.name === '' &&
    prefill.brand === null &&
    prefill.barcode === null &&
    prefill.per === null &&
    prefill.portions.length === 0;
  return empty ? null : prefill;
}

/** A draft in the per-100 mode from a prefill. */
export function draftFromPrefill(prefill: Prefill, ctx: FormContext): FoodDraft {
  const base = emptyDraft();
  const nutrients: Partial<Record<FormKey, string>> = {};
  let unit: 'g' | 'ml' = 'g';
  if (prefill.per) {
    unit = prefill.per.unit;
    const scale = 100 / prefill.per.amount;
    const text = (value: number): string => formatInputNumber(round4(value * scale), ctx.locale, 4);
    const kcal = prefill.per.nutrients['energyKcal'];
    if (kcal !== undefined)
      nutrients.energy = text(ctx.energyUnit === 'kj' ? kcalToKj(kcal) : kcal);
    for (const key of [...MAIN_KEYS, ...MORE_KEYS]) {
      const value = prefill.per.nutrients[key];
      if (value !== undefined) nutrients[key] = text(value);
    }
  }
  return {
    ...base,
    name: prefill.name,
    brand: prefill.brand ?? '',
    barcode: barcodeText(prefill.barcode),
    mode: 'per100',
    unit,
    nutrients,
    gPerMl: prefill.gPerMl === null ? '' : formatInputNumber(prefill.gPerMl, ctx.locale),
    portions: prefill.portions.map((portion) => ({
      key: newRowKey(),
      label: portion.label,
      amount: formatInputNumber(portion.amount, ctx.locale),
    })),
  };
}

/** Fills `?name` and `?barcode` into the fields of `draft` that are still empty. */
export function fillEmpty(
  draft: FoodDraft,
  link: { readonly name?: string | undefined; readonly barcode?: string | undefined },
): FoodDraft {
  const barcode = link.barcode === undefined ? null : parseBarcode(link.barcode);
  return {
    ...draft,
    name: draft.name === '' ? (link.name ?? '') : draft.name,
    barcode:
      draft.barcode === '' && barcode?.ok === true && barcode.gtin14 !== null
        ? barcodeText(barcode.gtin14)
        : draft.barcode,
  };
}
