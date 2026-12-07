/**
 * Micronutrient rows for the micros drawer (NU-7). Sums are honest: an entry without a value is counted as missing,
 * never as zero ("Data incomplete (2 of 6 entries missing)"). References come from core
 * `micronutrientReferences`, which returns null under 18 or without a usable age; then no reference is shown.
 */
import { ageInYears, micronutrientReferences } from '@castiron/core/nutrition';
import type { NutritionSnapshot } from '@castiron/core/schema';
import type { SettingsValue } from '@/db';
import { formatNumber } from '@/lib/format';
import { missingText, sumNutrient, type NutrientSum } from '../format';

const LABELS: Readonly<Record<string, string>> = {
  fiberG: 'Fiber',
  sugarsG: 'Sugars',
  addedSugarsG: 'Added sugars',
  satFatG: 'Saturated fat',
  transFatG: 'Trans fat',
  cholesterolMg: 'Cholesterol',
  sodiumMg: 'Sodium',
  potassiumMg: 'Potassium',
  calciumMg: 'Calcium',
  ironMg: 'Iron',
  vitaminDMcg: 'Vitamin D',
  vitaminCMg: 'Vitamin C',
  alcoholG: 'Alcohol',
  magnesiumMg: 'Magnesium',
  zincMg: 'Zinc',
  vitaminAMcgRae: 'Vitamin A',
  folateMcgDfe: 'Folate',
  vitaminB12Mcg: 'Vitamin B12',
  vitaminB6Mg: 'Vitamin B6',
  vitaminEMg: 'Vitamin E',
  vitaminKMcg: 'Vitamin K',
  cholineMg: 'Choline',
};

/** Every micronutrient the drawer knows how to name, in display order (the settings checklist). */
export const MICRO_KEYS: readonly string[] = Object.keys(LABELS);

/** "Saturated fat" for `satFatG`; an unknown key from a newer client is split into words. */
export function microLabel(key: string): string {
  const known = LABELS[key];
  if (known) return known;
  const base = key.replace(/(Mcg|Mg|G|Kcal)(Rae|Dfe)?$/, '');
  const words = base.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The unit in a key's suffix. */
export function microUnit(key: string): 'g' | 'mg' | 'mcg' {
  if (/Mcg(Rae|Dfe)?$/.test(key)) return 'mcg';
  if (/Mg$/.test(key)) return 'mg';
  return 'g';
}

function amount(value: number, unit: string): string {
  const digits = value < 10 ? 1 : 0;
  return `${formatNumber(value, { maximumFractionDigits: digits })} ${unit}`;
}

interface Reference {
  readonly goal: number | null;
  readonly upper: number | null;
}

export type MicroReferences = Readonly<Record<string, Reference | undefined>>;

export interface MicroRow {
  readonly key: string;
  readonly label: string;
  readonly value: NutrientSum;
  /** "18 mg", or "—" when no entry has the value. */
  readonly text: string;
  /** "Data incomplete (2 of 6 entries missing)", or null. */
  readonly missing: string | null;
  /** "Daily reference 25 g · Upper limit 2,300 mg", or null. */
  readonly reference: string | null;
}

/** The references for this profile on `day`, or null when none apply (under 18, or no age or sex). */
export function referencesFor(
  profile: SettingsValue['profile'],
  day: string,
  energyKcal: number | null,
): MicroReferences | null {
  if (!profile.birthYearMonth || !profile.equationSex) return null;
  const ageYears = ageInYears(profile.birthYearMonth, day);
  if (ageYears === null) return null;
  return micronutrientReferences({
    ageYears,
    equationSex: profile.equationSex,
    lifeStage: profile.lifeStage,
    ...(energyKcal !== null ? { energyKcal } : {}),
  });
}

function referenceText(key: string, reference: Reference | undefined): string | null {
  if (!reference) return null;
  const unit = microUnit(key);
  const parts: string[] = [];
  if (reference.goal !== null) parts.push(`Daily reference ${amount(reference.goal, unit)}`);
  if (reference.upper !== null) parts.push(`Upper limit ${amount(reference.upper, unit)}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** One row per shown micronutrient, in the user's order. */
export function microRows(
  entries: readonly Pick<NutritionSnapshot, 'totals'>[],
  keys: readonly string[],
  references: MicroReferences | null,
): MicroRow[] {
  return keys.map((key) => {
    const value = sumNutrient(entries, key);
    return {
      key,
      label: microLabel(key),
      value,
      text: value.known === 0 ? '—' : amount(value.sum, microUnit(key)),
      missing: entries.length === 0 ? null : missingText(value),
      reference: references ? referenceText(key, references[key]) : null,
    };
  });
}
