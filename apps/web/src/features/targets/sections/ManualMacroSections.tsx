import { CUSTOM_MACRO_LIMITS, MACRO_RULE } from '@castiron/core/nutrition';
import type { DailyTargets } from '@castiron/core/schema';
import type { EnergyUnit } from '@castiron/core/schema';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import { Switch } from '@/ui/Switch';
import { MeasureInput } from '../fields/MeasureInput';
import { NumericInput } from '../fields/NumericInput';
import type { TargetsDraft } from '../proposal';
import type { SectionProps } from './ModeGoalSections';

/** The five manual numbers as typed: `null` while empty or out of range. */
export interface ManualInputs {
  readonly energyKcal: number | null;
  readonly proteinG: number | null;
  readonly carbsG: number | null;
  readonly fatG: number | null;
  readonly fiberG: number | null;
}

export const EMPTY_MANUAL: ManualInputs = {
  energyKcal: null,
  proteinG: null,
  carbsG: null,
  fatG: null,
  fiberG: null,
};

export function manualInputsFrom(manual: DailyTargets | null): ManualInputs {
  return manual === null ? EMPTY_MANUAL : { ...manual };
}

/** All five present: the targets Manual mode saves, else `null`. */
export function manualTargetsFrom(inputs: ManualInputs): DailyTargets | null {
  const { energyKcal, proteinG, carbsG, fatG, fiberG } = inputs;
  if (
    energyKcal === null ||
    proteinG === null ||
    carbsG === null ||
    fatG === null ||
    fiberG === null
  ) {
    return null;
  }
  return { energyKcal, proteinG, carbsG, fatG, fiberG };
}

/** The pre-filled fiber for an energy target (`MACRO_RULE.fiberPerKcal`: 14 g per 1,000 kcal). */
export function defaultFiberG(energyKcal: number): number {
  return Math.round(energyKcal * MACRO_RULE.fiberPerKcal);
}

export interface ManualSectionProps {
  readonly inputs: ManualInputs;
  readonly onChange: (next: Partial<ManualInputs>) => void;
  readonly energyUnit: EnergyUnit;
  readonly isDisabled: boolean;
  /** Numbers-light hides the energy input; the other four stay. */
  readonly numbersLight: boolean;
}

export function ManualSection({
  inputs,
  onChange,
  energyUnit,
  isDisabled,
  numbersLight,
}: ManualSectionProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {numbersLight ? null : (
        <MeasureInput
          label="Energy"
          unit={energyUnit === 'kj' ? 'kj' : 'kcal'}
          canonical={inputs.energyKcal}
          maximumFractionDigits={0}
          minCanonical={1}
          maxCanonical={20000}
          isDisabled={isDisabled}
          onCanonicalChange={(kcal) => {
            onChange({ energyKcal: kcal === null ? null : Math.round(kcal) });
          }}
        />
      )}
      {(
        [
          ['proteinG', 'Protein'],
          ['carbsG', 'Carbs'],
          ['fatG', 'Fat'],
          ['fiberG', 'Fiber'],
        ] as const
      ).map(([key, label]) => (
        <NumericInput
          key={key}
          label={label}
          unit="g"
          value={inputs[key]}
          min={0}
          max={2000}
          maximumFractionDigits={0}
          isDisabled={isDisabled}
          onChange={(value) => {
            onChange({ [key]: value });
          }}
        />
      ))}
    </div>
  );
}

export const ONBOARDING_MACRO_PRESETS = [
  { id: 'balanced', label: 'Balanced', note: 'A moderate split of carbs and fat.' },
  { id: 'highProtein', label: 'High protein', note: 'More protein, often chosen for lifting.' },
  { id: 'lowCarb', label: 'Low carb', note: 'Fewer carbs, more fat.' },
  { id: 'keto', label: 'Keto', note: 'Very few carbs, mostly fat.' },
] as const;

export type OnboardingMacroPreset = (typeof ONBOARDING_MACRO_PRESETS)[number]['id'];

const PRESETS = [
  ...ONBOARDING_MACRO_PRESETS,
  { id: 'custom', label: 'Custom', note: 'Set protein and fat yourself.' },
] as const;

export interface CustomInputs {
  readonly proteinGPerKg: number | null;
  readonly fatPct: number | null;
}

export const DEFAULT_CUSTOM: { readonly proteinGPerKg: number; readonly fatPct: number } = {
  proteinGPerKg: 1.8,
  fatPct: 30,
};

export type ProteinBasis = 'lean mass' | 'reference weight' | 'body weight';

/** The label rule for the custom protein basis (B1c). */
export function proteinBasis(args: {
  readonly leanMassMode: boolean;
  readonly bodyFatPct: number | null;
  readonly bmi: number;
}): ProteinBasis {
  if (args.leanMassMode && args.bodyFatPct !== null) return 'lean mass';
  if (!args.leanMassMode && args.bodyFatPct === null && args.bmi >= MACRO_RULE.obesityBmi)
    return 'reference weight';
  return 'body weight';
}

export interface MacrosSectionProps extends SectionProps {
  readonly hasBodyFat: boolean;
  readonly basis: ProteinBasis;
  readonly custom: CustomInputs;
  readonly onCustom: (next: Partial<CustomInputs>) => void;
  /** The grams a day the live proposal gives, for the "g per day" beside each. */
  readonly grams: {
    readonly proteinG: number;
    readonly carbsG: number;
    readonly fatG: number;
  } | null;
  readonly gramsLabel: (grams: number) => string;
  /** The fit warning (content.md §3.2), when the energy target is below the split's minimum. */
  readonly fitWarning: string | null;
  readonly onPreset: (preset: TargetsDraft['macros']['preset']) => void;
}

export function MacrosSection({
  draft,
  onDraft,
  isDisabled,
  hasBodyFat,
  basis,
  custom,
  onCustom,
  grams,
  gramsLabel,
  fitWarning,
  onPreset,
}: MacrosSectionProps) {
  const { macros } = draft;
  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        label="Macro preset"
        value={macros.preset}
        isDisabled={isDisabled}
        onChange={(next) => {
          onPreset(next as TargetsDraft['macros']['preset']);
        }}
      >
        {PRESETS.map((preset) => (
          <Radio key={preset.id} value={preset.id} description={preset.note}>
            {preset.label}
          </Radio>
        ))}
      </RadioGroup>
      <Switch
        isSelected={macros.leanMassMode && hasBodyFat}
        isDisabled={isDisabled || !hasBodyFat}
        onChange={(next) => {
          onDraft({ macros: { ...macros, leanMassMode: next } });
        }}
        description={
          hasBodyFat
            ? 'Base protein on lean mass instead of body weight.'
            : 'Log a body-fat estimate on Body to use lean mass'
        }
      >
        Lean-mass protein
      </Switch>
      {macros.preset === 'custom' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <NumericInput
            id="targets-custom-protein"
            label={`Protein (g per kg of ${basis})`}
            unit="g/kg"
            value={custom.proteinGPerKg}
            min={CUSTOM_MACRO_LIMITS.proteinGPerKg.min}
            max={CUSTOM_MACRO_LIMITS.proteinGPerKg.max}
            maximumFractionDigits={2}
            isDisabled={isDisabled}
            {...(grams === null ? {} : { description: `${gramsLabel(grams.proteinG)} a day` })}
            onChange={(value) => {
              onCustom({ proteinGPerKg: value });
            }}
          />
          <NumericInput
            label="Fat (% of energy)"
            unit="%"
            value={custom.fatPct}
            min={CUSTOM_MACRO_LIMITS.fatPct.min}
            max={CUSTOM_MACRO_LIMITS.fatPct.max}
            maximumFractionDigits={1}
            isDisabled={isDisabled}
            {...(grams === null ? {} : { description: `${gramsLabel(grams.fatG)} a day` })}
            onChange={(value) => {
              onCustom({ fatPct: value });
            }}
          />
          <p className="text-[length:var(--text-sm)] text-fg-muted sm:col-span-2">
            Carbs are the remainder
            {grams === null ? '.' : `: ${gramsLabel(grams.carbsG)} a day.`}
          </p>
        </div>
      ) : null}
      {fitWarning === null ? null : (
        <p role="status" className="text-[length:var(--text-sm)] text-warning-text">
          {fitWarning}
        </p>
      )}
    </div>
  );
}
