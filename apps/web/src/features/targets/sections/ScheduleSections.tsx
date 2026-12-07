import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { MeasureInput } from '../fields/MeasureInput';
import { NumericInput } from '../fields/NumericInput';
import type { SectionProps } from './ModeGoalSections';

/** Weekday 0 is Sunday (the schema's `checkInWeekday`). */
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** The training-day shift a switch turns on with (`GOAL_RULE.defaultShiftPct`). */
export const DEFAULT_SHIFT_PCT = 10;

export interface ScheduleSectionProps extends SectionProps {
  /** Training-day shift moves energy between training and rest days; with no energy target it has nothing to move. */
  readonly canShift: boolean;
}

export function ScheduleSection({ draft, onDraft, isDisabled, canShift }: ScheduleSectionProps) {
  const shift = draft.trainingDayShift;
  return (
    <div className="flex flex-col gap-4">
      <Select
        label="Weekly check-in day"
        description="The day Castiron looks at your week and updates adaptive targets."
        options={WEEKDAYS.map((label, index) => ({ id: String(index), label }))}
        selectedKey={String(draft.checkInWeekday)}
        isDisabled={isDisabled}
        onSelectionChange={(key) => {
          const next = Number(key);
          if (Number.isInteger(next) && next >= 0 && next <= 6) {
            onDraft({ checkInWeekday: next });
          }
        }}
      />
      <Switch
        isSelected={shift.enabled}
        isDisabled={isDisabled || !canShift}
        description="Eat a little more on training days and a little less on rest days; the week's total stays the same."
        onChange={(enabled) => {
          onDraft({
            trainingDayShift: {
              enabled,
              pct: shift.pct > 0 ? shift.pct : DEFAULT_SHIFT_PCT,
            },
          });
        }}
      >
        Training-day shift
      </Switch>
      {shift.enabled ? (
        <NumericInput
          label="Shift size"
          unit="%"
          value={shift.pct}
          min={0}
          max={50}
          maximumFractionDigits={0}
          isDisabled={isDisabled || !canShift}
          onChange={(value) => {
            if (value !== null) onDraft({ trainingDayShift: { enabled: true, pct: value } });
          }}
        />
      ) : null}
    </div>
  );
}

export interface WaterSectionProps {
  readonly waterMl: number | null;
  /** The default for the profile (`waterTargetMl`), canonical ml. */
  readonly defaultMl: number;
  readonly volumeUnit: 'ml' | 'floz';
  readonly isDisabled: boolean;
  readonly onChange: (ml: number | null) => void;
}

export function WaterSection({
  waterMl,
  defaultMl,
  volumeUnit,
  isDisabled,
  onChange,
}: WaterSectionProps) {
  if (waterMl === null) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[length:var(--text-sm)] text-fg-muted">Water target is off.</p>
        <Button
          variant="secondary"
          isDisabled={isDisabled}
          onPress={() => {
            onChange(defaultMl);
          }}
        >
          Turn on water target
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <MeasureInput
        label="Daily water"
        unit={volumeUnit}
        canonical={waterMl}
        maximumFractionDigits={volumeUnit === 'ml' ? 0 : 1}
        minCanonical={250}
        maxCanonical={10000}
        isDisabled={isDisabled}
        onCanonicalChange={(ml) => {
          if (ml !== null) onChange(Math.round(ml));
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          isDisabled={isDisabled || waterMl === defaultMl}
          onPress={() => {
            onChange(defaultMl);
          }}
        >
          Use default
        </Button>
        <Button
          variant="ghost"
          isDisabled={isDisabled}
          onPress={() => {
            onChange(null);
          }}
        >
          Turn off water target
        </Button>
      </div>
    </div>
  );
}
