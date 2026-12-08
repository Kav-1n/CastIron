import type { EnergyUnit, MassUnit } from '@castiron/core/schema';
import { Button } from 'react-aria-components/Button';
import { Disclosure, DisclosurePanel } from 'react-aria-components/Disclosure';
import { Heading } from 'react-aria-components/Heading';
import { ChevronDown } from 'lucide-react';
import { formatEnergy, formatMass, formatNumber } from '@/lib/format';
import { clampCopy, formatRange } from './copy';
import type { OkProposal } from './view';

const GOAL_LABEL: Readonly<Record<string, string>> = {
  lose: 'Lose weight',
  maintain: 'Maintain',
  gain: 'Gain weight',
  track: 'Track only',
};

export interface WhyThisNumberProps {
  readonly proposal: OkProposal;
  readonly energyUnit: EnergyUnit;
  readonly massUnit: MassUnit;
  /** Numbers-light: the explanation is not shown (it is only numbers). */
  readonly numbersLight: boolean;
}

/** TG-2 "Why this number?": the inputs behind the proposed energy target, in one disclosure. */
export function WhyThisNumber({
  proposal,
  energyUnit,
  massUnit,
  numbersLight,
}: WhyThisNumberProps) {
  if (numbersLight) return null;
  const { inputs } = proposal;
  // The rate core used (0 for Maintain, capped for Lose and Gain), never the stored preference.
  const rate = Math.abs(inputs.goalResult.ratePctPerWeek);
  const showRate = (inputs.goal.goal === 'lose' || inputs.goal.goal === 'gain') && rate > 0;
  const rows: { readonly label: string; readonly value: string }[] = [
    {
      label: 'Trend weight',
      value: formatMass(inputs.trendWeightKg, massUnit, { precision: 'bodyweight' }),
    },
    { label: 'Complete food days', value: `${inputs.completeIntakeDays} of 7` },
    {
      label: 'Average intake',
      value:
        inputs.averageIntakeKcal === null
          ? '—'
          : formatEnergy(inputs.averageIntakeKcal, energyUnit),
    },
    inputs.adaptive === null
      ? {
          label: 'Formula estimate',
          value: formatRange(inputs.formula.estimateKcal, inputs.formula.sdKcal, energyUnit),
        }
      : {
          label: 'Adaptive estimate',
          value: formatRange(inputs.adaptive.estimateKcal, inputs.adaptive.sdKcal, energyUnit),
        },
    {
      label: 'Published expenditure',
      value: formatEnergy(proposal.tdee.estimateKcal, energyUnit),
    },
    {
      label: 'Goal',
      value:
        (GOAL_LABEL[inputs.goal.goal] ?? inputs.goal.goal) +
        (showRate ? ` · ${formatNumber(rate, { maximumFractionDigits: 2 })}% a week` : ''),
    },
    { label: 'Rule version', value: String(inputs.ruleVersion) },
  ];
  return (
    <Disclosure className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken">
      <Heading level={3} className="m-0">
        <Button
          slot="trigger"
          className="group flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 text-left text-[length:var(--text-base)] font-semibold text-fg"
        >
          <span>Why this number?</span>
          <ChevronDown
            className="h-4 w-4 shrink-0 transition-transform group-aria-expanded:rotate-180"
            aria-hidden="true"
          />
        </Button>
      </Heading>
      <DisclosurePanel>
        <div className="flex flex-col gap-3 px-3 pb-3 text-[length:var(--text-sm)] text-fg-muted">
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            {rows.map((row) => (
              <div key={row.label} className="contents">
                <dt>{row.label}</dt>
                <dd className="m-0 text-right font-medium text-fg tabular-nums">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="m-0">{clampCopy(energyUnit)}</p>
        </div>
      </DisclosurePanel>
    </Disclosure>
  );
}
