import { RadioGroup, Radio } from '@/ui/RadioGroup';
import { formatEnergy, formatLength, formatMass, formatVolume } from '@/lib/format';
import type { OnboardingDraft, UnitChoices } from './draft';

export interface StepProps {
  readonly draft: OnboardingDraft;
  readonly update: (patch: Partial<OnboardingDraft>) => void;
}

const METRIC: Pick<UnitChoices, 'mass' | 'length' | 'volume'> = {
  mass: 'kg',
  length: 'cm',
  volume: 'ml',
};
const IMPERIAL: Pick<UnitChoices, 'mass' | 'length' | 'volume'> = {
  mass: 'lb',
  length: 'in',
  volume: 'floz',
};

/** The "Example: 80 kg · 178 cm · 2,200 kcal · 250 ml" line, in the chosen units. Numbers-light leaves out the energy and weight. */
export function unitsExample(units: UnitChoices, numbersLight: boolean): string {
  const parts = numbersLight
    ? [formatLength(178, units.length), formatVolume(250, units.volume)]
    : [
        formatMass(80, units.mass),
        formatLength(178, units.length),
        formatEnergy(2200, units.energy),
        formatVolume(250, units.volume),
      ];
  return `Example: ${parts.join(' · ')}`;
}

/** `units`: body measures and energy. Only these choices are written before the finish. */
export function UnitsStep({ draft, update }: StepProps) {
  const body = draft.units.mass === 'lb' ? 'imperial' : 'metric';
  return (
    <div className="flex flex-col gap-6">
      <RadioGroup
        label="Weight and body"
        value={body}
        onChange={(next) => {
          update({ units: { ...draft.units, ...(next === 'imperial' ? IMPERIAL : METRIC) } });
        }}
      >
        <Radio value="metric">Metric (kg, cm, ml)</Radio>
        <Radio value="imperial">Imperial (lb, ft/in, fl oz)</Radio>
      </RadioGroup>
      <RadioGroup
        label="Energy"
        value={draft.units.energy}
        onChange={(next) => {
          update({ units: { ...draft.units, energy: next === 'kj' ? 'kj' : 'kcal' } });
        }}
      >
        <Radio value="kcal">Calories (kcal)</Radio>
        <Radio value="kj">Kilojoules (kJ)</Radio>
      </RadioGroup>
      <p className="m-0 text-[length:var(--text-base)] text-fg-muted" data-testid="units-example">
        {unitsExample(draft.units, draft.numbersLight)}
      </p>
    </div>
  );
}
