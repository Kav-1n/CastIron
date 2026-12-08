/**
 * The single-card states of the weekly check-in: paused (Numbers-light), not adaptive, incomplete profile, under 18,
 * low BMI, life stage without a proposal, warm-up and invalid targets. Copy is exact (see `copy.ts`).
 */
import type { ReactNode } from 'react';
import { TDEE_RULE } from '@castiron/core/nutrition';
import type { EnergyUnit } from '@castiron/core/schema';
import { RouteLink } from '../nav';
import { UNDER_18_NOTICE } from '../copy';
import { INCOMPLETE_PROFILE_NOTICE } from '../sections/ModeGoalSections';
import {
  INVALID_GENERIC_COPY,
  INVALID_SPLIT_COPY,
  LOW_BMI_COPY,
  NEEDS_WEIGHT_COPY,
  NOT_ADAPTIVE_COPY,
  NUMBERS_LIGHT_PAUSE_COPY,
  WARM_UP_TITLE,
} from './copy';
import { formatEnergy } from '@/lib/format';
import { TitledCard } from './TitledCard';
import type { CheckInView, WarmUpData } from './view';

function Text({ children }: { readonly children: ReactNode }) {
  return <p className="m-0 text-[length:var(--text-base)] text-fg">{children}</p>;
}

/** `Days elapsed: 9 / 14 · Weigh-ins: 6 / 8 · Complete food days: 80% (need 70%)`. */
export function coverageLine(data: WarmUpData): string {
  const { days, weighInDays, completeDays } = data.coverage;
  const share = days > 0 ? Math.round((completeDays / days) * 100) : 0;
  const need = Math.round(TDEE_RULE.minIntakeCoverage * 100);
  return `Days elapsed: ${days} / ${TDEE_RULE.minDays} · Weigh-ins: ${weighInDays} / ${TDEE_RULE.minWeighInDays} · Complete food days: ${share}% (need ${need}%)`;
}

export function daysNeededLine(daysNeeded: number): string {
  return `Log ${daysNeeded} more ${daysNeeded === 1 ? 'day' : 'days'} to unlock your calibrated expenditure.`;
}

function WarmUp({ data }: { readonly data: WarmUpData | null }) {
  return (
    <TitledCard title={WARM_UP_TITLE}>
      {data === null ? null : (
        <>
          <Text>{coverageLine(data)}</Text>
          {data.daysNeeded === null || data.daysNeeded <= 0 ? null : (
            <Text>{daysNeededLine(data.daysNeeded)}</Text>
          )}
        </>
      )}
      <Text>
        {data?.confidence === 'held'
          ? 'Your current targets stay active meanwhile.'
          : 'Your starting formula targets stay active meanwhile.'}
      </Text>
    </TitledCard>
  );
}

export interface StateCardProps {
  readonly view: Exclude<CheckInView, { kind: 'ok' }>;
  readonly energyUnit: EnergyUnit;
  /** The life-stage notice, built by the page (it needs the profile's stage). */
  readonly lifeStageText: string;
  readonly lifeStageFormula: string;
  /** Accept for the balanced fallback of an invalid custom split. */
  readonly splitActions?: ReactNode;
  /** The refusal or save-failure lines of that Accept, shown above its button. */
  readonly splitFeedback?: ReactNode;
}

/** One card for every state that has no proposal to accept on its own. */
export function StateCard({
  view,
  energyUnit,
  lifeStageText,
  lifeStageFormula,
  splitActions,
  splitFeedback,
}: StateCardProps) {
  switch (view.kind) {
    case 'paused':
      return (
        <TitledCard title="Check-ins are paused">
          <Text>{NUMBERS_LIGHT_PAUSE_COPY}</Text>
          <RouteLink to="/settings/wellbeing">Open wellbeing settings</RouteLink>
        </TitledCard>
      );
    case 'notAdaptive':
      return (
        <TitledCard title="Adaptive check-ins are off">
          <Text>{NOT_ADAPTIVE_COPY}</Text>
          <RouteLink to="/targets">Open Targets</RouteLink>
        </TitledCard>
      );
    case 'incompleteProfile':
      return (
        <TitledCard title="Finish your profile">
          <Text>{INCOMPLETE_PROFILE_NOTICE}</Text>
          <RouteLink to="/targets">Open Targets</RouteLink>
        </TitledCard>
      );
    case 'needsWeight':
      return (
        <TitledCard title="Add a weigh-in">
          <Text>{NEEDS_WEIGHT_COPY}</Text>
          <RouteLink to="/body">Open Body</RouteLink>
        </TitledCard>
      );
    case 'underAge':
      return (
        <TitledCard title="Targets are off">
          <Text>{UNDER_18_NOTICE}</Text>
        </TitledCard>
      );
    case 'lowBmi':
      return (
        <TitledCard title="Weight-loss targets are paused">
          <Text>{LOW_BMI_COPY}</Text>
          <RouteLink to="/targets">Open Targets</RouteLink>
        </TitledCard>
      );
    case 'lifeStage':
      return (
        <TitledCard title="Pregnancy and lactation mode">
          <Text>{lifeStageText}</Text>
          <Text>{lifeStageFormula}</Text>
        </TitledCard>
      );
    case 'warmUp':
      return <WarmUp data={view.data} />;
    case 'invalid':
      if (view.reason === 'customSplit') {
        return (
          <TitledCard title="Your split needs a change">
            <Text>{INVALID_SPLIT_COPY}</Text>
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              {formatEnergy(view.energyKcal, energyUnit)} is below the{' '}
              {formatEnergy(view.minimumKcal, energyUnit)} this split needs.
            </p>
            {splitFeedback}
            <div className="flex flex-wrap items-center gap-2">
              {splitActions}
              <RouteLink to="/targets">Edit split</RouteLink>
            </div>
          </TitledCard>
        );
      }
      return (
        <TitledCard title="We couldn't compute a check-in">
          <Text>{INVALID_GENERIC_COPY}</Text>
          <RouteLink to="/targets">Open Targets</RouteLink>
        </TitledCard>
      );
  }
}
