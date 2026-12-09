import { Checkbox } from '@/ui/Switch';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import type { Focus } from './draft';
import type { StepProps } from './UnitsStep';

const FOCUS_OPTIONS: readonly {
  readonly id: Focus;
  readonly label: string;
  readonly description: string;
}[] = [
  {
    id: 'both',
    label: 'Training & nutrition',
    description: 'Full workout, food diary, and adaptive target setup.',
  },
  {
    id: 'strength',
    label: 'Strength training',
    description: 'Focuses setup on your starter program; targets stay optional.',
  },
  {
    id: 'nutrition',
    label: 'Nutrition tracking',
    description: 'Focuses setup on food logging and targets; skips the program step.',
  },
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
          <Radio key={option.id} value={option.id} description={option.description}>
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
      <Checkbox
        isSelected={draft.numbersLight}
        onChange={(numbersLight) => {
          // Numbers-light has no weight or energy goals, so a directional goal falls back to Maintain.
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
