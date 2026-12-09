import type { EnergyUnit, MacroPreset } from '@castiron/core/schema';
import { Button } from 'react-aria-components/Button';
import { Disclosure, DisclosurePanel } from 'react-aria-components/Disclosure';
import { Heading } from 'react-aria-components/Heading';
import { ChevronDown } from 'lucide-react';
import {
  formatEnergy,
  formatEnergyDelta,
  formatMacro,
  formatNumber,
  formatUncertainty,
} from '@/lib/format';
import { kcalToKj } from '@castiron/core/units';

export interface PreviewTargets {
  readonly energyKcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly fiberG: number;
}

export interface TargetsPreviewMath {
  readonly source: 'formula' | 'adaptive' | 'blended';
  readonly equation: 'mifflinStJeor' | 'katchMcArdle';
  readonly bmrKcal: number;
  readonly tdeeKcal: number;
  readonly sdKcal: number;
  readonly goal: 'lose' | 'maintain' | 'gain' | 'track';
  readonly ratePctPerWeek: number;
  readonly goalDeltaKcal: number;
  readonly lifeStageIncrementKcal: number;
  readonly macroPreset: MacroPreset;
}

export interface TargetsPreviewProps {
  /** `null` when there is nothing to show (Off, or the data does not compute yet). */
  readonly targets: PreviewTargets | null;
  readonly energyUnit: EnergyUnit;
  /** Numbers-light hides the energy figure everywhere. */
  readonly numbersLight: boolean;
  /** What to say instead of numbers, for example the Off note. */
  readonly emptyText: string;
  /** Formula / adaptive breakdown behind the estimate (omitted for Manual mode and Numbers-light). */
  readonly math?: TargetsPreviewMath | null;
}

const PRESET_LABEL: Readonly<Record<MacroPreset, string>> = {
  balanced: 'Balanced',
  highProtein: 'High protein',
  lowCarb: 'Low carb',
  keto: 'Keto',
  custom: 'Custom',
};

const GOAL_LABEL: Readonly<Record<TargetsPreviewMath['goal'], string>> = {
  lose: 'Lose weight',
  maintain: 'Maintain',
  gain: 'Gain weight',
  track: 'Track only',
};

function formatRange(kcal: number, sdKcal: number, unit: EnergyUnit): string {
  const value = unit === 'kj' ? kcalToKj(kcal) : kcal;
  const sd = unit === 'kj' ? kcalToKj(sdKcal) : sdKcal;
  return formatUncertainty(value, sd, unit === 'kj' ? 'kJ/day' : 'kcal/day');
}

/** The live result of the editor: today's energy and macros as the saved targets would read. */
export function TargetsPreview({
  targets,
  energyUnit,
  numbersLight,
  emptyText,
  math = null,
}: TargetsPreviewProps) {
  if (targets === null) {
    return <p className="text-[length:var(--text-sm)] text-fg-muted">{emptyText}</p>;
  }
  const macros: readonly (readonly [string, number])[] = [
    ['Protein', targets.proteinG],
    ['Carbs', targets.carbsG],
    ['Fat', targets.fatG],
    ['Fiber', targets.fiberG],
  ];

  const estimateLabel =
    math === null || numbersLight
      ? null
      : math.source === 'formula'
        ? 'Formula estimate (±15%)'
        : `Estimate (±${formatEnergy(math.sdKcal, energyUnit)})`;

  const rate = math ? Math.abs(math.ratePctPerWeek) : 0;
  const showRate = math !== null && (math.goal === 'lose' || math.goal === 'gain') && rate > 0;
  const mathRows: readonly { readonly label: string; readonly value: string }[] =
    math === null || numbersLight
      ? []
      : [
          {
            label: 'Resting energy (BMR)',
            value: `${formatEnergy(math.bmrKcal, energyUnit)} (${math.equation === 'katchMcArdle' ? 'Katch-McArdle' : 'Mifflin-St Jeor'})`,
          },
          {
            label: math.source === 'formula' ? 'Formula expenditure' : 'Adaptive expenditure',
            value: formatRange(math.tdeeKcal, math.sdKcal, energyUnit),
          },
          {
            label: 'Goal adjustment',
            value:
              GOAL_LABEL[math.goal] +
              (showRate ? ` · ${formatNumber(rate, { maximumFractionDigits: 2 })}%/wk` : '') +
              (math.goalDeltaKcal === 0
                ? ''
                : ` (${formatEnergyDelta(math.goalDeltaKcal, energyUnit)})`),
          },
          ...(math.lifeStageIncrementKcal > 0
            ? [
                {
                  label: 'Pregnancy / lactation',
                  value: `${formatEnergyDelta(math.lifeStageIncrementKcal, energyUnit)}/day`,
                },
              ]
            : []),
          { label: 'Macro preset', value: PRESET_LABEL[math.macroPreset] },
        ];

  return (
    <div className="flex flex-col gap-3">
      {numbersLight ? null : (
        <div className="flex flex-col gap-1">
          <p
            className="m-0 text-[length:var(--text-2xl)] font-semibold text-fg tabular-nums"
            data-testid="targets-preview-energy"
          >
            {formatEnergy(targets.energyKcal, energyUnit)}
            <span className="ml-2 text-[length:var(--text-sm)] font-normal text-fg-muted">
              a day
            </span>
          </p>
          {estimateLabel === null ? null : (
            <p className="m-0 text-[length:var(--text-xs)] font-medium text-fg-muted">
              {estimateLabel}
            </p>
          )}
        </div>
      )}
      <dl
        className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(9.25rem,100%),1fr))] gap-x-4 gap-y-2"
        data-testid="targets-preview-macros"
      >
        {macros.map(([label, grams]) => (
          <div
            key={label}
            className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-b border-line-subtle pb-1"
          >
            <dt className="text-[length:var(--text-sm)] text-fg-muted">{label}</dt>
            <dd className="m-0 whitespace-nowrap text-[length:var(--text-base)] text-fg tabular-nums">
              {formatMacro(grams)}
            </dd>
          </div>
        ))}
      </dl>
      {mathRows.length > 0 ? (
        <Disclosure className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken">
          <Heading level={3} className="m-0">
            <Button
              slot="trigger"
              className="group flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 text-left text-[length:var(--text-sm)] font-semibold text-fg"
            >
              <span>Why these numbers?</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 transition-transform group-aria-expanded:rotate-180"
                aria-hidden="true"
              />
            </Button>
          </Heading>
          <DisclosurePanel>
            <dl className="m-0 flex flex-col gap-1.5 px-3 pb-3 text-[length:var(--text-sm)] text-fg-muted">
              {mathRows.map((row) => (
                <div
                  key={row.label}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
                >
                  <dt>{row.label}</dt>
                  <dd className="m-0 text-right font-medium text-fg tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          </DisclosurePanel>
        </Disclosure>
      ) : null}
    </div>
  );
}
