/**
 * The two cards of an `ok` check-in (TG-2, TG-3): "This week's inputs" and "Proposed targets" with the diff table.
 * Presentational: the page owns the buttons' behaviour and passes it in.
 */
import type { ReactNode } from 'react';
import type { EnergyUnit, MassUnit } from '@castiron/core/schema';
import { kgToLb } from '@castiron/core/units';
import { dateFromDay } from '@/lib/dates';
import { formatEnergy, formatEnergyDelta, formatMacro, formatSignedNumber } from '@/lib/format';
import { Card } from '@/ui/Card';
import { BELOW_BMR_NOTICE, WARNING_COPY } from '../copy';
import { formatRange, PAST_DAYS_COPY } from './copy';
import type { OkProposal, TdeeValue } from './view';

export interface InputsCardProps {
  readonly proposal: OkProposal;
  readonly tdee: TdeeValue | undefined;
  readonly weeklyRateKg: number | null | undefined;
  readonly energyUnit: EnergyUnit;
  readonly massUnit: MassUnit;
  /** Shown under the figures ("Why this number?"). */
  readonly children?: ReactNode;
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
      <dt className="text-[length:var(--text-sm)] text-fg-muted">{label}</dt>
      <dd className="m-0 text-[length:var(--text-base)] font-medium text-fg tabular-nums">
        {children}
      </dd>
    </div>
  );
}

export function weeklyRateText(
  rateKg: number | null | undefined,
  unit: MassUnit,
  locale?: string,
): string {
  if (rateKg === undefined) return '…';
  if (rateKg === null) return 'Not enough weigh-ins yet';
  const value = unit === 'lb' ? kgToLb(rateKg) : rateKg;
  // content.md §2.1, as B7a2's `weeklyRateText` in `features/body/text.ts` (not exported from the body index).
  const text = formatSignedNumber(value, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...(locale ? { locale } : {}),
  });
  return `${text} ${unit}/wk`;
}

/** `Dec 7` / `7. Dez.` / `7 déc.`: the month and day only, in the user's locale (no weekday to strip). */
export function effectiveDayText(today: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
    dateFromDay(today),
  );
}

/** What the estimate reads: the expenditure with its range, the weight trend and the complete food days. */
export function InputsCard({
  proposal,
  tdee,
  weeklyRateKg,
  energyUnit,
  massUnit,
  children,
}: InputsCardProps) {
  const { inputs } = proposal;
  const estimate =
    tdee?.status === 'estimated'
      ? { kcal: tdee.estimateKcal, sd: tdee.sdKcal }
      : inputs.adaptive?.status === 'estimated'
        ? { kcal: inputs.adaptive.estimateKcal, sd: inputs.adaptive.sdKcal }
        : { kcal: inputs.tdee.estimateKcal, sd: inputs.tdee.sdKcal };
  return (
    <Card title="This week's inputs">
      <h3 className="m-0 text-[length:var(--text-base)] font-semibold text-fg">What changed</h3>
      <dl className="m-0 flex flex-col gap-2">
        <Row label="Weight trend">{weeklyRateText(weeklyRateKg, massUnit)}</Row>
        <Row label="Average intake">
          {inputs.averageIntakeKcal === null
            ? '—'
            : formatEnergy(inputs.averageIntakeKcal, energyUnit)}
        </Row>
        <Row label="Expenditure">{formatRange(estimate.kcal, estimate.sd, energyUnit)}</Row>
      </dl>
      <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
        {inputs.completeIntakeDays} of 7 complete days
      </p>
      {children}
    </Card>
  );
}

export interface ProposedCardProps {
  readonly proposal: OkProposal;
  readonly energyUnit: EnergyUnit;
  readonly today: string;
  /** The buttons (Accept, Keep current) and the note field, built by the page. */
  readonly children: ReactNode;
  /** Shown first in the card: a life-stage notice or a refusal message. */
  readonly top?: ReactNode;
}

interface DiffRow {
  readonly metric: string;
  readonly current: string;
  readonly proposed: string;
  readonly change: string;
}

function gramsDelta(delta: number): string {
  return delta === 0 ? '0 g' : `${formatSignedNumber(delta, { maximumFractionDigits: 0 })} g`;
}

function diffRows(proposal: OkProposal, unit: EnergyUnit): DiffRow[] {
  const next = proposal.targets;
  const previous = proposal.inputs.previousTargets;
  const grams = (metric: string, nextG: number, previousG: number | undefined): DiffRow => ({
    metric,
    current: previousG === undefined ? '—' : formatMacro(previousG),
    proposed: formatMacro(nextG),
    change: previousG === undefined ? '—' : gramsDelta(Math.round(nextG) - Math.round(previousG)),
  });
  return [
    {
      metric: 'Energy',
      current: previous ? formatEnergy(previous.energyKcal, unit) : '—',
      proposed: formatEnergy(next.energyKcal, unit),
      change: previous ? formatEnergyDelta(next.energyKcal - previous.energyKcal, unit) : '—',
    },
    grams('Protein', next.proteinG, previous?.proteinG),
    grams('Carbs', next.carbsG, previous?.carbsG),
    grams('Fat', next.fatG, previous?.fatG),
    grams('Fiber', next.fiberG, previous?.fiberG),
  ];
}

/** The proposal: when it starts, the diff against the current targets, the warnings, then the page's actions. */
export function ProposedCard({ proposal, energyUnit, today, top, children }: ProposedCardProps) {
  const rows = diffRows(proposal, energyUnit);
  const warnings: string[] = proposal.warnings.map((warning) => WARNING_COPY[warning]);
  if (proposal.belowBmr) warnings.push(BELOW_BMR_NOTICE);
  return (
    <Card title="Proposed targets">
      <div className="flex flex-col gap-4">
        {top}
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          Effective from today ({effectiveDayText(today)}). {PAST_DAYS_COPY}
        </p>
        <div className="w-full min-w-0 @container">
          <div className="relative w-full max-w-full min-w-0 overflow-x-auto">
            <table
              role="table"
              className="block w-full border-collapse text-left text-[length:var(--text-sm)] tabular-nums @[19rem]:table"
            >
              <caption className="sr-only">Current and proposed daily targets</caption>
              <thead
                role="rowgroup"
                className="sr-only @[19rem]:not-sr-only @[19rem]:table-header-group"
              >
                <tr
                  role="row"
                  className="border-b border-line-subtle text-fg-muted @[19rem]:table-row"
                >
                  <th role="columnheader" scope="col" className="py-2 pr-3 font-medium">
                    Metric
                  </th>
                  <th role="columnheader" scope="col" className="py-2 pr-3 text-right font-medium">
                    Current
                  </th>
                  <th role="columnheader" scope="col" className="py-2 pr-3 text-right font-medium">
                    Proposed
                  </th>
                  <th role="columnheader" scope="col" className="py-2 text-right font-medium">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody
                role="rowgroup"
                className="flex flex-col divide-y divide-line-subtle @[19rem]:table-row-group @[19rem]:divide-y-0"
              >
                {rows.map((row) => (
                  <tr
                    key={row.metric}
                    role="row"
                    className="grid grid-cols-1 gap-1 py-2.5 first:pt-0 last:pb-0 @[19rem]:table-row @[19rem]:border-b @[19rem]:border-line-subtle @[19rem]:last:border-b-0"
                  >
                    <th
                      role="rowheader"
                      scope="row"
                      className="font-semibold text-fg @[19rem]:table-cell @[19rem]:py-2 @[19rem]:pr-3 @[19rem]:font-medium"
                    >
                      {row.metric}
                    </th>
                    <td
                      role="cell"
                      data-label="Current"
                      className="flex flex-col gap-0.5 text-fg-muted before:text-fg-muted before:content-[attr(data-label)] @[10rem]:flex-row @[10rem]:flex-wrap @[10rem]:items-baseline @[10rem]:justify-between @[10rem]:gap-x-2 @[19rem]:table-cell @[19rem]:py-2 @[19rem]:pr-3 @[19rem]:text-right @[19rem]:before:content-none"
                    >
                      {row.current}
                    </td>
                    <td
                      role="cell"
                      data-label="Proposed"
                      className="flex flex-col gap-0.5 font-semibold text-fg before:font-normal before:text-fg-muted before:content-[attr(data-label)] @[10rem]:flex-row @[10rem]:flex-wrap @[10rem]:items-baseline @[10rem]:justify-between @[10rem]:gap-x-2 @[19rem]:table-cell @[19rem]:py-2 @[19rem]:pr-3 @[19rem]:text-right @[19rem]:before:content-none"
                    >
                      {row.proposed}
                    </td>
                    <td
                      role="cell"
                      data-label="Change"
                      className="flex flex-col gap-0.5 text-fg before:text-fg-muted before:content-[attr(data-label)] @[10rem]:flex-row @[10rem]:flex-wrap @[10rem]:items-baseline @[10rem]:justify-between @[10rem]:gap-x-2 @[19rem]:table-cell @[19rem]:py-2 @[19rem]:text-right @[19rem]:before:content-none"
                    >
                      {row.change}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {warnings.length > 0 ? (
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[length:var(--text-sm)] text-fg-muted">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
        {children}
      </div>
    </Card>
  );
}
