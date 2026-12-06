import { describe, expect, it } from 'vitest';
import type { z } from '../schema/zod.ts';
import { CustomMacros, MACRO_PRESETS, MacroSettings } from '../schema/tables/targets.ts';
import {
  CUSTOM_MACRO_LIMITS,
  macroTargets,
  type MacroInput,
  type MacroPreset as NutritionMacroPreset,
} from './macros.ts';

/**
 * Contract between B1's `targets` schema and C1's `macroTargets` (B1 fix round 3, item 1): every macro setting
 * the schema stores is one `macroTargets` accepts, with no cast, and the custom-split bounds agree exactly.
 */

/** True when A and B are the same type. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** (a) Compile-time: a stored macro setting is a `macroTargets` input as-is. `tsc` fails here if it is not. */
const asMacroInput = (
  settings: z.infer<typeof MacroSettings>,
): Pick<MacroInput, 'preset' | 'custom' | 'leanMassMode'> => settings;

/** (b) Compile-time: the stored presets are exactly the presets `macroTargets` knows. */
const presetsMatch: Same<(typeof MACRO_PRESETS)[number], NutritionMacroPreset> = true;

/** The limits read value by value, so extra keys or freezing on `CUSTOM_MACRO_LIMITS` don't matter. */
const limits = {
  proteinMin: CUSTOM_MACRO_LIMITS.proteinGPerKg.min,
  proteinMax: CUSTOM_MACRO_LIMITS.proteinGPerKg.max,
  fatMin: CUSTOM_MACRO_LIMITS.fatPct.min,
  fatMax: CUSTOM_MACRO_LIMITS.fatPct.max,
};

/** A large, valid body: 6000 kcal, 60 kg, 175 cm (BMI 19.6, so the protein basis is the body weight). */
const BODY = { energyKcal: 6000, weightKg: 60, heightCm: 175, deficit: false } as const;
const MID = { proteinGPerKg: 2, fatPct: 30 };

/** Whether the schema stores the custom split, and whether `macroTargets` accepts the stored setting. */
function verdicts(custom: { proteinGPerKg: number; fatPct: number }) {
  const parsed = MacroSettings.safeParse({ preset: 'custom', custom, leanMassMode: false });
  const input = parsed.success ? asMacroInput(parsed.data) : { preset: 'custom' as const, custom };
  return {
    schema: parsed.success,
    core: macroTargets({ ...BODY, ...input }) !== null,
  };
}

describe('targets schema ↔ nutrition/macros contract', () => {
  it('(a) a parsed macro setting feeds macroTargets with no cast', () => {
    const parsed = MacroSettings.parse({
      preset: 'custom',
      custom: { proteinGPerKg: 2.2, fatPct: 25 },
      leanMassMode: true,
    });
    const result = macroTargets({ ...BODY, bodyFatPct: 15, ...asMacroInput(parsed) });
    expect(result?.proteinRate).toBe(2.2);
    expect(result?.proteinBasisKg).toBeCloseTo(51, 6);
  });

  it('(b) MACRO_PRESETS lists every MacroPreset once, and macroTargets accepts each', () => {
    expect(presetsMatch).toBe(true);
    expect(new Set(MACRO_PRESETS).size).toBe(MACRO_PRESETS.length);
    for (const preset of MACRO_PRESETS) {
      const settings = MacroSettings.parse({ preset, custom: MID, leanMassMode: false });
      expect(macroTargets({ ...BODY, ...asMacroInput(settings) }), preset).not.toBeNull();
    }
  });

  it('(c) the schema bounds equal CUSTOM_MACRO_LIMITS', () => {
    const { proteinGPerKg, fatPct } = CustomMacros.shape;
    expect({
      proteinMin: proteinGPerKg.minValue,
      proteinMax: proteinGPerKg.maxValue,
      fatMin: fatPct.minValue,
      fatMax: fatPct.maxValue,
    }).toEqual(limits);
    expect(limits).toEqual({ proteinMin: 0.8, proteinMax: 4, fatMin: 20, fatMax: 80 });
  });

  it.each([
    { proteinGPerKg: 0.8, fatPct: MID.fatPct },
    { proteinGPerKg: 4, fatPct: MID.fatPct },
    { proteinGPerKg: MID.proteinGPerKg, fatPct: 20 },
    { proteinGPerKg: MID.proteinGPerKg, fatPct: 80 },
    { proteinGPerKg: 4, fatPct: 80 },
  ])('(c) $proteinGPerKg g/kg and $fatPct % pass both the schema and macroTargets', (custom) => {
    expect(verdicts(custom)).toEqual({ schema: true, core: true });
  });

  it.each([
    { proteinGPerKg: 0.79, fatPct: MID.fatPct },
    { proteinGPerKg: 4.01, fatPct: MID.fatPct },
    { proteinGPerKg: MID.proteinGPerKg, fatPct: 19.9 },
    { proteinGPerKg: MID.proteinGPerKg, fatPct: 80.1 },
  ])('(c) $proteinGPerKg g/kg and $fatPct % fail both the schema and macroTargets', (custom) => {
    expect(verdicts(custom)).toEqual({ schema: false, core: false });
  });
});
