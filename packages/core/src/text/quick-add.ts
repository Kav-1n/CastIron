import { NAME_MAX, normalizeText, type EnergyUnit, type Nutrients } from '../schema/common.ts';
import { kjToKcal } from '../units/units.ts';

type QuickAddError = 'missingEnergy' | 'invalidAmount' | 'duplicateMacro' | 'labelTooLong';
type QuickAddResult =
  | {
      ok: true;
      label: string;
      totals: Nutrients;
      energy: { value: number; unit: EnergyUnit };
      warning?: 'zeroEnergyWithMacros';
    }
  | { ok: false; error: QuickAddError };

const NUMBER = '[+-]?(?:\\d+(?:,\\d+)*(?:\\.\\d+)?|[.,]\\d+)';
const ENERGY = new RegExp(`^(${NUMBER})(?:\\s*(kcal|kj|cal))?(?=\\s|:|$)`, 'i');
const MACRO = new RegExp(
  `^(${NUMBER})\\s*(?:g\\s*)?(p(?:rotein)?|c(?:arbs)?|f(?:at)?)(?=\\s|:|$)`,
  'i',
);
const MACRO_KEYS = { p: 'proteinG', c: 'carbsG', f: 'fatG' } as const;

function parseAmount(token: string | undefined) {
  return Number(token?.replace(/(?<=\d),(?=\d{3}(?!\d))/g, '').replace(',', '.'));
}

/** Energy first, then optional suffixed macros in any order, then the label. A colon starts a literal label. */
export function parseQuickAdd(text: string): QuickAddResult {
  let remaining = normalizeText(text);
  const energy = ENERGY.exec(remaining);
  if (!energy) return { ok: false, error: 'missingEnergy' };
  const value = parseAmount(energy[1]);
  if (value < 0 || !Number.isFinite(value)) return { ok: false, error: 'invalidAmount' };
  const unit: EnergyUnit = energy[2]?.toLowerCase() === 'kj' ? 'kj' : 'kcal';
  const totals: Nutrients = { energyKcal: unit === 'kj' ? kjToKcal(value) : value };
  remaining = remaining.slice(energy[0].length).trimStart();
  for (let token = MACRO.exec(remaining); token; token = MACRO.exec(remaining)) {
    const amount = parseAmount(token[1]);
    const suffix = token[2]?.[0]?.toLowerCase();
    if (suffix !== 'p' && suffix !== 'c' && suffix !== 'f') break;
    const key = MACRO_KEYS[suffix];
    if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: 'invalidAmount' };
    if (Object.hasOwn(totals, key)) return { ok: false, error: 'duplicateMacro' };
    totals[key] = amount;
    remaining = remaining.slice(token[0].length).trimStart();
  }
  const label = remaining.startsWith(':') ? remaining.slice(1).trimStart() : remaining;
  return label.length <= NAME_MAX
    ? {
        ok: true,
        label,
        totals,
        energy: { value, unit },
        ...(value === 0 && Object.keys(totals).length > 1
          ? { warning: 'zeroEnergyWithMacros' as const }
          : {}),
      }
    : { ok: false, error: 'labelTooLong' };
}
