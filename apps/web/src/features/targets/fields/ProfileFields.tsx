import { useEffect, useId, useRef, useState } from 'react';
import { ACTIVITY_PAL, type EquationSex, type LifeStage } from '@castiron/core/nutrition';
import { cmToIn, inToCm } from '@castiron/core/units';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import { Select, type SelectOption } from '@/ui/Select';
import { formatEnergyDelta, formatLength, formatMass } from '@/lib/format';
import type { EnergyUnit, LengthUnit, MassUnit } from '@castiron/core/schema';
import { LIFE_STAGE_LABELS, LIFE_STAGES_IN_ORDER, lifeStageIncrementKcal } from './lifeStage';
import { MeasureInput, roundTo } from './MeasureInput';
import { NumericInput } from './NumericInput';
import { HEIGHT_HARD_CM, WEIGHT_HARD_KG, assessProfile, type ProfileDraft } from './profile';

export interface ProfileFieldsProps {
  readonly value: ProfileDraft;
  readonly onChange: (next: ProfileDraft) => void;
  readonly units: {
    readonly mass: MassUnit;
    readonly length: LengthUnit;
    readonly energy?: EnergyUnit;
  };
  /** `YYYY-MM-DD`, for the age checks. */
  readonly today: string;
  /** Numbers-light: the body-weight prompt never repeats the number. */
  readonly numbersLight?: boolean;
  readonly showWeight?: boolean;
  readonly showLifeStage?: boolean;
  readonly isDisabled?: boolean;
  /** Keeps ids unique when two forms share a page. */
  readonly idPrefix?: string;
  /** Mark the required questions with `data-required-question` (the onboarding test hook). */
  readonly markRequired?: boolean;
}

const SEX_OPTIONS: readonly {
  readonly id: EquationSex;
  readonly label: string;
  readonly note?: string;
}[] = [
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
  {
    id: 'neither',
    label: 'Prefer not to say',
    note: 'This only picks the equation Castiron uses to estimate energy.',
  },
];

const ACTIVITY_OPTIONS: readonly {
  readonly pal: number;
  readonly label: string;
  readonly note: string;
}[] = [
  {
    pal: ACTIVITY_PAL.seated,
    label: 'Mostly seated',
    note: 'Desk or home, under 5,000 steps a day.',
  },
  {
    pal: ACTIVITY_PAL.lightlyActive,
    label: 'Lightly active',
    note: '5,000–7,500 steps a day, or 1–3 workouts a week.',
  },
  {
    pal: ACTIVITY_PAL.active,
    label: 'Active',
    note: '7,500–10,000 steps a day, or 3–5 workouts a week.',
  },
  {
    pal: ACTIVITY_PAL.veryActive,
    label: 'Very active',
    note: 'Over 10,000 steps a day plus daily training.',
  },
  {
    pal: ACTIVITY_PAL.extremelyActive,
    label: 'Extremely active',
    note: 'A physical job plus hard daily training.',
  },
];

function monthOptions(): readonly SelectOption[] {
  const locale = typeof navigator === 'undefined' ? 'en-US' : navigator.language;
  const names = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, index) => ({
    id: String(index + 1),
    label: names.format(new Date(Date.UTC(2000, index, 1))),
  }));
}

/** Feet and inches as two numbers that stay in step with the one stored height in cm. */
function HeightImperial({
  idPrefix,
  heightCm,
  onChange,
  isDisabled,
  onBlur,
}: {
  readonly idPrefix: string;
  readonly heightCm: number | null;
  readonly onChange: (cm: number | null) => void;
  readonly isDisabled: boolean;
  readonly onBlur: () => void;
}) {
  const split = (cm: number | null): { ft: number | null; inch: number | null } => {
    if (cm === null) return { ft: null, inch: null };
    const totalIn = roundTo(cmToIn(cm), 1);
    const ft = Math.floor(totalIn / 12);
    return { ft, inch: roundTo(totalIn - ft * 12, 1) };
  };
  const [parts, setParts] = useState(() => split(heightCm));
  const emitted = useRef<number | null>(heightCm);

  useEffect(() => {
    if (heightCm !== emitted.current) {
      emitted.current = heightCm;
      setParts(split(heightCm));
    }
  }, [heightCm]);

  const update = (next: { ft: number | null; inch: number | null }) => {
    setParts(next);
    const cm = next.ft === null ? null : inToCm(next.ft * 12 + (next.inch ?? 0));
    const inBounds = cm !== null && cm >= HEIGHT_HARD_CM.min && cm <= HEIGHT_HARD_CM.max;
    emitted.current = inBounds ? cm : null;
    onChange(inBounds ? cm : null);
  };

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="p-0 text-[length:var(--text-sm)] font-medium text-fg">Height</legend>
      <div className="flex gap-3">
        <NumericInput
          id={`${idPrefix}-height-ft`}
          label="Feet"
          unit="ft"
          min={1}
          max={9}
          maximumFractionDigits={0}
          value={parts.ft}
          isRequired
          isDisabled={isDisabled}
          className="min-w-0 flex-1"
          onChange={(ft) => {
            update({ ft, inch: parts.inch });
          }}
          onBlur={onBlur}
        />
        <NumericInput
          id={`${idPrefix}-height-in`}
          label="Inches"
          unit="in"
          min={0}
          max={11.9}
          maximumFractionDigits={1}
          value={parts.inch}
          isDisabled={isDisabled}
          className="min-w-0 flex-1"
          onChange={(inch) => {
            update({ ft: parts.ft, inch });
          }}
          onBlur={onBlur}
        />
      </div>
    </fieldset>
  );
}

function focusField(id: string): void {
  const element = document.getElementById(id);
  if (element instanceof HTMLElement) element.focus();
}

/**
 * The profile answers (onboarding step 3 and "Your details" in the targets editor): equation sex, birth month and
 * year, height, weight, activity level and life stage. A controlled form over a {@link ProfileDraft}.
 */
export function ProfileFields({
  value,
  onChange,
  units,
  today,
  numbersLight = false,
  showWeight = true,
  showLifeStage = true,
  isDisabled = false,
  idPrefix,
  markRequired = false,
}: ProfileFieldsProps) {
  const generated = useId();
  const prefix = idPrefix ?? `profile${generated.replace(/:/g, '')}`;
  const [heightBlurred, setHeightBlurred] = useState(false);
  const [weightBlurred, setWeightBlurred] = useState(false);
  const assessment = assessProfile(value, today, { requireWeight: showWeight });
  const currentYear = Number(today.slice(0, 4));
  const required = markRequired ? { 'data-required-question': '' } : {};
  const patch = (changes: Partial<ProfileDraft>) => {
    onChange({ ...value, ...changes });
  };

  const increment = lifeStageIncrementKcal(value.lifeStage);

  return (
    <div className="flex flex-col gap-6">
      <div {...required}>
        <RadioGroup
          label="Sex used for the energy equation"
          value={value.equationSex ?? ''}
          isRequired
          isDisabled={isDisabled}
          onChange={(next) => {
            patch({ equationSex: next as EquationSex });
          }}
        >
          {SEX_OPTIONS.map((option) => (
            <Radio
              key={option.id}
              value={option.id}
              {...(option.note !== undefined ? { description: option.note } : {})}
            >
              {option.label}
            </Radio>
          ))}
        </RadioGroup>
      </div>

      <div {...required}>
        <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
          <legend className="p-0 text-[length:var(--text-sm)] font-medium text-fg">
            Birth month and year
          </legend>
          <div className="flex gap-3">
            <Select
              label="Month"
              options={monthOptions()}
              placeholder="Month"
              isRequired
              isDisabled={isDisabled}
              selectedKey={value.birthMonth === null ? null : String(value.birthMonth)}
              onSelectionChange={(key) => {
                patch({ birthMonth: Number(key) });
              }}
              className="min-w-0 flex-[3]"
            />
            <NumericInput
              id={`${prefix}-birth-year`}
              label="Year"
              min={1900}
              max={currentYear}
              maximumFractionDigits={0}
              value={value.birthYear}
              isRequired
              isDisabled={isDisabled}
              className="min-w-0 flex-[2]"
              onChange={(birthYear) => {
                patch({ birthYear });
              }}
            />
          </div>
        </fieldset>
        {assessment.under13 ? (
          <Banner variant="warning" className="mt-3">
            Castiron is designed for people aged 13 and older.
          </Banner>
        ) : assessment.under18 ? (
          <Banner variant="wellbeing" className="mt-3">
            Because you&apos;re under 18, Castiron turns off weight-loss and weight-gain targets.
            You can log workouts, build strength, and track food without calorie deficits.
          </Banner>
        ) : null}
      </div>

      <div {...required}>
        {units.length === 'in' ? (
          <HeightImperial
            idPrefix={prefix}
            heightCm={value.heightCm}
            isDisabled={isDisabled}
            onChange={(heightCm) => {
              patch({ heightCm });
            }}
            onBlur={() => {
              setHeightBlurred(true);
            }}
          />
        ) : (
          <MeasureInput
            id={`${prefix}-height`}
            label="Height"
            unit="cm"
            canonical={value.heightCm}
            minCanonical={HEIGHT_HARD_CM.min}
            maxCanonical={HEIGHT_HARD_CM.max}
            maximumFractionDigits={1}
            isRequired
            isDisabled={isDisabled}
            onCanonicalChange={(heightCm) => {
              setHeightBlurred(false);
              patch({ heightCm });
            }}
            onBlur={() => {
              setHeightBlurred(true);
            }}
          />
        )}
        {assessment.heightNeedsConfirm && heightBlurred && value.heightCm !== null ? (
          <Banner
            variant="info"
            className="mt-3"
            actions={
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    patch({ confirmedHeightCm: value.heightCm });
                  }}
                >
                  Confirm
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    setHeightBlurred(false);
                    focusField(units.length === 'in' ? `${prefix}-height-ft` : `${prefix}-height`);
                  }}
                >
                  Edit
                </Button>
              </>
            }
          >
            {`Is ${formatLength(value.heightCm, units.length)} right?`}
          </Banner>
        ) : null}
      </div>

      {showWeight ? (
        <div {...required}>
          <MeasureInput
            id={`${prefix}-weight`}
            label="Weight"
            unit={units.mass === 'lb' ? 'lb' : 'kg'}
            canonical={value.weightKg}
            minCanonical={WEIGHT_HARD_KG.min}
            maxCanonical={WEIGHT_HARD_KG.max}
            maximumFractionDigits={1}
            isRequired
            isDisabled={isDisabled}
            onCanonicalChange={(weightKg) => {
              setWeightBlurred(false);
              patch({ weightKg });
            }}
            onBlur={() => {
              setWeightBlurred(true);
            }}
          />
          {assessment.weightNeedsConfirm && weightBlurred && value.weightKg !== null ? (
            <Banner
              variant="info"
              className="mt-3"
              actions={
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => {
                      patch({ confirmedWeightKg: value.weightKg });
                    }}
                  >
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => {
                      setWeightBlurred(false);
                      focusField(`${prefix}-weight`);
                    }}
                  >
                    Edit
                  </Button>
                </>
              }
            >
              {numbersLight
                ? 'Is that weight right?'
                : `Is ${formatMass(value.weightKg, units.mass)} right?`}
            </Banner>
          ) : null}
        </div>
      ) : null}

      <RadioGroup
        label="Activity level"
        description="Outside of planned workouts."
        value={String(value.activityPal ?? '')}
        isDisabled={isDisabled}
        onChange={(next) => {
          patch({ activityPal: Number(next) });
        }}
      >
        {ACTIVITY_OPTIONS.map((option) => (
          <Radio key={option.pal} value={String(option.pal)} description={option.note}>
            {option.label}
          </Radio>
        ))}
      </RadioGroup>

      {showLifeStage ? (
        <Select<LifeStage>
          label="Pregnancy or lactation"
          options={LIFE_STAGES_IN_ORDER.map((stage) => ({
            id: stage,
            label: LIFE_STAGE_LABELS[stage],
          }))}
          selectedKey={value.lifeStage}
          isDisabled={isDisabled}
          description={
            increment === 0 || numbersLight
              ? 'Pregnancy & lactation mode turns off weight-loss targets.'
              : `Adds an IOM stage increment of ${formatEnergyDelta(increment, units.energy ?? 'kcal')} to your energy estimate.`
          }
          onSelectionChange={(lifeStage) => {
            patch({ lifeStage });
          }}
        />
      ) : null}
    </div>
  );
}
