import { Checkbox } from '@/ui/Switch';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import type { Focus } from './draft';
import type { StepProps } from './UnitsStep';

const FOCUS_OPTIONS: readonly { readonly id: Focus; readonly label: string }[] = [
  { id: 'both', label: 'Training & nutrition' },
  { id: 'strength', label: 'Strength training' },
  { id: 'nutrition', label: 'Nutrition tracking' },
];

/** `focus`: what the user is here for, plus the Numbers-light checkbox (WB-2). */
export function FocusStep({ draft, update }: StepProps) {
  return (
    <div className="flex flex-col gap-6">
      <RadioGroup
        label="What are you here for?"
        value={draft.focus}
        onChange={(next) => {
          update({ focus: next as Focus });
        }}
      >
        {FOCUS_OPTIONS.map((option) => (
          <Radio key={option.id} value={option.id}>
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
      <Checkbox
        isSelected={draft.numbersLight}
        onChange={(numbersLight) => {
          // Numbers-light has no weight or calorie goals, so a directional goal falls back to Maintain.
          const directional = draft.goal === 'lose' || draft.goal === 'gain';
          update({
            numbersLight,
            ...(numbersLight && directional ? { goal: 'maintain' as const } : {}),
          });
        }}
      >
        Turn on Numbers-light mode (hide calories and weight)
      </Checkbox>
    </div>
  );
}
