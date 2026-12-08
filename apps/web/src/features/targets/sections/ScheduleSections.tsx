import { useState } from 'react';
import { GOAL_RULE } from '@castiron/core/nutrition';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { MeasureInput } from '../fields/MeasureInput';
import { NumericInput } from '../fields/NumericInput';
import { RouteLink } from '../nav';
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

export interface ScheduleSectionProps extends SectionProps {
  /** Training-day shift moves energy between training and rest days; with no energy target it has nothing to move. */
  readonly canShift: boolean;
  /** The Shift size text is empty or out of range (`true`), or fine again (`false`): Save waits for it. */
  readonly onInvalid: (field: 'shift', invalid: boolean) => void;
}

export function ScheduleSection({
  draft,
  onDraft,
  isDisabled,
  canShift,
  onInvalid,
}: ScheduleSectionProps) {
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
      {draft.mode === 'adaptive' ? (
        <RouteLink to="/check-in" className="self-start">
          Weekly check-in
        </RouteLink>
      ) : null}
      <Switch
        isSelected={shift.enabled}
        isDisabled={isDisabled || !canShift}
        description="Eat a little more on training days and a little less on rest days; the week's total stays the same."
        onChange={(enabled) => {
          onInvalid('shift', false);
          onDraft({
            trainingDayShift: {
              enabled,
              pct: shift.pct > 0 ? shift.pct : GOAL_RULE.defaultShiftPct,
            },
          });
        }}
      >
        Training-day shift
      </Switch>
      {shift.enabled ? (
        <NumericInput
          label="Shift size"
          isRequired
          unit="%"
          value={shift.pct}
          min={0}
          max={50}
          maximumFractionDigits={0}
          isDisabled={isDisabled || !canShift}
          onChange={(value) => {
            onInvalid('shift', value === null);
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
  /** The Daily water text is empty or out of range (`true`), or fine again (`false`): Save waits for it. */
  readonly onInvalid: (field: 'water', invalid: boolean) => void;
}

export function WaterSection({
  waterMl,
  defaultMl,
  volumeUnit,
  isDisabled,
  onChange,
  onInvalid,
}: WaterSectionProps) {
  // Bumped by "Use default", so the field shows the default again even when the stored value already equals it.
  const [resetKey, setResetKey] = useState(0);
  const [typedInvalid, setTypedInvalid] = useState(false);
  if (waterMl === null) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[length:var(--text-sm)] text-fg-muted">Water target is off.</p>
        <Button
          variant="secondary"
          isDisabled={isDisabled}
          onPress={() => {
            onInvalid('water', false);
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
        key={resetKey}
        label="Daily water"
        isRequired
        unit={volumeUnit}
        canonical={waterMl}
        maximumFractionDigits={volumeUnit === 'ml' ? 0 : 1}
        minCanonical={250}
        maxCanonical={10000}
        isDisabled={isDisabled}
        onCanonicalChange={(ml) => {
          setTypedInvalid(ml === null);
          onInvalid('water', ml === null);
          if (ml !== null) onChange(Math.round(ml));
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          isDisabled={isDisabled || (waterMl === defaultMl && !typedInvalid)}
          onPress={() => {
            onInvalid('water', false);
            setTypedInvalid(false);
            setResetKey((key) => key + 1);
            onChange(defaultMl);
          }}
        >
          Use default
        </Button>
        <Button
          variant="ghost"
          isDisabled={isDisabled}
          onPress={() => {
            onInvalid('water', false);
            onChange(null);
          }}
        >
          Turn off water target
        </Button>
      </div>
    </div>
  );
}
