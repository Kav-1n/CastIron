import { Banner } from '@/ui/Banner';
import { Card } from '@/ui/Card';
import {
  LIFE_STAGE_GOAL_NOTICE,
  LOW_BMI_NOTICE,
  UNDER_18_NOTICE,
  WB6_DISCLAIMER,
} from '@/features/targets';
import { formatEnergy, formatMacro, formatVolume } from '@/lib/format';
import type { UnitChoices } from './draft';
import type { OnboardingPlan } from './finish';

export const TARGETS_OFF_NOTICE = 'Targets are off for now — you can set them anytime in Targets.';
const SUMMARY_INVALID_NOTICE =
  "Castiron couldn't compute targets from your current details. Go back to About you to check them, or continue with targets off.";
export const CALIBRATION_NOTE =
  'After 14 days of logging, Castiron will calibrate this to your real expenditure.';
export const ENERGY_HIDDEN_NOTICE = 'Energy target set (hidden)';

export interface SummaryStepProps {
  readonly plan: OnboardingPlan;
  readonly units: UnitChoices;
  readonly numbersLight: boolean;
}

/** The calm sentence for a proposal that is not ok, or `null` when the targets are on. */
export function noticeFor(
  plan: OnboardingPlan,
): { readonly text: string; readonly variant: 'info' | 'wellbeing' } | null {
  const { proposal } = plan;
  if (proposal === null) return { text: TARGETS_OFF_NOTICE, variant: 'info' };
  switch (proposal.status) {
    case 'ok':
      return null;
    case 'adultTargetsOnly':
      return { text: UNDER_18_NOTICE, variant: 'wellbeing' };
    case 'lifeStage':
      return { text: LIFE_STAGE_GOAL_NOTICE, variant: 'wellbeing' };
    case 'lowBmi':
      return { text: LOW_BMI_NOTICE, variant: 'wellbeing' };
    case 'tracking':
      return { text: TARGETS_OFF_NOTICE, variant: 'info' };
    default:
      return { text: SUMMARY_INVALID_NOTICE, variant: 'info' };
  }
}

/** `summary`: the initial estimate (or why targets are off), then the disclaimer (WB-6). */
export function SummaryStep({ plan, units, numbersLight }: SummaryStepProps) {
  const notice = noticeFor(plan);
  const { proposal } = plan;
  const targets = proposal?.status === 'ok' ? proposal.targets : null;
  const rows: readonly (readonly [string, string])[] =
    targets === null
      ? []
      : [
          ['Protein', formatMacro(targets.proteinG)],
          ['Carbs', formatMacro(targets.carbsG)],
          ['Fat', formatMacro(targets.fatG)],
          ['Fiber', formatMacro(targets.fiberG)],
          ...(plan.waterMl === null
            ? []
            : [['Water', formatVolume(plan.waterMl, units.volume)] as const]),
        ];

  return (
    <div className="flex flex-col gap-4">
      {notice === null ? null : <Banner variant={notice.variant}>{notice.text}</Banner>}
      {targets === null ? null : (
        <Card title="Initial estimate (±15%)" headingLevel={2}>
          <div className="flex flex-col gap-3">
            {numbersLight ? (
              <p
                className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                data-testid="summary-energy"
              >
                {ENERGY_HIDDEN_NOTICE}
              </p>
            ) : (
              <p
                className="m-0 text-[length:var(--text-2xl)] font-semibold text-fg"
                data-testid="summary-energy"
              >
                {formatEnergy(targets.energyKcal, units.energy)}
                <span className="ml-2 text-[length:var(--text-sm)] font-normal text-fg-muted">
                  a day
                </span>
              </p>
            )}
            <dl
              className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(9.25rem,100%),1fr))] gap-x-4 gap-y-2"
              data-testid="summary-macros"
            >
              {rows.map(([label, value]) => (
                <div
                  key={label}
                  className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-b border-line-subtle pb-1"
                >
                  <dt className="text-[length:var(--text-sm)] text-fg-muted">{label}</dt>
                  <dd className="m-0 whitespace-nowrap text-[length:var(--text-base)] text-fg tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {numbersLight ? null : (
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{CALIBRATION_NOTE}</p>
            )}
          </div>
        </Card>
      )}
      <Banner variant="info">{WB6_DISCLAIMER}</Banner>
    </div>
  );
}
