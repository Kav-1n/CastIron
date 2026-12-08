/**
 * The custom-food form as data (FD-5): the typed text, how it converts between "per serving (label)" and "per
 * 100 g / 100 ml", and the validation that turns it into the fields of one `customFoods` record. Pure: the editor
 * shows what these functions return, so every rule here is unit-tested without a browser.
 *
 * Rules:
 * - A custom food is stored per 100 g or 100 ml. The label mode takes a serving size and the numbers printed for
 *   one serving, stores `value x 100 / serving`, and adds the serving as the first portion (labelled with the
 *   household text, or `serving`), so the food logs in "1 serving" at once.
 * - A blank number is "not known" (the key is left out), 0 is a real zero. Typed numbers use the locale's decimal
 *   separator (`readDecimal`), energy is typed in the user's unit and stored in kcal.
 * - Energy blank with at least one macro: energy is worked out as 4 x protein + 4 x carbs + 9 x fat. Energy blank and
 *   no macro: not enough to save. Numbers-light never asks for energy: a new food derives it from the macros, and an
 *   existing food keeps its stored energy unless a macro was changed.
 * - Density (`gPerMl`) is blank (no conversion) or above 0 and at most {@link G_PER_ML_MAX}.
 * - Fields this build does not know (a newer client's) and the record's `category` and `archived` are kept.
 */
import { macroEnergyKcal } from '@castiron/core/nutrition';
import {
  G_PER_ML_MAX,
  NAME_MAX,
  NOTE_MAX,
  PORTIONS_MAX,
  PORTION_LABEL_MAX,
  type CustomFood,
  type EnergyUnit,
  type Portion,
} from '@castiron/core/schema';
import { kcalToKj, kjToKcal } from '@castiron/core/units';
import { formatInputNumber, readDecimal } from '../../numbers';
import { LIBRARY_COPY } from '../copy';
import { fieldsOf } from '../fields';
import { barcodeText, parseBarcode } from './barcode';

export type EntryMode = 'serving' | 'per100';
export type BasisUnit = 'g' | 'ml';

/** The nutrients the form edits, in display order. `energy` is typed in the user's unit; the others in g, mg or mcg. */
export const MAIN_KEYS = [
  'fatG',
  'satFatG',
  'transFatG',
  'cholesterolMg',
  'sodiumMg',
  'carbsG',
  'fiberG',
  'sugarsG',
  'addedSugarsG',
  'proteinG',
] as const;
export const MORE_KEYS = [
  'vitaminDMcg',
  'calciumMg',
  'ironMg',
  'potassiumMg',
  'vitaminCMg',
] as const;
export const MACRO_KEYS = ['proteinG', 'carbsG', 'fatG'] as const;
export type FormKey = 'energy' | (typeof MAIN_KEYS)[number] | (typeof MORE_KEYS)[number];
const EDITABLE_KEYS: readonly FormKey[] = ['energy', ...MAIN_KEYS, ...MORE_KEYS];

/** Typed numbers above this are refused (a per-serving value is multiplied up to per 100, so this is generous). */
export const TYPED_MAX = 100_000;
/** A stored per-100 value above this is a mistake (for example a tiny serving size). */
export const PER100_MAX = 1_000_000;
/** The default serving size when switching to the label mode with none typed. */
export const DEFAULT_SERVING_SIZE = '100';
/** The label of the serving portion when no household label is typed. */
export const SERVING_LABEL = 'serving';

export interface PortionRow {
  readonly key: string;
  readonly label: string;
  readonly amount: string;
}

export interface FoodDraft {
  readonly name: string;
  readonly brand: string;
  readonly barcode: string;
  readonly mode: EntryMode;
  readonly unit: BasisUnit;
  readonly servingSize: string;
  readonly household: string;
  /** Typed text by form key: per serving in the label mode, per 100 in the other. */
  readonly nutrients: Readonly<Partial<Record<FormKey, string>>>;
  readonly gPerMl: string;
  readonly notes: string;
  readonly portions: readonly PortionRow[];
  /** True once a macro field was edited by hand (Numbers-light re-derives energy only then, for a stored food). */
  readonly macrosEdited: boolean;
}

let rowSeq = 0;
export function newRowKey(): string {
  rowSeq += 1;
  return `row-${String(rowSeq)}`;
}

export function emptyDraft(): FoodDraft {
  return {
    name: '',
    brand: '',
    barcode: '',
    mode: 'serving',
    unit: 'g',
    servingSize: '',
    household: '',
    nutrients: {},
    gPerMl: '',
    notes: '',
    portions: [],
    macrosEdited: false,
  };
}

/** Rounds a converted value to 4 decimals, so 3 x 100 / 30 is 10 and not 10.000000000000002. */
export function round4(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

export interface FormContext {
  readonly locale?: string | undefined;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
}

function readOptions(ctx: FormContext, max: number, positive = false) {
  return { max, positive, ...(ctx.locale ? { locale: ctx.locale } : {}) };
}

/** The editor's draft for a stored food: per 100, every portion under "Additional portions". */
export function draftFromFood(food: CustomFood, ctx: FormContext): FoodDraft {
  const nutrients: Partial<Record<FormKey, string>> = {};
  for (const key of EDITABLE_KEYS) {
    const stored = food.per.nutrients[key === 'energy' ? 'energyKcal' : key];
    if (stored === undefined) continue;
    const shown = key === 'energy' && ctx.energyUnit === 'kj' ? kcalToKj(stored) : stored;
    nutrients[key] = formatInputNumber(shown, ctx.locale);
  }
  return {
    name: food.name,
    brand: food.brand ?? '',
    barcode: barcodeText(food.barcode),
    mode: 'per100',
    unit: food.per.unit,
    servingSize: '',
    household: '',
    nutrients,
    gPerMl: food.gPerMl === null ? '' : formatInputNumber(food.gPerMl, ctx.locale),
    notes: food.notes,
    portions: food.portions.map((portion) => ({
      key: newRowKey(),
      label: portion.label,
      amount: formatInputNumber(portion.amount, ctx.locale),
    })),
    macrosEdited: false,
  };
}

/**
 * Switches the entry mode and converts the typed numbers, so the same food reads the same in both modes. Without a
 * usable serving size the label mode starts at 100 (which leaves every number as it is); the other direction keeps
 * the text when it cannot convert.
 */
export function switchMode(draft: FoodDraft, to: EntryMode, ctx: FormContext): FoodDraft {
  if (draft.mode === to) return draft;
  const sizeRead = readDecimal(draft.servingSize, readOptions(ctx, TYPED_MAX, true));
  const size = sizeRead.ok ? sizeRead.value : null;
  const servingSize = to === 'serving' && size === null ? DEFAULT_SERVING_SIZE : draft.servingSize;
  const effective = size ?? (to === 'serving' ? Number(DEFAULT_SERVING_SIZE) : null);
  const nutrients: Partial<Record<FormKey, string>> = {};
  for (const [key, text] of Object.entries(draft.nutrients) as [FormKey, string][]) {
    const read = readDecimal(text, readOptions(ctx, TYPED_MAX * 100));
    if (!read.ok || effective === null) {
      nutrients[key] = text;
      continue;
    }
    const value = to === 'per100' ? (read.value * 100) / effective : (read.value * effective) / 100;
    nutrients[key] = formatInputNumber(round4(value), ctx.locale, 4);
  }
  return { ...draft, mode: to, servingSize, nutrients };
}

export type FoodErrors = Readonly<Record<string, string>>;

export interface FoodResult {
  /** The record fields (without `id`), or null when something needs fixing. */
  readonly fields: Omit<
    CustomFood,
    'id' | 'v' | 'fieldHlc' | 'hlc' | 'deleted' | 'updatedAt'
  > | null;
  readonly errors: FoodErrors;
  /** True when the saved energy is worked out from the macros (the editor says so). */
  readonly energyDerived: boolean;
}

export const errorKey = {
  nutrient: (key: FormKey): string => `nutrient:${key}`,
  portionLabel: (row: string): string => `portionLabel:${row}`,
  portionAmount: (row: string): string => `portionAmount:${row}`,
};

/** The per-100 macros of the draft that are typed and valid, for the "Calculated from macros" hint. */
export function derivedEnergyKcal(draft: FoodDraft, ctx: FormContext): number | null {
  const factor = perHundredFactor(draft, ctx);
  if (factor === null) return null;
  const macros: Partial<Record<(typeof MACRO_KEYS)[number], number>> = {};
  for (const key of MACRO_KEYS) {
    const read = readDecimal(draft.nutrients[key] ?? '', readOptions(ctx, TYPED_MAX));
    if (read.ok) macros[key] = round4(read.value * factor);
  }
  const kcal = macroEnergyKcal(macros);
  return kcal === null ? null : round4(kcal);
}

/** The multiplier from a typed value to a per-100 value (1 in the per-100 mode), or null without a usable size. */
function perHundredFactor(draft: FoodDraft, ctx: FormContext): number | null {
  if (draft.mode === 'per100') return 1;
  const size = readDecimal(draft.servingSize, readOptions(ctx, TYPED_MAX, true));
  return size.ok ? 100 / size.value : null;
}

function portionProblems(
  rows: readonly PortionRow[],
  ctx: FormContext,
  taken: readonly string[],
  errors: Record<string, string>,
): Portion[] {
  const out: Portion[] = [];
  const seen = new Set(taken.map((label) => label.toLowerCase()));
  for (const row of rows) {
    const label = row.label.trim();
    const amount = readDecimal(row.amount, readOptions(ctx, TYPED_MAX, true));
    if (label === '' || !amount.ok) {
      errors[label === '' ? errorKey.portionLabel(row.key) : errorKey.portionAmount(row.key)] =
        LIBRARY_COPY.portionInvalid;
      continue;
    }
    if (label.length > PORTION_LABEL_MAX) {
      errors[errorKey.portionLabel(row.key)] = LIBRARY_COPY.portionTooLong;
      continue;
    }
    if (seen.has(label.toLowerCase())) {
      errors[errorKey.portionLabel(row.key)] = LIBRARY_COPY.portionDuplicate;
      continue;
    }
    seen.add(label.toLowerCase());
    out.push({ label, amount: amount.value });
  }
  return out;
}

/**
 * Validates the draft. `base` is the stored food being edited (its unknown fields, `category` and `archived` are
 * kept), or null for a new food.
 */
export function validateFood(
  draft: FoodDraft,
  ctx: FormContext,
  base: CustomFood | null,
): FoodResult {
  const errors: Record<string, string> = {};

  const name = draft.name.trim();
  if (name === '') errors['name'] = LIBRARY_COPY.nameRequired;
  else if (name.length > NAME_MAX) errors['name'] = LIBRARY_COPY.nameTooLong;
  const brand = draft.brand.trim();
  if (brand.length > NAME_MAX) errors['brand'] = LIBRARY_COPY.nameTooLong;
  if (draft.notes.length > NOTE_MAX) errors['notes'] = LIBRARY_COPY.notesTooLong;

  const barcode = parseBarcode(draft.barcode);
  if (!barcode.ok) errors['barcode'] = LIBRARY_COPY.barcodeInvalid;

  let gPerMl: number | null = null;
  if (draft.gPerMl.trim() !== '') {
    const read = readDecimal(draft.gPerMl, readOptions(ctx, G_PER_ML_MAX, true));
    if (read.ok) gPerMl = read.value;
    else errors['gPerMl'] = LIBRARY_COPY.densityInvalid;
  }

  const factor = perHundredFactor(draft, ctx);
  if (draft.mode === 'serving' && factor === null)
    errors['servingSize'] = LIBRARY_COPY.servingSizeInvalid;

  // Typed numbers to per-100 values.
  const typed: Partial<Record<FormKey, number>> = {};
  for (const key of EDITABLE_KEYS) {
    const text = draft.nutrients[key] ?? '';
    if (text.trim() === '') continue;
    const read = readDecimal(text, readOptions(ctx, TYPED_MAX));
    if (!read.ok) {
      errors[errorKey.nutrient(key)] = LIBRARY_COPY.numberInvalid(
        formatInputNumber(1.5, ctx.locale),
      );
      continue;
    }
    if (factor === null) continue;
    const per100 = round4(read.value * factor);
    if (per100 > PER100_MAX) {
      errors[errorKey.nutrient(key)] = LIBRARY_COPY.numberInvalid(
        formatInputNumber(1.5, ctx.locale),
      );
      continue;
    }
    typed[key] = per100;
  }

  // Energy: typed, kept (Numbers-light, unchanged macros), or derived from the macros.
  const macros: Partial<Record<(typeof MACRO_KEYS)[number], number>> = {};
  for (const key of MACRO_KEYS) {
    const value = typed[key];
    if (value !== undefined) macros[key] = value;
  }
  const macroKcal = macroEnergyKcal(macros);
  const storedEnergy = base?.per.nutrients['energyKcal'];
  const typedEnergy = typed['energy'];
  const typedKcal =
    typedEnergy === undefined
      ? undefined
      : round4(ctx.energyUnit === 'kj' ? kjToKcal(typedEnergy) : typedEnergy);
  let energyKcal: number | undefined;
  let energyDerived = false;
  const keepStored = ctx.numbersLight && storedEnergy !== undefined && !draft.macrosEdited;
  if (keepStored) {
    energyKcal = storedEnergy;
  } else if (ctx.numbersLight) {
    if (macroKcal !== null) {
      energyKcal = round4(macroKcal);
      energyDerived = true;
    }
  } else if (typedKcal !== undefined) {
    energyKcal = typedKcal;
  } else if (macroKcal !== null) {
    energyKcal = round4(macroKcal);
    energyDerived = true;
  }
  const nutrientProblem = Object.keys(errors).some((key) => key.startsWith('nutrient:'));
  if (energyKcal === undefined && !nutrientProblem) {
    errors['energy'] = ctx.numbersLight
      ? LIBRARY_COPY.energyNeededLight
      : LIBRARY_COPY.energyNeeded;
  }
  // Portions: the label-mode serving first, then the additional rows.
  const portions: Portion[] = [];
  let servingLabel: string | null = null;
  if (draft.mode === 'serving' && factor !== null) {
    const size = readDecimal(draft.servingSize, readOptions(ctx, TYPED_MAX, true));
    if (size.ok) {
      servingLabel = draft.household.trim() === '' ? SERVING_LABEL : draft.household.trim();
      if (servingLabel.length > PORTION_LABEL_MAX) {
        errors['household'] = LIBRARY_COPY.portionTooLong;
      } else {
        portions.push({ label: servingLabel, amount: size.value });
      }
    }
  }
  portions.push(
    ...portionProblems(draft.portions, ctx, servingLabel === null ? [] : [servingLabel], errors),
  );
  if (portions.length > PORTIONS_MAX) errors['portions'] = LIBRARY_COPY.portionsMax;

  if (Object.keys(errors).length > 0) return { fields: null, errors, energyDerived };

  // Nutrients: keep what the form does not edit (alcohol, a newer client's keys), then set what it does.
  const editable = new Set<string>(
    EDITABLE_KEYS.map((key) => (key === 'energy' ? 'energyKcal' : key)),
  );
  const nutrients: Record<string, number> = Object.fromEntries(
    Object.entries(base?.per.nutrients ?? {}).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number' && !editable.has(entry[0]),
    ),
  );
  if (energyKcal !== undefined) nutrients['energyKcal'] = energyKcal;
  for (const key of EDITABLE_KEYS) {
    if (key === 'energy') continue;
    const value = typed[key];
    if (value !== undefined) nutrients[key] = value;
  }
  const kept = base ? fieldsOf<'customFoods'>(base) : null;
  const fields = {
    ...(kept ?? { category: '', archived: false }),
    name,
    brand: brand === '' ? null : brand,
    barcode: barcode.ok ? barcode.gtin14 : null,
    per: { ...(base?.per ?? {}), amount: 100 as const, unit: draft.unit, nutrients },
    gPerMl,
    portions,
    notes: draft.notes.trimEnd(),
  };
  return {
    fields: fields,
    errors,
    energyDerived,
  };
}
