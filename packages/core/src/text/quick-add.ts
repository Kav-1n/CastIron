import { NAME_MAX, normalizeText, type EnergyUnit, type Nutrients } from '../schema/common.ts';
import { kjToKcal } from '../units/units.ts';

type QuickAddError = 'missingEnergy' | 'invalidAmount' | 'duplicateMacro' | 'labelTooLong';
type QuickAddResult =
  | { ok: true; label: string; totals: Nutrients; energy: { value: number; unit: EnergyUnit } }
  | { ok: false; error: QuickAddError };

const NUMBER = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const ENERGY = new RegExp(`^(${NUMBER})(?:\\s*(kcal|kj))?(?=\\s|:|$)`, 'i');
const MACRO = new RegExp(`^(${NUMBER})\\s*([pcf])(?=\\s|:|$)`, 'i');
const MACRO_KEYS = { p: 'proteinG', c: 'carbsG', f: 'fatG' } as const;

/** Energy first, then optional suffixed macros in any order, then the label. A colon starts a literal label. */
export function parseQuickAdd(text: string): QuickAddResult {
  let remaining = normalizeText(text);
  const energy = ENERGY.exec(remaining);
  if (!energy) return { ok: false, error: 'missingEnergy' };
  const value = Number(energy[1]);
  if (value < 0 || !Number.isFinite(value)) return { ok: false, error: 'invalidAmount' };
  const unit: EnergyUnit = energy[2]?.toLowerCase() === 'kj' ? 'kj' : 'kcal';
  const totals: Nutrients = { energyKcal: unit === 'kj' ? kjToKcal(value) : value };
  remaining = remaining.slice(energy[0].length).trimStart();
  for (let token = MACRO.exec(remaining); token; token = MACRO.exec(remaining)) {
    const amount = Number(token[1]);
    const suffix = token[2]?.toLowerCase();
    if (suffix !== 'p' && suffix !== 'c' && suffix !== 'f') break;
    const key = MACRO_KEYS[suffix];
    if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: 'invalidAmount' };
    if (Object.hasOwn(totals, key)) return { ok: false, error: 'duplicateMacro' };
    totals[key] = amount;
    remaining = remaining.slice(token[0].length).trimStart();
  }
  const label = remaining.startsWith(':') ? remaining.slice(1).trimStart() : remaining;
  return label.length <= NAME_MAX
    ? { ok: true, label, totals, energy: { value, unit } }
    : { ok: false, error: 'labelTooLong' };
}
